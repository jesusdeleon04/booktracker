"""
«Fue bonito mientras duró»: the copy each person takes with them, and the final erasure.

* `build_zip` writes one person's copy of a couple's book: a readable, printable index.html, every letter as a
  .txt, the photos, and the same data as datos.json. Words are copied exactly as written (only escaped for HTML).
  It contains what that person could see: what they hid or the other person withdrew is not in it.
* `purge_couple` erases a universe for good: letters, pieces, photos, plans, chapters, the couple and its notices.
* A closed book is erased when both people confirm, or `GRACE_DAYS` after it was closed, whichever comes first.
"""
import io
import json
import re
import unicodedata
import zipfile
from datetime import datetime, timedelta
from html import escape

from models import db
from pareja_keepsake_models import CoupleKeepsake
from pareja_models import Couple, CoupleChapter, CoupleLetter, CoupleMedia, CoupleObject, CouplePlan
from pareja_sheets_models import CouplePage, CouplePageItem
from services import pareja as P
from services import pareja_keepsakes as K
from services import pareja_sheets as H
from social_models import Notification

GRACE_DAYS = 30
_last_sweep = {"day": None}

EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


def delete_on(couple):
    return couple.closed_at + timedelta(days=GRACE_DAYS) if couple.closed_at else None


def farewell_state(couple, me_id):
    mine_col = "farewell_inviter_at" if couple.inviter_id == me_id else "farewell_partner_at"
    other_col = "farewell_partner_at" if couple.inviter_id == me_id else "farewell_inviter_at"
    return {"mine": getattr(couple, mine_col) is not None, "theirs": getattr(couple, other_col) is not None,
            "deleteOn": delete_on(couple).isoformat() + "Z" if delete_on(couple) else None}


def confirm(couple, me_id):
    """Marks my confirmation; erases the universe if the other person had already confirmed. Returns True if erased."""
    col = "farewell_inviter_at" if couple.inviter_id == me_id else "farewell_partner_at"
    if getattr(couple, col) is None:
        setattr(couple, col, datetime.utcnow())
    # A person whose account is gone cannot confirm: their side counts as done.
    gone_inviter = couple.inviter_id is None
    gone_partner = couple.partner_id is None
    done_inviter = couple.farewell_inviter_at is not None or gone_inviter
    done_partner = couple.farewell_partner_at is not None or gone_partner
    if done_inviter and done_partner:
        purge_couple(couple)
        return True
    db.session.commit()
    return False


def purge_couple(couple):
    cid = couple.id
    letter_ids = [i for (i,) in db.session.query(CoupleLetter.id).filter_by(couple_id=cid)]
    if H.ready():
        CouplePageItem.query.filter_by(couple_id=cid).delete(synchronize_session=False)
        CouplePage.query.filter_by(couple_id=cid).delete(synchronize_session=False)
    if H.ready("couple_keepsakes"):
        CoupleKeepsake.query.filter_by(couple_id=cid).delete(synchronize_session=False)
    CoupleObject.query.filter_by(couple_id=cid).delete(synchronize_session=False)
    CouplePlan.query.filter_by(couple_id=cid).delete(synchronize_session=False)
    CoupleLetter.query.filter_by(couple_id=cid).delete(synchronize_session=False)
    CoupleMedia.query.filter_by(couple_id=cid).delete(synchronize_session=False)
    CoupleChapter.query.filter_by(couple_id=cid).delete(synchronize_session=False)
    if letter_ids:
        Notification.query.filter(Notification.kind == "couple_letter", Notification.ref_id.in_(letter_ids)).delete(synchronize_session=False)
    Notification.query.filter(Notification.kind.in_(("couple_invite", "couple_accept")), Notification.ref_id == cid).delete(synchronize_session=False)
    Couple.query.filter_by(id=cid).delete(synchronize_session=False)
    db.session.commit()


def sweep_expired(force=False):
    """Erases the books closed more than GRACE_DAYS ago. Cheap: at most once a day per process, and on demand."""
    today = datetime.utcnow().date()
    if not force and _last_sweep["day"] == today:
        return 0
    _last_sweep["day"] = today
    old = Couple.query.filter(Couple.status == "closed", Couple.closed_at < datetime.utcnow() - timedelta(days=GRACE_DAYS)).all()
    for couple in old:
        purge_couple(couple)
    return len(old)


# ── the copy ──────────────────────────────────────────────────────────────


def _slug(text, n=40):
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")[:n] or "sin-titulo"


