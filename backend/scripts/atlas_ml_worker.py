"""Atlas narrativo · the ML worker (Fase 10). A process of its own, never the web server.

    ATLAS_ML=worker DATABASE_URL=... python backend/scripts/atlas_ml_worker.py            # keeps polling
    ATLAS_ML=worker DATABASE_URL=... python backend/scripts/atlas_ml_worker.py --once     # one pass, then exits

It picks finished analyses that asked for the ML layer (the web process marks them when ATLAS_ML=worker) and
adds spaCy and FastEmbed proposals through the reconciler. Needs `pip install spacy fastembed` and
`python -m spacy download es_core_news_sm` in this process only, and about 1 GB of memory.
See docs/atlas-ml-worker.md.
"""
import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def main(argv=None):
    p = argparse.ArgumentParser(description="Capa de ML del Atlas (proceso aparte).")
    p.add_argument("--once", action="store_true", help="una pasada y termina")
    p.add_argument("--every", type=int, default=60, help="segundos entre pasadas")
    a = p.parse_args(argv)
    os.environ.setdefault("ATLAS_BACKGROUND", "0")
    from services import atlas_ml

    if not atlas_ml.enabled():
        print("ATLAS_ML no es «worker»: no hay nada que hacer.", file=sys.stderr)
        return 0
    from app import create_app
    from models import db

    app = create_app()
    while True:
        with app.app_context():
            for run in atlas_ml.pending_runs():
                try:
                    stats = atlas_ml.analyze_run(run)
                    print(f"análisis {run.id} (libro {run.book_id}): {stats}", flush=True)
                except Exception as exc:  # one book's failure never stops the others
                    db.session.rollback()
                    print(f"análisis {run.id}: falló ({type(exc).__name__})", file=sys.stderr, flush=True)
            db.session.remove()
        if a.once:
            return 0
        time.sleep(a.every)


if __name__ == "__main__":
    sys.exit(main())
