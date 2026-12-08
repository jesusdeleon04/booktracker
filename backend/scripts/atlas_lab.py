"""
Laboratorio del Atlas narrativo: analiza un Atlas en JSON y muestra los hallazgos.

    python backend/scripts/atlas_lab.py                         # datos ficticios de ejemplo
    python backend/scripts/atlas_lab.py mi_atlas.json --json    # informe completo en JSON
    python backend/scripts/atlas_lab.py --ml                    # + capa de ML local (pip install -r backend/requirements-embeddings.txt)

No abre la base de datos ni envía nada por la red (con --ml, la primera vez
descarga los pesos del modelo; con HF_HUB_OFFLINE=1 se usa solo la caché local).
"""
import argparse
import json
import os
import sys

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from services.atlas import analyze  # noqa: E402

ICON = {"error": "✖", "aviso": "▲", "sugerencia": "◆", "dato": "·"}
AREA = {"datos": "Datos", "relaciones": "Relaciones", "tiempo": "Tiempo", "temas": "Temas"}


def _peak_mb():
    try:
        import resource

        rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return rss / 1024 / (1024 if sys.platform == "darwin" else 1)
    except ImportError:  # Windows
        return None


def render(report):
    lines = []
    s = report["summary"]
    lines.append(f"Atlas: {report['counts']}")
    lines.append(f"Hallazgos: {s['error']} errores · {s['aviso']} avisos · {s['sugerencia']} sugerencias · "
                 f"{s['dato']} datos   |   por método: {report['byMethod']}")
    for area in ("datos", "tiempo", "relaciones", "temas"):
        items = [f for f in report["findings"] if f["area"] == area]
        if not items:
            continue
        lines.append(f"\n── {AREA[area]} " + "─" * 60)
        for f in items:
            lines.append(f" {ICON[f['severity']]} [{f['method']}] {f['message']}")
            for ev in f["evidence"]:
                lines.append(f"      – {ev}")
    lines.append("\n── Cronología deducida " + "─" * 50)
    for r in report["timeline"]:
        when = r["earliest"] if r["earliest"] == r["latest"] else f"{r['earliest'] or '?'} … {r['latest'] or '?'}"
        lines.append(f"   {when:<25} {'' if r['declared'] else '(deducida) '}{r['title']}")
    lines.append("\n── Centralidad (intermediación) " + "─" * 40)
    for c in report["graph"]["characters"][:6]:
        lines.append(f"   {c['name']:<22} grado {c['degree']:>2}  intermediación {c['betweenness']:.3f}"
                     + ("  · puente" if c["bridge"] else ""))
    ml = report["themes"].get("ml")
    if ml:
        lines.append("\n── Capa de ML " + "─" * 58)
        lines.append("   " + json.dumps({k: v for k, v in ml.items() if k != "groups"}, ensure_ascii=False))
    lines.append(f"\nTiempo: {report['seconds']}")
    mb = _peak_mb()
    if mb:
        lines.append(f"RAM pico del proceso: {mb:.0f} MB")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("atlas", nargs="?", default=os.path.join(os.path.dirname(__file__), "atlas_demo.json"))
    ap.add_argument("--ml", action="store_true", help="activa la capa de ML local (opcional)")
    ap.add_argument("--json", action="store_true", help="imprime el informe completo en JSON")
    args = ap.parse_args()
    with open(args.atlas, encoding="utf-8") as fh:
        atlas = json.load(fh)
    report = analyze(atlas, ml=args.ml)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # consola de Windows
    print(json.dumps(report, ensure_ascii=False, indent=2) if args.json else render(report))


if __name__ == "__main__":
    main()
