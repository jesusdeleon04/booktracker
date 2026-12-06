"""READ-ONLY comparison of a database with what supabase/migrations require, migration by migration.

It only runs SELECTs on pg_catalog and information_schema (the queries are in supabase/tools/catalog_queries.json,
one fixed list; the session is opened read-only). It never prints the connection string. It does not read backend/.env.

    # against a real database: the connection string goes in an environment variable, not on the command line
    $env:CHECK_DATABASE_URL = "postgresql://..."        # PowerShell; use the direct/pooler string of the project
    python backend/scripts/check_schema.py
    python backend/scripts/check_schema.py --only libros_categorias        # one migration

    # offline (no database): compare a catalog dump written by supabase/tools/dump_migration_steps.mjs
    python backend/scripts/check_schema.py --live-rows live.json

    # regenerate the reference (only when a migration is added or changed), from `node dump_migration_steps.mjs --steps steps.json`
    python backend/scripts/check_schema.py --build-expected steps.json

Exit code: 0 = identical, 1 = there are differences, 2 = it could not run.
For every migration it lists what is MISSING in the database, what is DIFFERENT (expected / found), what the
migration says should NOT exist, and (apart) what the database has that no migration defines on a table the
migrations know (grants and policies to anon/authenticated are the ones that matter).
"""
import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TOOLS = os.path.join(ROOT, "supabase", "tools")
EXPECTED = os.path.join(ROOT, "supabase", "expected_schema.json")
KINDS = ("table", "column", "index", "constraint", "rls", "policy", "grant", "trigger", "function")
UNDER_TABLE = ("column", "index", "constraint", "rls", "policy", "grant", "trigger")  # what hangs from a missing table


def _clean(text):
    return str(text).replace("public.", "").replace('"', "")


def load_queries():
    q = json.load(open(os.path.join(TOOLS, "catalog_queries.json"), encoding="utf-8"))
    q.pop("_nota", None)
    for name, sql in q.items():
        if not sql.lstrip().lower().startswith("select"):
            raise SystemExit(f"consulta no permitida (solo SELECT): {name}")
    return q


def snapshot(rows):
    """Catalog rows (query name -> list of rows) as {kind: {key: value}}."""
    s = {k: {} for k in KINDS}
    for tbl, col, typ, nullable, dflt in rows.get("columns", []):
        s["table"][tbl] = "existe"
        s["column"][f"{tbl}.{col}"] = f"{typ} | nulo={'sí' if nullable == 'YES' else 'no'} | defecto={_clean(dflt) or '—'}"
    for tbl, name, definition in rows.get("indexes", []):
        s["index"][f"{tbl}.{name}"] = _clean(definition)
    for tbl, name, ctype, definition in rows.get("constraints", []):
        s["constraint"][f"{tbl}.{name}"] = f"{ctype} {_clean(definition)}"
    for tbl, flag in rows.get("rls", []):
        s["rls"][tbl] = "activado" if str(flag).lower() in ("true", "t") else "DESACTIVADO"
    for schema, tbl, name, cmd, roles, qual, check in rows.get("policies", []):
        s["policy"][f"{schema}.{tbl}.{name}"] = _clean(f"{cmd} roles={roles} using={qual} check={check}")
    for tbl, grantee, priv in rows.get("grants", []):
        s["grant"][f"{tbl}.{grantee}.{priv}"] = "concedido"
    for tbl, name, definition in rows.get("triggers", []):
        s["trigger"][f"{tbl}.{name}"] = _clean(definition)
    for name, args, digest in rows.get("functions", []):
        s["function"][f"{name}({args})"] = digest
    return s


def build_expected(steps):
    """Per migration: the items it introduces or changes (+ what it removes), and the final snapshot."""
    prev = {k: {} for k in KINDS}
    migrations = []
    for step in steps:
        cur = snapshot(step["rows"])
        items = {k: {key: v for key, v in cur[k].items() if prev[k].get(key) != v} for k in KINDS}
        removed = {k: sorted(set(prev[k]) - set(cur[k])) for k in KINDS}
        migrations.append({"name": step["migration"], "items": items, "removed": removed})
        prev = cur
    for i, m in enumerate(migrations):  # an item a later migration redefines is judged by that later one
        m["superseded"] = {k: [key for key in m["items"][k]
                               if any(key in later["items"][k] or key in later["removed"][k] for later in migrations[i + 1:])]
                           for k in KINDS}
    return {"migrations": migrations, "final": prev}


