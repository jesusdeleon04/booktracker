"""
Tertulia: perfiles, amistades, obsequios (libros y poemas) y correspondencia.

Everything social is read and written by the API server only, like the rest of
the library. In Supabase these tables have RLS enabled with no policy and no
grants for anon/authenticated, so the public Data API can't read them; the
server checks friendship and blocks on every query. Rules that must hold
whatever the code does live in the schema: ordered unique friend pairs (no
self-friendship, no duplicate or contradictory requests), one share per
idempotency key, no protected poem text, and — in Postgres — a trigger that
makes a sent letter immutable.
"""
from models import JSONText, _now, db


class SocialProfile(db.Model):
    """Literary card of a user (1:1 with users)."""

    __tablename__ = "social_profiles"
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    username = db.Column(db.String(30), nullable=False, unique=True)  # always lowercase
    bio = db.Column(db.String(400))
    # Google data is kept apart so it never overwrites what the user customised.
    google_name = db.Column(db.String(120))
    google_avatar_url = db.Column(db.Text)
    avatar_mode = db.Column(db.String(10), nullable=False, default="google")  # google | custom | none
    avatar_data = db.Column(db.LargeBinary)
    avatar_mime = db.Column(db.String(40))
    avatar_token = db.Column(db.String(40), unique=True)
    favorite_books = db.Column(JSONText, default=list)  # snapshots chosen from the user's own library
    discoverable = db.Column(db.Boolean, nullable=False, default=True)  # found by name / @usuario
    email_lookup = db.Column(db.Boolean, nullable=False, default=True)  # found by exact e-mail
    show_genres = db.Column(db.String(8), nullable=False, default="friends")  # everyone | friends | nobody
    show_authors = db.Column(db.String(8), nullable=False, default="friends")
    show_books = db.Column(db.String(8), nullable=False, default="friends")
    show_reading = db.Column(db.String(8), nullable=False, default="friends")
    show_writings = db.Column(db.String(8), nullable=False, default="friends")  # friends | nobody (section of published writings)
    # Opt-in: my well-rated books may, anonymously, nudge my friends' suggestions.
    share_taste = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    # Private profile: following needs the owner's approval and public poems are only for approved followers
    # (and friends). Off by default: following is direct.
    is_private = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now, onupdate=_now)


class FriendLink(db.Model):
    """One row per pair of people: a pending request, an accepted friendship or
    a declined request. The pair is stored ordered (low < high), so duplicates
    and contradictory states (A→B and B→A at once) are impossible."""

    __tablename__ = "friend_links"
    id = db.Column(db.Integer, primary_key=True)
    user_low = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    user_high = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    requested_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(10), nullable=False, default="pending")  # pending | accepted | declined
    created_at = db.Column(db.DateTime, default=_now)
    responded_at = db.Column(db.DateTime)
    __table_args__ = (
        db.UniqueConstraint("user_low", "user_high", name="uq_friend_pair"),
        db.CheckConstraint("user_low < user_high", name="ck_friend_pair_order"),
        db.CheckConstraint("status in ('pending', 'accepted', 'declined')", name="ck_friend_status"),
        db.CheckConstraint("requested_by = user_low or requested_by = user_high", name="ck_friend_requester"),
    )


class UserBlock(db.Model):
    __tablename__ = "user_blocks"
    id = db.Column(db.Integer, primary_key=True)
    blocker_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    blocked_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.UniqueConstraint("blocker_id", "blocked_id", name="uq_block_pair"),
        db.CheckConstraint("blocker_id <> blocked_id", name="ck_block_self"),
    )


