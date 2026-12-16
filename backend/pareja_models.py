"""
Nuestro Libro: the couples' universe inside the Tertulia.

Everything here belongs to exactly two people. Nothing in these tables is ever
read by a feed, a profile or a recommendation: the only readers are the two
members of the couple, checked on every request (services/pareja.py).

* A couple is born `pending` (an invitation between accepted friends), becomes
  `active` when the other person accepts and `closed` when either of them closes
  it. A closed book is read-only for both; each person may then withdraw what
  they wrote.
* A sent letter is a frozen copy: no route edits it, and in Postgres a trigger
  refuses it (see supabase/migrations/20261221120000_pareja.sql).
* Names are copied into the rows, so if an account is deleted the other person
  keeps their copy of the book (the user columns become NULL).
"""
from datetime import datetime

from models import db


def _now():
    return datetime.utcnow()


class Couple(db.Model):
    __tablename__ = "couples"
    id = db.Column(db.Integer, primary_key=True)
    inviter_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    partner_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    inviter_name = db.Column(db.String(120), nullable=False)
    partner_name = db.Column(db.String(120), nullable=False)
    status = db.Column(db.String(10), nullable=False, default="pending", index=True)  # pending | active | closed | declined
    started_on = db.Column(db.String(10))  # YYYY-MM-DD, written by the couple (their own anniversary)
    message = db.Column(db.String(280))  # the few lines the inviter wrote when asking; shown only to the two of them
    # «Fue bonito mientras duró»: each person confirms they downloaded their copy and want the book erased.
    # It is erased for good when both confirm or 30 days after closing (services/pareja.purge_closed).
    farewell_inviter_at = db.Column(db.DateTime)
    farewell_partner_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=_now)
    accepted_at = db.Column(db.DateTime)
    closed_at = db.Column(db.DateTime)
    closed_by = db.Column(db.Integer)  # a user id; not a foreign key on purpose (the account may be gone)
    __table_args__ = (
        db.CheckConstraint("status in ('pending', 'active', 'closed', 'declined')", name="ck_couple_status"),
    )


class CoupleChapter(db.Model):
    """A chapter of the living book; the couple names it themselves."""

    __tablename__ = "couple_chapters"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    title = db.Column(db.String(120), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, default=_now)
    withdrawn_at = db.Column(db.DateTime)


class CoupleLetter(db.Model):
    """A letter between the two. `draft` is private to its author; `sent` is frozen."""

    __tablename__ = "couple_letters"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    author_name = db.Column(db.String(120), nullable=False)
    client_key = db.Column(db.String(64), nullable=False)
    status = db.Column(db.String(8), nullable=False, default="draft")  # draft | sent
    subject = db.Column(db.String(300), nullable=False, default="")
    dedication = db.Column(db.String(160))  # a line written by the author, shown on the envelope
    content = db.Column(db.Text, nullable=False, default="")
    word_count = db.Column(db.Integer, default=0)
    stationery = db.Column(db.String(20), nullable=False, default="marfil")
    seal = db.Column(db.String(20), nullable=False, default="lacre")
    chapter_id = db.Column(db.Integer, db.ForeignKey("couple_chapters.id", ondelete="SET NULL"), index=True)
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime)
    sent_at = db.Column(db.DateTime, index=True)
    read_at = db.Column(db.DateTime)  # when the other person opened it
    hidden_author_at = db.Column(db.DateTime)  # each person may keep a letter out of their own view
    hidden_partner_at = db.Column(db.DateTime)
    withdrawn_at = db.Column(db.DateTime)  # only after the book is closed: the author takes it back
    __table_args__ = (
        db.UniqueConstraint("couple_id", "author_id", "client_key", name="uq_couple_letter_once"),
        db.CheckConstraint("status in ('draft', 'sent')", name="ck_couple_letter_status"),
    )


class CoupleMedia(db.Model):
    """A photo kept in the database (resized to WebP in the browser)."""

    __tablename__ = "couple_media"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    uploader_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    token = db.Column(db.String(40), nullable=False, unique=True)
    data = db.Column(db.LargeBinary, nullable=False)
    mime = db.Column(db.String(40), nullable=False)
    width = db.Column(db.Integer)
    height = db.Column(db.Integer)
    size = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, default=_now)


class CoupleObject(db.Model):
    """A collectible piece of the universe: memory, quote, milestone, photo, song or video link.
    Every word in it was written by the person named in `author_name`."""

    __tablename__ = "couple_objects"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    author_name = db.Column(db.String(120), nullable=False)
    kind = db.Column(db.String(10), nullable=False)  # memory | quote | milestone | photo | song | video
    title = db.Column(db.String(200), nullable=False, default="")
    body = db.Column(db.Text, nullable=False, default="")  # the memory, the quote, the caption
    source = db.Column(db.String(200))  # quote: who said it; song: artist
    url = db.Column(db.String(600))  # song / video: a link (never hosted here)
    # A dedicated song: the card of the catalog (iTunes Search today, Apple Music later) plus the author's own words in `body`.
    music_provider = db.Column(db.String(12))  # itunes | apple
    music_id = db.Column(db.String(40))
    artwork_url = db.Column(db.String(600))
    preview_url = db.Column(db.String(600))  # 30-second preview served by the catalog, never copied here
    store_url = db.Column(db.String(600))
    media_id = db.Column(db.Integer, db.ForeignKey("couple_media.id", ondelete="SET NULL"))
    chapter_id = db.Column(db.Integer, db.ForeignKey("couple_chapters.id", ondelete="SET NULL"), index=True)
    happened_on = db.Column(db.String(10))  # YYYY-MM-DD the couple gives it
    created_at = db.Column(db.DateTime, default=_now, index=True)
    withdrawn_at = db.Column(db.DateTime)
    __table_args__ = (
        db.CheckConstraint("kind in ('memory', 'quote', 'milestone', 'photo', 'song', 'video')", name="ck_couple_object_kind"),
    )


class CouplePlan(db.Model):
    """A date to imagine, propose, plan and, once lived, remember (Laboratorio de Citas)."""

    __tablename__ = "couple_plans"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    author_name = db.Column(db.String(120), nullable=False)
    title = db.Column(db.String(200), nullable=False)
    note = db.Column(db.Text, nullable=False, default="")
    place = db.Column(db.String(200))
    planned_for = db.Column(db.String(10))  # YYYY-MM-DD
    status = db.Column(db.String(10), nullable=False, default="idea")  # idea | proposed | planned | done
    memory = db.Column(db.Text)  # written by whoever closes it as lived
    created_at = db.Column(db.DateTime, default=_now)
    done_at = db.Column(db.DateTime)
    withdrawn_at = db.Column(db.DateTime)
    __table_args__ = (
        db.CheckConstraint("status in ('idea', 'proposed', 'planned', 'done')", name="ck_couple_plan_status"),
    )
