"""
Local development launcher for Nuestro Libro with two simulated accounts.

    set BOOKTRACKER_DEV_PAREJA=1        (PowerShell:  $env:BOOKTRACKER_DEV_PAREJA = "1")
    python backend/scripts/dev_pareja.py

It starts the API on http://127.0.0.1:5000 in multi-user mode with a stub that accepts only the
tokens "dev-ana" and "dev-bea", on its own throwaway SQLite file (backend/data/dev-pareja.db): your
real library is never opened. Ana and Bea start as accepted friends so you can invite one from the other.
Then, after `npm run build`, open one window per account:

    http://127.0.0.1:5000/tertulia/pareja?devpareja=ana
    http://localhost:5000/tertulia/pareja?devpareja=bea      (a different host keeps a different tab/session)

It refuses to run unless the flag is set, on a hosted platform (Render, Cloud Run) or with a non-SQLite database.
"""
import os
import sys
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

DEV_TOKENS = {
    "dev-ana": {"uid": "dev00000-0000-0000-0000-00000000000a", "email": "ana@example.com", "name": "Ana Dev", "picture": None},
    "dev-bea": {"uid": "dev00000-0000-0000-0000-00000000000b", "email": "bea@example.com", "name": "Bea Dev", "picture": None},
}


def guard(env=os.environ):
    if env.get("BOOKTRACKER_DEV_PAREJA") != "1":
        return "Falta BOOKTRACKER_DEV_PAREJA=1: este arranque solo existe para probar Nuestro Libro en local."
    if env.get("RENDER") or env.get("K_SERVICE") or env.get("BOOKTRACKER_AUTH"):
        return "Este arranque no se ejecuta en Render, Cloud Run ni con un login real configurado."
    if env.get("DATABASE_URL", "sqlite").split(":", 1)[0] != "sqlite":
        return "Este arranque solo usa SQLite local."
    return None


def main():
    problem = guard()
    if problem:
        sys.exit(problem)
    os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(os.path.dirname(HERE), "data", "dev-pareja.db").replace("\\", "/")
    import config

    config.AUTH_REQUIRED = True
    config.SUPABASE_URL = config.SUPABASE_URL or "http://dev.invalid"
    from services import auth

    auth.verify = lambda token: DEV_TOKENS.get(token)
    from app import create_app

    app = create_app(os.environ["DATABASE_URL"])
    with app.app_context():
        seed()
    print(" * Nuestro Libro (desarrollo): cuentas simuladas ana y bea, base de datos aparte.")
    print(" * Abre /tertulia/pareja?devpareja=ana  y  /tertulia/pareja?devpareja=bea")
    app.run(host="127.0.0.1", port=config.PORT, debug=False, threaded=True)


def seed():
    """Ana and Bea exist and are friends (idempotent)."""
    from models import ReaderProfile, User, db
    from services import social as S
    from social_models import FriendLink

    users = []
    for token, info in DEV_TOKENS.items():
        user = User.query.filter_by(supabase_uid=info["uid"]).first()
        if user is None:
            user = User(handle=f"u-{info['uid']}", supabase_uid=info["uid"], email=info["email"])
            db.session.add(user)
            db.session.flush()
            db.session.add(ReaderProfile(user_id=user.id, genres=[], preferences={}, favorite_authors=[], display_name=info["name"], onboarded_at=datetime.utcnow()))
        users.append(user)
    db.session.commit()
    a, b = users
    from flask import g

    for user, info in zip(users, DEV_TOKENS.values()):
        g._bt_auth = info
        S.ensure_profile(user)
    lo, hi = S.pair(a.id, b.id)
    if not FriendLink.query.filter_by(user_low=lo, user_high=hi).first():
        db.session.add(FriendLink(user_low=lo, user_high=hi, requested_by=a.id, status="accepted"))
    db.session.commit()


if __name__ == "__main__":
    main()