class Follow(db.Model):
    """One-way following between two people (unlike friendship, it needs no reply).

    `status` is "active" (the follower sees what the person makes public) or "pending" (the person has a
    private profile and has not approved yet). Direct vs approved following is decided by
    `SocialProfile.is_private`, not by the schema, so either policy fits."""

    __tablename__ = "follows"
    id = db.Column(db.Integer, primary_key=True)
    follower_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    followed_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(8), nullable=False, default="active")  # active | pending
    created_at = db.Column(db.DateTime, default=_now)
    responded_at = db.Column(db.DateTime)
    __table_args__ = (
        db.UniqueConstraint("follower_id", "followed_id", name="uq_follow_pair"),
        db.CheckConstraint("follower_id <> followed_id", name="ck_follow_self"),
        db.CheckConstraint("status in ('active', 'pending')", name="ck_follow_status"),
    )


class PoetFollow(db.Model):
    """A reader follows a classic poet of the catalogue (identified by its Wikidata Q-id)."""

    __tablename__ = "poet_follows"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    poet_qid = db.Column(db.String(20), nullable=False)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("user_id", "poet_qid", name="uq_poet_follow"),)


class UserMute(db.Model):
    """`user_id` no longer sees `muted_id` in their feeds (softer than blocking: nobody is told, nothing else changes)."""

    __tablename__ = "user_mutes"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    muted_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.UniqueConstraint("user_id", "muted_id", name="uq_user_mute"),
        db.CheckConstraint("user_id <> muted_id", name="ck_mute_self"),
    )


