"""
Secret Societies: private groups inside the Tertulia, by invitation only.

A society belongs to its members and to nobody else: no feed, profile, search or
recommendation ever reads these tables, and every route checks membership first
(services/societies.py). A direct URL to a society you are not in looks like a
missing one (404).

* Roles: `captain` (the founder; there is always exactly one), `guardian`
  (administrators) and `member`.
* Names are copied into the rows so a message keeps its author's name if the
  account is deleted (the user columns become NULL).
* Votes are secret: the API only ever returns counts and the caller's own vote.
"""
from datetime import datetime

from models import db


def _now():
    return datetime.utcnow()


class Society(db.Model):
    __tablename__ = "societies"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    motto = db.Column(db.String(160))
    oath = db.Column(db.Text)  # the founder writes it; every new member reads it on the way in
    emblem_data = db.Column(db.LargeBinary)  # the elected coat of arms / flag (WebP, PNG or JPEG)
    emblem_mime = db.Column(db.String(40))
    emblem_version = db.Column(db.Integer, nullable=False, default=0)
    anthem = db.Column(db.JSON)  # the elected song card (title, artist, artwork, preview)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    created_at = db.Column(db.DateTime, default=_now)


class SocietyMember(db.Model):
    __tablename__ = "society_members"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = db.Column(db.String(10), nullable=False, default="member")  # captain | guardian | member
    alias = db.Column(db.String(40))  # optional pen name inside the society
    name = db.Column(db.String(120), nullable=False)
    joined_at = db.Column(db.DateTime, default=_now)
    last_read_id = db.Column(db.Integer, nullable=False, default=0)  # newest message seen, for the unread dots
    __table_args__ = (
        db.UniqueConstraint("society_id", "user_id", name="uq_society_member"),
        db.CheckConstraint("role in ('captain', 'guardian', 'member')", name="ck_society_member_role"),
    )


class SocietyInvite(db.Model):
    __tablename__ = "society_invites"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    code = db.Column(db.String(40), nullable=False, unique=True)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    created_at = db.Column(db.DateTime, default=_now)
    expires_at = db.Column(db.DateTime, nullable=False)
    max_uses = db.Column(db.Integer, nullable=False, default=1)
    uses = db.Column(db.Integer, nullable=False, default=0)
    revoked_at = db.Column(db.DateTime)


class SocietyTopic(db.Model):
    """A table of discussion («Muerte», «Amor»…). «General» always exists."""

    __tablename__ = "society_topics"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(40), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)
    is_general = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("society_id", "name", name="uq_society_topic_name"),)