def _day(dt):
    return dt.date().isoformat() if dt else ""


def collect(couple, me_id):
    """Everything this person may take: (chapters, entries). Entries are plain dicts in chronological order."""
    chapters = CoupleChapter.query.filter_by(couple_id=couple.id, withdrawn_at=None).order_by(CoupleChapter.position, CoupleChapter.id).all()
    entries = []
    for l in CoupleLetter.query.filter_by(couple_id=couple.id).all():
        if not P.letter_visible(l, me_id):
            continue
        entries.append({"type": "letter" if l.status == "sent" else "draft", "id": l.id, "date": _day(l.sent_at or l.created_at),
                        "chapterId": l.chapter_id, "author": l.author_name, "subject": l.subject, "dedication": l.dedication or "",
                        "content": l.content, "stationery": l.stationery, "seal": l.seal, "sentAt": l.sent_at.isoformat() if l.sent_at else None})
    for o in CoupleObject.query.filter_by(couple_id=couple.id, withdrawn_at=None).all():
        entries.append({"type": o.kind, "id": o.id, "date": o.happened_on or _day(o.created_at), "chapterId": o.chapter_id, "author": o.author_name,
                        "title": o.title, "body": o.body, "source": o.source or "", "url": o.url or "", "mediaId": o.media_id,
                        "song": {"provider": o.music_provider, "id": o.music_id, "preview": o.preview_url, "store": o.store_url} if o.music_id else None})
    for p in CouplePlan.query.filter_by(couple_id=couple.id, status="done", withdrawn_at=None).all():
        entries.append({"type": "date", "id": p.id, "date": p.planned_for or _day(p.done_at or p.created_at), "chapterId": None, "author": p.author_name,
                        "title": p.title, "place": p.place or "", "body": "\n\n".join(t for t in (p.note, p.memory) if t)})
    entries.sort(key=lambda e: (e["date"] or "", e["type"], e["id"]))
    return chapters, entries


STYLE = """body{margin:0;background:#f3e7cf;color:#2b1b0f;font:18px/1.7 Georgia,'Times New Roman',serif}
main{max-width:46rem;margin:0 auto;padding:3rem 1.2rem}h1{font-weight:400;font-size:2.6rem;text-align:center;margin:.2em 0}
.sub{text-align:center;color:#6d5841;font-style:italic}h2{font-weight:400;font-size:1.8rem;border-bottom:1px solid #c9b48a;margin-top:3rem}
article{background:#fbf3df;border:1px solid #d9c79d;border-radius:4px;padding:1.4rem 1.6rem;margin:1.6rem 0;break-inside:avoid}
.meta{font:12px/1.4 'Courier New',monospace;letter-spacing:.08em;text-transform:uppercase;color:#6d5841}
.body{white-space:pre-wrap;font-family:'Courier New',monospace;font-size:16px}.ded{font-style:italic;text-align:center}
img{max-width:100%;border:8px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,.25)}@media print{body{background:#fff}article{border-color:#ccc}}"""


