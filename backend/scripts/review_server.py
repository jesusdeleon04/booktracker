"""Isolated Booktracker for visual review: temporary SQLite database, stubbed sign-in, any built frontend.

    python backend/scripts/review_server.py --port 5071 --dist <folder with the built frontend> --tokens tokens.json

`tokens.json` maps a name to a token: {"ana": "<jwt-like>", "bea": "..."}; each token signs in the matching
fixed test user. Nothing here can reach a real database (see review_guard).
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import review_guard  # noqa: E402

args = argparse.ArgumentParser()
args.add_argument("--port", type=int, default=5071)
args.add_argument("--dist", required=True)
args.add_argument("--tokens", required=True)
opts = args.parse_args()

data = review_guard.use_temp_database("booktracker-review-")
os.environ["BOOKTRACKER_AUTH"] = "supabase"
os.environ["SUPABASE_URL"] = f"http://localhost:{opts.port}"
os.environ["SUPABASE_PUBLISHABLE_KEY"] = "sb_publishable_prueba_local"
sys.path.insert(0, os.path.dirname(HERE))
sys.dont_write_bytecode = True

import config  # noqa: E402

review_guard.assert_temporary(config)
config.FRONTEND_DIST = opts.dist
from services import auth, book_files, studio_audio  # noqa: E402

tokens = json.load(open(opts.tokens, encoding="utf-8"))
people = [("aaaaaaaa-0000-0000-0000-000000000001", "ana@example.test", "Ana Autora"),
          ("bbbbbbbb-0000-0000-0000-000000000002", "bea@example.test", "Bea Lectora"),
          ("cccccccc-0000-0000-0000-000000000003", "caro@example.test", "Caro Ajena")]
users = {tokens[name]: {"uid": uid, "email": email, "name": full}
         for name, (uid, email, full) in zip(("ana", "bea", "caro"), people) if name in tokens}
auth.verify = lambda token: users.get(token)
studio_audio.audio_storage_for = lambda token=None: studio_audio.LocalStorage(root=os.path.join(data, "audio"))
book_files.storage_for = lambda token=None: book_files.LocalStorage(root=os.path.join(data, "books"))
from app import app  # noqa: E402

review_guard.assert_temporary(config)  # once more, with the app built
print("review database (temporary):", os.path.basename(config.DATABASE_URL), flush=True)
app.run(host="127.0.0.1", port=opts.port, threaded=True)