class SocietyMessage(db.Model):
    __tablename__ = "society_messages"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    topic_id = db.Column(db.Integer, db.ForeignKey("society_topics.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    author_name = db.Column(db.String(120), nullable=False)
    kind = db.Column(db.String(8), nullable=False, default="text")  # text | verse | poem | quote | book | system
    body = db.Column(db.Text, nullable=False, default="")
    meta = db.Column(db.JSON)  # poem/book/quote: {title, author, page}
    reply_to_id = db.Column(db.Integer)  # not a foreign key on purpose: the reply stays if the original is deleted
    client_key = db.Column(db.String(64))  # makes a retried send idempotent
    pinned_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=_now, index=True)
    deleted_at = db.Column(db.DateTime)
    __table_args__ = (
        db.UniqueConstraint("society_id", "author_id", "client_key", name="uq_society_message_once"),
        db.CheckConstraint("kind in ('text', 'verse', 'poem', 'quote', 'book', 'system')", name="ck_society_message_kind"),
    )


class SocietyReaction(db.Model):
    """A seal on a message: candle (it moved me), quill (well written), anchor (strong argument), question (let's debate)."""

    __tablename__ = "society_reactions"
    id = db.Column(db.Integer, primary_key=True)
    message_id = db.Column(db.Integer, db.ForeignKey("society_messages.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    seal = db.Column(db.String(10), nullable=False)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.UniqueConstraint("message_id", "user_id", "seal", name="uq_society_reaction"),
        db.CheckConstraint("seal in ('candle', 'quill', 'anchor', 'question')", name="ck_society_reaction_seal"),
    )


class SocietyBallot(db.Model):
    """A vote to choose the anthem or the emblem. One open ballot per kind at a time."""

    __tablename__ = "society_ballots"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(8), nullable=False)  # anthem | emblem
    status = db.Column(db.String(8), nullable=False, default="open")  # open | tied | closed
    opened_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    opened_at = db.Column(db.DateTime, default=_now)
    closes_at = db.Column(db.DateTime, nullable=False)
    closed_at = db.Column(db.DateTime)
    winner_id = db.Column(db.Integer)  # a SocietyProposal id
    __table_args__ = (
        db.CheckConstraint("kind in ('anthem', 'emblem')", name="ck_society_ballot_kind"),
        db.CheckConstraint("status in ('open', 'tied', 'closed')", name="ck_society_ballot_status"),
    )


class SocietyProposal(db.Model):
    __tablename__ = "society_proposals"
    id = db.Column(db.Integer, primary_key=True)
    ballot_id = db.Column(db.Integer, db.ForeignKey("society_ballots.id", ondelete="CASCADE"), nullable=False, index=True)
    proposer_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    song = db.Column(db.JSON)  # anthem: the catalog card
    image_data = db.Column(db.LargeBinary)  # emblem
    image_mime = db.Column(db.String(40))
    caption = db.Column(db.String(120))
    created_at = db.Column(db.DateTime, default=_now)
    removed_at = db.Column(db.DateTime)


class SocietyVote(db.Model):
    __tablename__ = "society_votes"
    id = db.Column(db.Integer, primary_key=True)
    ballot_id = db.Column(db.Integer, db.ForeignKey("society_ballots.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    proposal_id = db.Column(db.Integer, db.ForeignKey("society_proposals.id", ondelete="CASCADE"), nullable=False)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("ballot_id", "user_id", name="uq_society_vote_once"),)


class SocietyEvent(db.Model):
    """The cuaderno de actas: a short line for every milestone of the society."""

    __tablename__ = "society_events"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(16), nullable=False)  # founded | joined | left | anthem | emblem | oath | role
    text = db.Column(db.String(300), nullable=False)
    created_at = db.Column(db.DateTime, default=_now, index=True)


class SocietyTopicProposal(db.Model):
    """A topic a member wishes for; a Guardian approves it (it becomes a SocietyTopic) or discards it."""

    __tablename__ = "society_topic_proposals"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(40), nullable=False)
    proposer_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    proposer_name = db.Column(db.String(120), nullable=False)
    created_at = db.Column(db.DateTime, default=_now)


class SocietyDayVerse(db.Model):
    """The verso del día: typed by a Guardian, kept exactly as written. Nothing generates or rewrites it."""

    __tablename__ = "society_day_verses"
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), primary_key=True)
    body = db.Column(db.Text, nullable=False)
    author = db.Column(db.String(120))
    set_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    updated_at = db.Column(db.DateTime, default=_now)


class SocietyLetter(db.Model):
    """A sealed letter from one member to another, inside one society. Only those two can read it."""

    __tablename__ = "society_letters"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    sender_name = db.Column(db.String(120), nullable=False)
    recipient_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_name = db.Column(db.String(120), nullable=False)
    body = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=_now)
    opened_at = db.Column(db.DateTime)


class SocietyChallenge(db.Model):
    """A goal the whole society reaches together: no streaks, no ranking."""

    __tablename__ = "society_challenges"
    id = db.Column(db.Integer, primary_key=True)
    society_id = db.Column(db.Integer, db.ForeignKey("societies.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(120), nullable=False)
    unit = db.Column(db.String(40), nullable=False, default="")
    goal = db.Column(db.Integer, nullable=False)
    created_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    created_at = db.Column(db.DateTime, default=_now)
    completed_at = db.Column(db.DateTime)


class SocietyChallengeMark(db.Model):
    """One contribution to a challenge."""

    __tablename__ = "society_challenge_marks"
    id = db.Column(db.Integer, primary_key=True)
    challenge_id = db.Column(db.Integer, db.ForeignKey("society_challenges.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    note = db.Column(db.String(160))
    created_at = db.Column(db.DateTime, default=_now)


class SocietyMemberVerse(db.Model):
    """The verse a member chose on arriving, shown on their credential exactly as they typed it."""

    __tablename__ = "society_member_verses"
    member_id = db.Column(db.Integer, db.ForeignKey("society_members.id", ondelete="CASCADE"), primary_key=True)
    body = db.Column(db.String(300), nullable=False)
    updated_at = db.Column(db.DateTime, default=_now)


class SocietyAnthemAudio(db.Model):
    """The MP3 behind an anthem proposal; served only to members."""

    __tablename__ = "society_anthem_audio"
    proposal_id = db.Column(db.Integer, db.ForeignKey("society_proposals.id", ondelete="CASCADE"), primary_key=True)
    data = db.Column(db.LargeBinary, nullable=False)
    size = db.Column(db.Integer, nullable=False)