def build_zip(couple, me_id):
    chapters, entries = collect(couple, me_id)
    partner = P.other_name(couple, me_id)
    me_name = couple.inviter_name if couple.inviter_id == me_id else couple.partner_name
    media = {m.id: m for m in CoupleMedia.query.filter_by(couple_id=couple.id).all()}
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for n, e in enumerate(entries, 1):
            if e["type"] in ("letter", "draft"):
                folder = "cartas" if e["type"] == "letter" else "cartas/borradores"
                name = f"{folder}/{e['date'] or 'sin-fecha'}_{n:03d}_{_slug(e['author'], 20)}_{_slug(e['subject'])}.txt"
                head = f"De: {e['author']}\nFecha: {e['date']}\nAsunto: {e['subject']}\n"
                if e["dedication"]:
                    head += f"Dedicatoria: {e['dedication']}\n"
                z.writestr(name, head + "\n" + e["content"] + "\n")
            m = media.get(e.get("mediaId"))
            if m is not None:
                name = f"fotos/{n:03d}.{EXT.get(m.mime, 'img')}"
                e["file"] = name
                z.writestr(name, bytes(m.data))

        def block(e):
            when = escape(e["date"] or "")
            who = escape(e["author"] or "")
            kind = {"letter": "Carta", "draft": "Borrador", "memory": "Recuerdo", "quote": "Cita", "milestone": "Hito", "photo": "Foto",
                    "song": "Canción", "video": "Vídeo", "date": "Cita vivida"}[e["type"]]
            out = [f'<article><p class="meta">{escape(kind)} · {when} · {who}</p>']
            if e.get("subject") or e.get("title"):
                out.append(f"<h3>{escape(e.get('subject') or e.get('title'))}</h3>")
            if e.get("dedication"):
                out.append(f'<p class="ded">{escape(e["dedication"])}</p>')
            if e.get("file"):
                out.append(f'<p><img src="{escape(e["file"])}" alt=""></p>')
            body = e.get("content") or e.get("body") or ""
            if body:
                out.append(f'<div class="body">{escape(body)}</div>')
            if e.get("source"):
                out.append(f'<p class="meta">{escape(e["source"])}</p>')
            if e.get("place"):
                out.append(f'<p class="meta">{escape(e["place"])}</p>')
            if e.get("url"):
                out.append(f'<p><a href="{escape(e["url"])}">{escape(e["url"])}</a></p>')
            out.append("</article>")
            return "".join(out)

        parts = [f"<!doctype html><html lang='es'><meta charset='utf-8'><title>Eros</title><style>{STYLE}</style><main>",
                 f"<h1>Eros</h1><p class='sub'>{escape(me_name)} y {escape(partner)}</p>"]
        if couple.started_on:
            parts.append(f"<p class='sub'>{escape(couple.started_on)}</p>")
        loose = [e for e in entries if not e["chapterId"]]
        parts += [block(e) for e in loose]
        for ch in chapters:
            parts.append(f"<h2>{escape(ch.title)}</h2>")
            parts += [block(e) for e in entries if e["chapterId"] == ch.id]
        sheets = H.pages_of(couple, me_id) if H.ready() else []
        for n, page in enumerate(sheets, 1):
            parts.append(f"<h2>Hoja {n}</h2>")
            for item in page["items"]:
                source = item["source"] or {}
                out = ['<article><p class="meta">Pegado al libro</p>']
                for text in (source.get("title"), item["caption"]):
                    if text:
                        out.append(f"<h3>{escape(text)}</h3>")
                for text in (source.get("body"), item["note"]):
                    if text:
                        out.append(f'<div class="body">{escape(text)}</div>')
                parts.append("".join(out) + "</article>")
        keepsakes = []
        rows = CoupleKeepsake.query.filter_by(couple_id=couple.id, withdrawn_at=None).order_by(CoupleKeepsake.id).all() if H.ready("couple_keepsakes") else []
        if rows:
            parts.append("<h2>Reliquias</h2>")
        for k in rows:
            d = K.keepsake_dict(k, me_id)
            files = []
            if not d["sealed"]:  # a note never opened is not part of the other person's copy
                photo = media.get(k.media_id)
                if photo is not None:
                    files.append(f"reliquias/{k.id:04d}.{EXT.get(photo.mime, 'img')}")
                    z.writestr(files[-1], bytes(photo.data))
                if k.audio_mime:
                    files.append(f"reliquias/{k.id:04d}-audio.{k.audio_mime.split('/')[1].replace('mpeg', 'mp3').replace('x-', '')}")
                    z.writestr(files[-1], bytes(k.audio))
            d["files"] = files
            keepsakes.append(d)
            out = [f'<article><p class="meta">{escape(k.author_name)}</p>']
            if d["title"]:
                out.append(f"<h3>{escape(d['title'])}</h3>")
            extra = d.get("extra") or {}
            texts = [d.get("body"), extra.get("lyric"), extra.get("note"), extra.get("back")] + [t["text"] for t in extra.get("turns", [])]
            out += [f'<div class="body">{escape(t)}</div>' for t in texts if t]
            out += [f'<p><img src="{escape(f)}" alt=""></p>' if "-audio" not in f else f'<p><audio controls src="{escape(f)}"></audio></p>' for f in files]
            if extra.get("spotify"):
                out.append(f'<p><a href="https://open.spotify.com/{escape(extra["spotify"])}">Spotify</a></p>')
            parts.append("".join(out) + "</article>")
        parts.append("</main></html>")
        z.writestr("index.html", "".join(parts))
        data = {"libro": "Eros", "personas": [me_name, partner], "desde": couple.started_on,
                "capitulos": [{"id": c.id, "titulo": c.title} for c in chapters],
                "piezas": [{k: v for k, v in e.items() if k != "mediaId"} for e in entries],
                "hojas": sheets, "reliquias": keepsakes}
        z.writestr("datos.json", json.dumps(data, ensure_ascii=False, indent=2))
    buf.seek(0)
    return buf