class FeedHide(db.Model):
    """«No me interesa»: a publication `user_id` does not want in their feeds."""

    __tablename__ = "feed_hides"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    publication_id = db.Column(db.Integer, db.ForeignKey("publications.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("user_id", "publication_id", name="uq_feed_hide"),)


class Report(db.Model):
    """A reader's report of a publication. The author is never told who reported. Three different readers'
    open reports take the publication out of the feeds and the poets list until someone reviews it."""

    __tablename__ = "reports"
    id = db.Column(db.Integer, primary_key=True)
    reporter_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    publication_id = db.Column(db.Integer, db.ForeignKey("publications.id", ondelete="CASCADE"), nullable=False, index=True)
    reason = db.Column(db.String(16), nullable=False)
    note = db.Column(db.String(500))
    status = db.Column(db.String(10), nullable=False, default="open")  # open | reviewed | dismissed
    created_at = db.Column(db.DateTime, default=_now, index=True)
    __table_args__ = (
        db.UniqueConstraint("reporter_id", "publication_id", name="uq_report_once"),
        db.CheckConstraint("status in ('open', 'reviewed', 'dismissed')", name="ck_report_status"),
    )


class SharedBook(db.Model):
    """A book recommended to one friend: a bibliographic snapshot (the sender's
    library row is never touched) plus the sender's note and rating."""

    __tablename__ = "shared_books"
    id = db.Column(db.Integer, primary_key=True)
    sender_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    client_key = db.Column(db.String(64), nullable=False)
    title = db.Column(db.String(400), nullable=False)
    subtitle = db.Column(db.String(400))
    authors = db.Column(JSONText, default=list)
    description = db.Column(db.Text)
    cover_url = db.Column(db.Text)
    year = db.Column(db.Integer)
    publisher = db.Column(db.String(255))
    page_count = db.Column(db.Integer)
    isbn13 = db.Column(db.String(20))
    language = db.Column(db.String(10))
    categories = db.Column(JSONText, default=list)
    genres = db.Column(JSONText, default=list)
    catalog_id = db.Column(db.String(80))
    ol_work_key = db.Column(db.String(40))
    google_id = db.Column(db.String(40))
    sender_rating = db.Column(db.Float)
    note = db.Column(db.String(1000))
    created_at = db.Column(db.DateTime, default=_now, index=True)
    seen_at = db.Column(db.DateTime)
    saved_book_id = db.Column(db.Integer, db.ForeignKey("books.id", ondelete="SET NULL"), index=True)
    reaction = db.Column(db.String(16))
    reply = db.Column(db.String(500))
    replied_at = db.Column(db.DateTime)
    recipient_hidden_at = db.Column(db.DateTime)
    sender_hidden_at = db.Column(db.DateTime)
    __table_args__ = (
        db.UniqueConstraint("sender_id", "recipient_id", "client_key", name="uq_shared_book_once"),
        db.CheckConstraint("sender_id <> recipient_id", name="ck_shared_book_self"),
    )


class SharedPoem(db.Model):
    """A poem shared with one friend. `text` is stored only when the poem is
    free in every jurisdiction the app knows; otherwise it is a reference."""

    __tablename__ = "shared_poems"
    id = db.Column(db.Integer, primary_key=True)
    sender_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    client_key = db.Column(db.String(64), nullable=False)
    poem_id = db.Column(db.String(700), nullable=False)
    title = db.Column(db.String(500), nullable=False)
    alt_title = db.Column(db.String(500))
    author_name = db.Column(db.String(200))
    author_qid = db.Column(db.String(20))
    author_birth = db.Column(db.Integer)
    author_death = db.Column(db.Integer)
    translator_name = db.Column(db.String(200))
    language = db.Column(db.String(10))
    collection = db.Column(db.String(500))
    year = db.Column(db.Integer)
    source_name = db.Column(db.String(120))
    source_url = db.Column(db.Text)
    rights_status = db.Column(db.String(16), nullable=False)
    rights_label = db.Column(db.String(120))
    attribution = db.Column(db.Text)
    linecount = db.Column(db.Integer)
    text = db.Column(db.Text)
    note = db.Column(db.String(1000))
    created_at = db.Column(db.DateTime, default=_now, index=True)
    seen_at = db.Column(db.DateTime)
    saved_at = db.Column(db.DateTime)
    reaction = db.Column(db.String(16))
    reply = db.Column(db.String(500))
    replied_at = db.Column(db.DateTime)
    recipient_hidden_at = db.Column(db.DateTime)
    sender_hidden_at = db.Column(db.DateTime)
    __table_args__ = (
        db.UniqueConstraint("sender_id", "recipient_id", "client_key", name="uq_shared_poem_once"),
        db.CheckConstraint("sender_id <> recipient_id", name="ck_shared_poem_self"),
        db.CheckConstraint("text is null or rights_status in ('public_domain', 'open_license')",
                           name="ck_shared_poem_text_free"),
    )


class Letter(db.Model):
    """A sent letter: a frozen copy of a Writer's Studio writing. The draft
    keeps living (privately) in the studio; the letter never changes."""

    __tablename__ = "letters"
    id = db.Column(db.Integer, primary_key=True)
    # If the sender deletes the account the letter stays with its recipients.
    sender_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    sender_name = db.Column(db.String(120), nullable=False)
    sender_username = db.Column(db.String(30))
    source_writing_id = db.Column(db.Integer, db.ForeignKey("studio_writings.id", ondelete="SET NULL"), index=True)
    in_reply_to_id = db.Column(db.Integer, db.ForeignKey("letters.id", ondelete="SET NULL"), index=True)
    client_key = db.Column(db.String(64), nullable=False)
    subject = db.Column(db.String(300), nullable=False, default="")
    content = db.Column(db.Text, nullable=False)
    word_count = db.Column(db.Integer, default=0)
    stationery = db.Column(db.String(20), nullable=False, default="marfil")
    seal = db.Column(db.String(20), nullable=False, default="lacre")
    cover_data = db.Column(db.LargeBinary)
    cover_mime = db.Column(db.String(40))
    cover_width = db.Column(db.Integer)
    cover_height = db.Column(db.Integer)
    sent_at = db.Column(db.DateTime, default=_now, index=True)
    sender_hidden_at = db.Column(db.DateTime)
    __table_args__ = (db.UniqueConstraint("sender_id", "client_key", name="uq_letter_once"),)


class LetterRecipient(db.Model):
    """Each recipient's own envelope: read state and their own decision to keep
    or remove the letter from their correspondence."""

    __tablename__ = "letter_recipients"
    id = db.Column(db.Integer, primary_key=True)
    letter_id = db.Column(db.Integer, db.ForeignKey("letters.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_name = db.Column(db.String(120), nullable=False)
    delivered_at = db.Column(db.DateTime, default=_now, index=True)
    read_at = db.Column(db.DateTime)
    hidden_at = db.Column(db.DateTime)
    __table_args__ = (db.UniqueConstraint("letter_id", "recipient_id", name="uq_letter_recipient"),)


class Notification(db.Model):
    __tablename__ = "notifications"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    # friend_request | friend_accept | book | poem | letter | reply
    kind = db.Column(db.String(24), nullable=False)
    actor_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    ref_id = db.Column(db.Integer)
    created_at = db.Column(db.DateTime, default=_now, index=True)
    read_at = db.Column(db.DateTime)


class SocialLookup(db.Model):
    """One row per e-mail lookup, only to rate-limit them (the e-mail isn't stored)."""

    __tablename__ = "social_lookups"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = db.Column(db.DateTime, default=_now, index=True)


class Publication(db.Model):
    """A writing from the Writer's Studio published in the Tertulia.

    Like a sent letter it is a frozen copy: title, text, category and cover are
    copied when the author publishes, and only change when the author asks to
    update the publication (`update_from_writing`) — editing the original in the
    studio never touches what friends are reading. Audience: "private" (only the
    author) or "friends" (accepted friends, checked on every request). Deleting
    the original writing keeps the publication (source_writing_id becomes NULL).
    """

    __tablename__ = "publications"
    id = db.Column(db.Integer, primary_key=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source_writing_id = db.Column(db.Integer, db.ForeignKey("studio_writings.id", ondelete="SET NULL"), index=True)
    client_key = db.Column(db.String(64), nullable=False)
    title = db.Column(db.String(300), nullable=False)
    intro = db.Column(db.String(600))
    content = db.Column(db.Text, nullable=False)
    word_count = db.Column(db.Integer, default=0)
    category_name = db.Column(db.String(80))
    category_color = db.Column(db.String(20))
    cover_data = db.Column(db.LargeBinary)
    cover_mime = db.Column(db.String(40))
    cover_width = db.Column(db.Integer)
    cover_height = db.Column(db.Integer)
    audience = db.Column(db.String(8), nullable=False, default="friends")  # private | friends
    # Format: escrito | poema | resena | carta (typed letter) | momento (reading moment). Any publication may also
    # be `is_public`: readable by any signed-in reader and part of the feeds; public poems also list their author
    # among the poets of Lectio. `is_public` only matters while audience is "friends" (and the profile is not private).
    kind = db.Column(db.String(12), nullable=False, default="escrito", server_default="escrito")
    is_public = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    published_at = db.Column(db.DateTime, default=_now, index=True)  # first time it reached friends
    updated_at = db.Column(db.DateTime)  # last time the author refreshed it from the writing
    withdrawn_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.UniqueConstraint("author_id", "client_key", name="uq_publication_once"),
        db.CheckConstraint("audience in ('private', 'friends')", name="ck_publication_audience"),
        db.CheckConstraint("kind in ('escrito', 'poema', 'resena', 'carta', 'momento')", name="ck_publication_kind"),
    )


class PublicationReaction(db.Model):
    """One discreet reaction per reader. Only the author sees who reacted."""

    __tablename__ = "publication_reactions"
    id = db.Column(db.Integer, primary_key=True)
    publication_id = db.Column(db.Integer, db.ForeignKey("publications.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    reaction = db.Column(db.String(16), nullable=False)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("publication_id", "user_id", name="uq_publication_reaction"),)


class PublicationComment(db.Model):
    """A reply to the author. Each reader has a private thread with the author:
    `thread_user_id` is the reader, `author_id` whoever wrote this message."""

    __tablename__ = "publication_comments"
    id = db.Column(db.Integer, primary_key=True)
    publication_id = db.Column(db.Integer, db.ForeignKey("publications.id", ondelete="CASCADE"), nullable=False, index=True)
    thread_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    body = db.Column(db.String(1000), nullable=False)
    created_at = db.Column(db.DateTime, default=_now, index=True)


# ── books in the Tertulia (Etapa 3) ──────────────────────────────────────


class BookCopy(db.Model):
    """The frozen copy of a Writer's Studio book: sheet, chapters (blocks), cover and media.

    One copy is shared by a publication or by a gift. Media tokens are regenerated when the copy is
    made, so it never depends on the author's library, and deleting the original (category, writings,
    pictures, audios) leaves the copy intact. Media bytes live in `book_copy_media`: the bucket of the
    studio is private to its owner and the server never uses a service key, so a reader's session
    could not fetch the author's folder.
    """

    __tablename__ = "book_copies"
    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    title = db.Column(db.String(300), nullable=False)
    subtitle = db.Column(db.String(300), default="")
    author_name = db.Column(db.String(200), default="")
    dedication = db.Column(db.Text, default="")
    epigraph = db.Column(db.Text, default="")
    preface = db.Column(db.Text, default="")
    edition = db.Column(db.String(24), nullable=False, default="clasica")
    chapters = db.Column(JSONText, default=list)  # [{id, title, blocks:[{type, text|token+caption|token+title}]}]
    cover_data = db.Column(db.LargeBinary)
    cover_mime = db.Column(db.String(40))
    cover_width = db.Column(db.Integer)
    cover_height = db.Column(db.Integer)
    word_count = db.Column(db.Integer, default=0)
    chapter_count = db.Column(db.Integer, default=0)
    media_bytes = db.Column(db.BigInteger, default=0)
    look = db.Column(JSONText)  # {color, text, crop}: how the spine looked when the copy was made (nullable)
    design = db.Column(JSONText)  # page, fonts and back-cover texts at the time of the copy (nullable)
    meta = db.Column(JSONText)  # description, tags, collaborators and editorial pieces (nullable)
    created_at = db.Column(db.DateTime, default=_now)


class BookEdition(db.Model):
    """An edition the author keeps: a frozen copy of their book with a number. It never changes."""

    __tablename__ = "book_editions"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    book_id = db.Column(db.Integer, db.ForeignKey("studio_categories.id", ondelete="CASCADE"), nullable=False, index=True)
    copy_id = db.Column(db.Integer, db.ForeignKey("book_copies.id", ondelete="CASCADE"), nullable=False, index=True)
    number = db.Column(db.Integer, nullable=False)
    note = db.Column(db.String(200), default="")
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("book_id", "number", name="uq_book_edition_number"),)


class BookCopyMedia(db.Model):
    __tablename__ = "book_copy_media"
    id = db.Column(db.Integer, primary_key=True)
    copy_id = db.Column(db.Integer, db.ForeignKey("book_copies.id", ondelete="CASCADE"), nullable=False, index=True)
    token = db.Column(db.String(40), nullable=False, unique=True)
    kind = db.Column(db.String(8), nullable=False)  # image | audio
    mime = db.Column(db.String(40))
    ext = db.Column(db.String(8))
    width = db.Column(db.Integer)
    height = db.Column(db.Integer)
    size_bytes = db.Column(db.BigInteger, default=0)
    data = db.Column(db.LargeBinary, nullable=False)
    __table_args__ = (db.CheckConstraint("kind in ('image', 'audio')", name="ck_book_media_kind"),)


class PublishedBook(db.Model):
    """A book published in the Tertulia: audience private|friends, download off by default."""

    __tablename__ = "published_books"
    id = db.Column(db.Integer, primary_key=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    copy_id = db.Column(db.Integer, db.ForeignKey("book_copies.id", ondelete="RESTRICT"), nullable=False, index=True)
    source_category_id = db.Column(db.Integer, db.ForeignKey("studio_categories.id", ondelete="SET NULL"), index=True)
    client_key = db.Column(db.String(64), nullable=False)
    audience = db.Column(db.String(8), nullable=False, default="friends")
    download_allowed = db.Column(db.Boolean, nullable=False, default=False)
    published_at = db.Column(db.DateTime, default=_now, index=True)
    updated_at = db.Column(db.DateTime)
    withdrawn_at = db.Column(db.DateTime)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.UniqueConstraint("author_id", "client_key", name="uq_published_book_once"),
        db.CheckConstraint("audience in ('private', 'friends')", name="ck_published_book_audience"),
    )


class PublishedBookReaction(db.Model):
    __tablename__ = "published_book_reactions"
    id = db.Column(db.Integer, primary_key=True)
    book_id = db.Column(db.Integer, db.ForeignKey("published_books.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    reaction = db.Column(db.String(16), nullable=False)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("book_id", "user_id", name="uq_published_book_reaction"),)


class PublishedBookComment(db.Model):
    __tablename__ = "published_book_comments"
    id = db.Column(db.Integer, primary_key=True)
    book_id = db.Column(db.Integer, db.ForeignKey("published_books.id", ondelete="CASCADE"), nullable=False, index=True)
    thread_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    body = db.Column(db.String(1000), nullable=False)
    created_at = db.Column(db.DateTime, default=_now, index=True)


class BookGift(db.Model):
    """A book sent privately to one or several friends (a gift with an optional dedication note)."""

    __tablename__ = "book_gifts"
    id = db.Column(db.Integer, primary_key=True)
    sender_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), index=True)
    sender_name = db.Column(db.String(120), nullable=False)
    sender_username = db.Column(db.String(30))
    copy_id = db.Column(db.Integer, db.ForeignKey("book_copies.id", ondelete="RESTRICT"), nullable=False, index=True)
    client_key = db.Column(db.String(64), nullable=False)
    note = db.Column(db.String(500), default="")
    download_allowed = db.Column(db.Boolean, nullable=False, default=False)
    sent_at = db.Column(db.DateTime, default=_now, index=True)
    sender_hidden_at = db.Column(db.DateTime)
    __table_args__ = (db.UniqueConstraint("sender_id", "client_key", name="uq_book_gift_once"),)


class BookGiftRecipient(db.Model):
    __tablename__ = "book_gift_recipients"
    id = db.Column(db.Integer, primary_key=True)
    gift_id = db.Column(db.Integer, db.ForeignKey("book_gifts.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_name = db.Column(db.String(120), nullable=False)
    delivered_at = db.Column(db.DateTime, default=_now, index=True)
    read_at = db.Column(db.DateTime)
    hidden_at = db.Column(db.DateTime)
    __table_args__ = (db.UniqueConstraint("gift_id", "recipient_id", name="uq_book_gift_recipient"),)


# ── deleting an account ───────────────────────────────────────────────────


def purge_author_books(connection, user_id):
    """When an account is deleted its published books go (reactions and replies with them) and so do
    the frozen copies nobody else keeps. A copy that was sent as a gift stays with its recipients."""
    from sqlalchemy import text

    p = {"u": user_id}
    connection.execute(text("DELETE FROM published_books WHERE author_id = :u"), p)
    connection.execute(text(
        "DELETE FROM book_copies WHERE owner_id = :u"
        " AND id NOT IN (SELECT copy_id FROM book_gifts)"
        " AND id NOT IN (SELECT copy_id FROM published_books)"), p)


def _install_account_hook():
    from sqlalchemy import event

    from models import User

    @event.listens_for(User, "before_delete")
    def _retire_books(mapper, connection, user):  # noqa: ARG001
        purge_author_books(connection, user.id)


_install_account_hook()
