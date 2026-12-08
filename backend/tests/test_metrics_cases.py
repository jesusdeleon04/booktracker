"""P1 · the server's syllable count (services/poetry/forms.py, untouched) falls inside the range the
frontend's metrical engine (frontend/src/lib/metrics) gives for the shared test verses."""
import json
import os
import shutil
import subprocess
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.poetry import forms  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CASES = json.load(open(os.path.join(ROOT, "backend", "tests", "fixtures", "metrics_cases.json"), encoding="utf-8"))["verses"]
VERSE_JS = os.path.join(ROOT, "frontend", "src", "lib", "metrics", "verse.js")
# Known differences, written down instead of changing forms.py (see docs/atlas-progreso.md, P1).
KNOWN = {"süave": "forms.py no respeta la diéresis escrita: cuenta 2 donde la diéresis obliga a 3"}


def _js_ranges():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node en este equipo")
    url = "file:///" + VERSE_JS.replace("\\", "/").lstrip("/")
    script = (f"const m = await import({json.dumps(url)});"
              f"const cases = {json.dumps([c['text'] for c in CASES], ensure_ascii=False)};"
              "console.log(JSON.stringify(cases.map((t) => { const s = m.scanVerse(t); return [s.min, s.max, s.count] })))")
    out = subprocess.run([node, "--input-type=module", "-e", script], capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def test_forms_syllables_falls_inside_the_js_range():
    ranges = _js_ranges()
    outside = []
    for case, (lo, hi, preferred) in zip(CASES, ranges):
        assert preferred == case["count"], case["text"]
        n = forms.syllables(case["text"])
        if not lo <= n <= hi and case["text"] not in KNOWN:
            outside.append((case["text"], n, lo, hi))
    assert outside == [], outside