def compare(expected, live, only=None):
    """-> list of per-migration reports {name, ok, missing[], different[], present[], unexpected[], skipped}, extras{}"""
    reports = []
    for m in expected["migrations"]:
        if only and only not in m["name"]:
            continue
        missing, different, present, unexpected, skipped = [], [], 0, [], 0
        gone_tables = {t for t in m["items"]["table"] if t not in live["table"]}
        for kind in KINDS:
            for key, want in m["items"][kind].items():
                if key in m["superseded"][kind]:
                    skipped += 1
                    continue
                tbl = key.split(".")[0] if kind != "policy" else key.split(".")[1]
                if kind in UNDER_TABLE and tbl in gone_tables:
                    continue  # the whole table is missing: one line is enough
                have = live[kind].get(key)
                if have is None:
                    missing.append((kind, key, want))
                elif have != want:
                    different.append((kind, key, want, have))
                else:
                    present += 1
        for kind in KINDS:
            for key in m["removed"][kind]:
                if key in live[kind] and key not in expected["final"][kind]:
                    unexpected.append((kind, key))
        reports.append({"name": m["name"], "ok": not (missing or different or unexpected), "missing": missing,
                        "different": different, "present": present, "unexpected": unexpected, "skipped": skipped})
    known = set(expected["final"]["table"])
    extras = {"grant": [], "policy": [], "table": []}
    for key in live["grant"]:
        if key.split(".")[0] in known and key not in expected["final"]["grant"]:
            extras["grant"].append(key)
    for key, val in live["policy"].items():
        if key.split(".")[1] in known and key not in expected["final"]["policy"]:
            extras["policy"].append(key)
    extras["table"] = sorted(t for t in live["table"] if t not in known)
    return reports, extras


def render(reports, extras, out=print):
    bad = 0
    for r in reports:
        out(f"\n== {r['name']}: {'IGUAL' if r['ok'] else 'DIFERENCIAS'}  (coinciden {r['present']}, juzgadas por una migración posterior {r['skipped']})")
        for kind, key, want in r["missing"]:
            out(f"   FALTA      {kind:10} {key}   esperado: {want}")
        for kind, key, want, have in r["different"]:
            out(f"   DISTINTO   {kind:10} {key}\n              esperado: {want}\n              hallado:  {have}")
        for kind, key in r["unexpected"]:
            out(f"   SOBRA      {kind:10} {key}   (la migración dice que no debe existir)")
        bad += 0 if r["ok"] else 1
    out("\n== Fuera de las migraciones (en tablas que ellas conocen)")
    for key in extras["grant"]:
        out(f"   PERMISO A anon/authenticated que ninguna migración concede: {key}")
    for key in extras["policy"]:
        out(f"   POLÍTICA que ninguna migración crea: {key}")
    out(f"   tablas que ninguna migración crea: {', '.join(extras['table']) or '—'}  (informativo)")
    if not (extras["grant"] or extras["policy"]):
        out("   sin permisos ni políticas extra")
    out(f"\nResumen: {len(reports) - bad} migraciones iguales, {bad} con diferencias.")
    return bad


def fetch_rows(dsn):
    import psycopg2

    conn = psycopg2.connect(dsn, options="-c default_transaction_read_only=on -c statement_timeout=30000")
    conn.set_session(readonly=True, autocommit=True)
    rows = {}
    with conn.cursor() as cur:
        cur.execute("show server_version")
        print(f"conectado en solo lectura (PostgreSQL {cur.fetchone()[0]}); no se muestra la dirección.", file=sys.stderr)
        for name, sql in load_queries().items():
            cur.execute(sql)
            rows[name] = [list(r) for r in cur.fetchall()]
    conn.close()
    return rows


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="Compara una base con lo que exigen las migraciones (solo lectura).")
    p.add_argument("--dsn-env", default="CHECK_DATABASE_URL", help="variable de entorno con la cadena de conexión")
    p.add_argument("--live-rows", help="volcado del catálogo (JSON) en lugar de conectar")
    p.add_argument("--only", help="solo la migración cuyo nombre contenga este texto")
    p.add_argument("--build-expected", metavar="STEPS_JSON", help="regenera supabase/expected_schema.json")
    a = p.parse_args(argv)
    if a.build_expected:
        steps = json.load(open(a.build_expected, encoding="utf-8"))
        json.dump(build_expected(steps), open(EXPECTED, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"escrito {os.path.relpath(EXPECTED, ROOT)} ({len(steps)} migraciones)")
        return 0
    expected = json.load(open(EXPECTED, encoding="utf-8"))
    if a.live_rows:
        rows = json.load(open(a.live_rows, encoding="utf-8"))["rows"]
    else:
        dsn = os.environ.get(a.dsn_env)
        if not dsn:
            print(f"Falta la variable de entorno {a.dsn_env} con la cadena de conexión (o usa --live-rows).", file=sys.stderr)
            return 2
        try:
            rows = fetch_rows(dsn)
        except Exception as exc:  # never echo the DSN: only the exception class and its first words, with the DSN removed
            print(f"No se pudo consultar la base ({type(exc).__name__}).", file=sys.stderr)
            return 2
    reports, extras = compare(expected, snapshot(rows), a.only)
    bad = render(reports, extras)
    return 1 if bad or extras["grant"] or extras["policy"] else 0


if __name__ == "__main__":
    sys.exit(main())
