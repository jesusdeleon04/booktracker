"""
Normalización y validación del Atlas de entrada.

Formato (todos los campos salvo `id` son opcionales):

    {
      "characters": [{"id", "name", "aliases": [], "born": "1905-04-02", "died": "1931"}],
      "places":     [{"id", "name", "parent": "<place id>"}],
      "events":     [{"id", "title", "date": "1925-08", "end": "1925-09",
                      "place": "<place id>", "chapter": 3, "kind": "boda",
                      "participants": ["c1", {"id": "c2", "role": "recuerdo"}],
                      "ages": {"c1": 20}}],
      "relations":  [{"source", "target", "type": "padre_de", "since", "until"}],
      "constraints":[{"before": "e1", "after": "e2", "min_days": 1, "max_days": 365}],
                      (min_days por defecto 1: «antes» es estrictamente antes; 0 permite el mismo día)
      "writings":   [{"id", "title", "chapter", "content"}]
    }

Las fechas admiten "AAAA", "AAAA-MM" o "AAAA-MM-DD" (calendario gregoriano,
años 1..9999). Una fecha incompleta se trata como intervalo: "1925-08" es
cualquier día de agosto de 1925.
"""
import calendar
import re
from datetime import date

from .findings import Finding

_DATE_RE = re.compile(r"^\s*(\d{1,4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?\s*$")

# Participantes que no necesitan estar vivos (recuerdos, menciones, su propio funeral).
NON_PHYSICAL_ROLES = {"recuerdo", "mencion", "mencionado", "fantasma", "suenio", "sueno", "carta"}
POSTHUMOUS_KINDS = {"funeral", "entierro", "velorio", "homenaje", "lectura_testamento"}
BIRTH_KINDS = {"nacimiento", "parto", "bautizo"}


def parse_date(value):
    """'1925-08' -> (ordinal del 1-ago-1925, ordinal del 31-ago-1925, 'mes'); None si no hay fecha."""
    if value in (None, ""):
        return None
    if isinstance(value, int):
        value = str(value)
    m = _DATE_RE.match(str(value))
    if not m:
        raise ValueError(f"fecha no reconocida: {value!r} (usa AAAA, AAAA-MM o AAAA-MM-DD)")
    y, mo, d = int(m.group(1)), m.group(2), m.group(3)
    if not 1 <= y <= 9999:
        raise ValueError(f"año fuera de rango: {value!r}")
    if mo is None:
        return date(y, 1, 1).toordinal(), date(y, 12, 31).toordinal(), "año"
    mo = int(mo)
    if d is None:
        last = calendar.monthrange(y, mo)[1]
        return date(y, mo, 1).toordinal(), date(y, mo, last).toordinal(), "mes"
    day = date(y, mo, int(d)).toordinal()
    return day, day, "día"


def fmt_ordinal(n):
    return date.fromordinal(int(n)).isoformat()


def fmt_window(lo, hi):
    if lo is None and hi is None:
        return "sin fecha"
    if lo is None:
        return f"no después de {fmt_ordinal(hi)}"
    if hi is None:
        return f"no antes de {fmt_ordinal(lo)}"
    if lo == hi:
        return fmt_ordinal(lo)
    return f"entre {fmt_ordinal(lo)} y {fmt_ordinal(hi)}"


# Tipos de relación conocidos. Los desconocidos se aceptan como relaciones genéricas.
RELATION_TYPES = {
    "padre_de": {"label": "es padre/madre de", "symmetric": False, "sign": +1},
    "hijo_de": {"label": "es hijo/a de", "symmetric": False, "sign": +1, "inverse_of": "padre_de"},
    "hermano_de": {"label": "es hermano/a de", "symmetric": True, "sign": +1},
    "casado_con": {"label": "está casado/a con", "symmetric": True, "sign": +1},
    "amigo_de": {"label": "es amigo/a de", "symmetric": True, "sign": +1},
    "enemigo_de": {"label": "es enemigo/a de", "symmetric": True, "sign": -1},
    "rival_de": {"label": "es rival de", "symmetric": True, "sign": -1},
    "ama_a": {"label": "ama a", "symmetric": False, "sign": +1},
    "odia_a": {"label": "odia a", "symmetric": False, "sign": -1},
    "conoce_a": {"label": "conoce a", "symmetric": True, "sign": 0},
    "mentor_de": {"label": "es mentor/a de", "symmetric": False, "sign": +1},
}


def _participants(raw):
    out = []
    for p in raw or []:
        if isinstance(p, str):
            out.append({"id": p, "role": None})
        elif isinstance(p, dict) and p.get("id"):
            out.append({"id": str(p["id"]), "role": (p.get("role") or None)})
    return out


