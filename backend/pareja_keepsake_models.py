"""
Eros · reliquias: everything the two make for each other that is not a letter, a date or an Archivo piece
(songs, sealed notes, capsules, polaroids, their weather, their dictionary, vouchers, places, films…).

One table for all of them: `kind` says what it is, `title`/`body` are the words a person wrote and `extra`
keeps the few details of each kind. Audio lives in the row (small, capped); photos reuse couple_media.
Nothing here is ever synchronised from outside: `origin` is always the person, `locked` freezes it.
"""
from models import JSONText, db
from pareja_models import _now

KINDS = ("music", "dedicated", "photo", "capsule", "weather", "slip", "word", "story", "voucher", "place", "film")
SEALED_KINDS = ("dedicated", "capsule")  # the other person receives nothing inside until it is opened


class CoupleKeepsake(db.Model):
    __tablename__ = "couple_keepsakes"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    author_name = db.Column(db.String(120), nullable=False)
    kind = db.Column(db.String(12), nullable=False)
    title = db.Column(db.String(200), nullable=False, default="")
    body = db.Column(db.Text, nullable=False, default="")
    paper = db.Column(db.String(12), nullable=False, default="marfil")
    extra = db.Column(JSONText, default=dict)
    media_id = db.Column(db.Integer, db.ForeignKey("couple_media.id", ondelete="SET NULL"))
    audio = db.deferred(db.Column(db.LargeBinary))
    audio_mime = db.Column(db.String(40))
    audio_size = db.Column(db.Integer, nullable=False, default=0)
    open_at = db.Column(db.String(10))  # YYYY-MM-DD: a capsule cannot be opened before
    opened_at = db.Column(db.DateTime)
    locked = db.Column(db.Boolean, nullable=False, default=False)
    author_fields = db.Column(JSONText, default=list)
    origin = db.Column(db.String(8), nullable=False, default="author")
    sync_state = db.Column(db.String(10), nullable=False, default="clean")
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime)
    withdrawn_at = db.Column(db.DateTime)
