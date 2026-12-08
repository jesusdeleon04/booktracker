"""Orquestación: valida el Atlas, ejecuta los tres análisis y arma un informe JSON."""
import time

from .findings import SEVERITIES
from .graph import analyze_relations
from .schema import normalize
from .themes import analyze_themes
from .timeline import analyze_timeline

# Límites para que una petición no acapare el proceso compartido (1 worker, 8 hilos).
LIMITS = {"characters": 2000, "places": 2000, "events": 5000, "relations": 10000, "constraints": 10000,
          "writings": 500, "text_chars": 2_000_000}

METHOD_LEGEND = {
    "regla": "Algoritmo determinista sobre los datos del Atlas. Mismo dato, mismo resultado.",
    "estadistica": "Recuento o frecuencia de palabras. No interpreta el sentido.",
    "heuristica": "Regla aproximada sobre el texto; puede fallar (alias, pronombres, mayúsculas).",
    "modelo": "Vectores de un modelo de ML local: mide parecido estadístico entre pasajes, no comprensión.",
}


class AtlasTooLarge(ValueError):
    pass


def _check_limits(atlas):
    for key in ("characters", "places", "events", "relations", "constraints", "writings"):
        if len(atlas.get(key) or []) > LIMITS[key]:
            raise AtlasTooLarge(f"Demasiados elementos en «{key}» (máximo {LIMITS[key]}).")
    chars = sum(len(w.get("content") or "") for w in atlas.get("writings") or [])
    if chars > LIMITS["text_chars"]:
        raise AtlasTooLarge(f"Demasiado texto ({chars} caracteres; máximo {LIMITS['text_chars']}).")


MAX_PER_CODE = 40  # una lista de 8.000 sugerencias no ayuda a nadie


def _cap(findings):
    from .findings import Finding

    seen, out, hidden = {}, [], {}
    for f in findings:
        seen[f.code] = seen.get(f.code, 0) + 1
        if seen[f.code] <= MAX_PER_CODE:
            out.append(f)
        else:
            hidden[f.code] = hidden.get(f.code, (f, 0))[0], hidden.get(f.code, (f, 0))[1] + 1
    for code, (f, n) in hidden.items():
        out.append(Finding(code + "_mas", f.severity, f.method, f.area,
                           f"… y {n} hallazgos más del mismo tipo («{code}»).", []))
    return out


def analyze(atlas, ml=False):
    _check_limits(atlas or {})
    t0 = time.perf_counter()
    norm, findings = normalize(atlas)
    timings = {}

    t = time.perf_counter()
    rel_findings, graph_metrics = analyze_relations(norm)
    timings["relaciones"] = time.perf_counter() - t

    t = time.perf_counter()
    time_findings, timeline = analyze_timeline(norm)
    timings["tiempo"] = time.perf_counter() - t

    t = time.perf_counter()
    theme_findings, theme_metrics = analyze_themes(norm, ml=ml)
    timings["temas"] = time.perf_counter() - t

    findings += rel_findings + time_findings + theme_findings
    findings = _cap(findings)
    order = {s: i for i, s in enumerate(SEVERITIES)}
    findings.sort(key=lambda f: (order[f.severity], f.area, f.code))
    summary = {s: sum(1 for f in findings if f.severity == s) for s in SEVERITIES}
    by_method = {}
    for f in findings:
        by_method[f.method] = by_method.get(f.method, 0) + 1
    return {
        "summary": summary,
        "byMethod": by_method,
        "methods": METHOD_LEGEND,
        "findings": [f.to_dict() for f in findings],
        "timeline": timeline,
        "graph": graph_metrics,
        "themes": theme_metrics,
        "counts": {k: len(norm[k]) for k in ("characters", "places", "events", "relations", "constraints", "writings")},
        "seconds": {k: round(v, 4) for k, v in {**timings, "total": time.perf_counter() - t0}.items()},
    }