def normalize(atlas):
    """Devuelve (atlas_normalizado, hallazgos_de_validación). Nunca modifica la entrada."""
    atlas = atlas or {}
    findings = []

    def bad(code, msg, entities=(), severity="error"):
        findings.append(Finding(code, severity, "regla", "datos", msg, list(entities)))

    def date_of(owner, field, value):
        try:
            return parse_date(value)
        except (ValueError, TypeError) as exc:
            bad("fecha_invalida", f"{owner}: campo «{field}» — {exc}", [owner])
            return None

    chars, places, events, writings = {}, {}, {}, []
    for c in atlas.get("characters") or []:
        cid = str(c.get("id") or "").strip()
        if not cid or cid in chars:
            bad("id_invalido", f"Personaje sin id o con id repetido: {c.get('name') or cid!r}")
            continue
        chars[cid] = {"id": cid, "name": c.get("name") or cid, "aliases": list(c.get("aliases") or []),
                      "born": date_of(cid, "born", c.get("born")), "died": date_of(cid, "died", c.get("died"))}
    for p in atlas.get("places") or []:
        pid = str(p.get("id") or "").strip()
        if not pid or pid in places or pid in chars:
            bad("id_invalido", f"Lugar sin id o con id repetido: {p.get('name') or pid!r}")
            continue
        places[pid] = {"id": pid, "name": p.get("name") or pid, "parent": p.get("parent") or None}
    for e in atlas.get("events") or []:
        eid = str(e.get("id") or "").strip()
        if not eid or eid in events or eid in chars or eid in places:
            bad("id_invalido", f"Acontecimiento sin id o con id repetido: {e.get('title') or eid!r}")
            continue
        events[eid] = {
            "id": eid, "title": e.get("title") or eid, "kind": (e.get("kind") or "").lower() or None,
            "date": date_of(eid, "date", e.get("date")), "end": date_of(eid, "end", e.get("end")),
            "place": e.get("place") or None, "chapter": e.get("chapter"),
            "participants": _participants(e.get("participants")),
            "ages": {str(k): v for k, v in (e.get("ages") or {}).items()},
        }

    for p in places.values():
        if p["parent"] and p["parent"] not in places:
            bad("referencia_rota", f"El lugar «{p['name']}» está dentro de «{p['parent']}», que no existe.", [p["id"]])
            p["parent"] = None
    for e in events.values():
        if e["place"] and e["place"] not in places:
            bad("referencia_rota", f"«{e['title']}» ocurre en «{e['place']}», que no existe.", [e["id"]])
            e["place"] = None
        kept = []
        for part in e["participants"]:
            if part["id"] in chars:
                kept.append(part)
            else:
                bad("referencia_rota", f"«{e['title']}» incluye al personaje «{part['id']}», que no existe.", [e["id"]])
        e["participants"] = kept
        for cid, age in list(e["ages"].items()):
            ok_age = isinstance(age, (int, float)) and 0 <= age < 1000
            if cid not in chars or not ok_age:
                bad("dato_invalido", f"«{e['title']}»: edad no válida para «{cid}».", [e["id"]])
                e["ages"].pop(cid)

    relations = []
    for r in atlas.get("relations") or []:
        s, t, typ = str(r.get("source") or ""), str(r.get("target") or ""), (r.get("type") or "conoce_a").lower()
        if s not in chars or t not in chars:
            bad("referencia_rota", f"Relación «{typ}» entre «{s}» y «{t}»: algún personaje no existe.")
            continue
        if s == t:
            bad("autorrelacion", f"«{chars[s]['name']}» tiene una relación «{typ}» consigo mismo/a.", [s])
            continue
        if typ == "hijo_de":  # una sola dirección canónica
            s, t, typ = t, s, "padre_de"
        relations.append({"source": s, "target": t, "type": typ,
                          "since": date_of(f"{s}->{t}", "since", r.get("since")),
                          "until": date_of(f"{s}->{t}", "until", r.get("until"))})

    constraints = []
    for k in atlas.get("constraints") or []:
        b, a = k.get("before"), k.get("after")
        if b not in events or a not in events:
            bad("referencia_rota", f"Restricción temporal entre «{b}» y «{a}»: algún acontecimiento no existe.")
            continue
        constraints.append({"before": b, "after": a, "min_days": k.get("min_days", 1), "max_days": k.get("max_days"),
                            "note": k.get("note")})

    for w in atlas.get("writings") or []:
        writings.append({"id": str(w.get("id") or len(writings)), "title": w.get("title") or "",
                         "chapter": w.get("chapter"), "content": w.get("content") or ""})

    return {"characters": chars, "places": places, "events": events, "relations": relations,
            "constraints": constraints, "writings": writings}, findings
