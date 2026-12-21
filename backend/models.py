"""
Persistence layer (SQLAlchemy + SQLite).

Every row belongs to a `User`. The app currently runs single-user with a local
account (see `services/users.py::current_user`), which is the only function to
replace when real authentication is added.
"""
import json
from datetime import datetime

from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import event
from sqlalchemy.engine import Engine

db = SQLAlchemy()


@event.listens_for(Engine, "connect")
def _sqlite_pragmas(dbapi_connection, _record):
    if "sqlite" not in type(dbapi_connection).__module__:
        return  # e.g. psycopg2: a failed PRAGMA would abort the whole transaction
    try:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()
    except Exception:  # not sqlite
        pass


class JSONText(db.TypeDecorator):
    """Stores Python lists/dicts as JSON text."""

    impl = db.Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return json.dumps(value if value is not None else None, ensure_ascii=False)

    def process_result_value(self, value, dialect):
        if value in (None, "", "null"):
            return None
        try:
            return json.loads(value)
        except (TypeError, ValueError):
            return None


def _now():
    return datetime.utcnow()


class User(db.Model):
    __tablename__ = "users"
    id = db.Column(db.Integer, primary_key=True)
    handle = db.Column(db.String(80), unique=True, nullable=False)
    supabase_uid = db.Column(db.String(40), unique=True, index=True)  # auth.users.id when signed in
    email = db.Column(db.String(255))
    created_at = db.Column(db.DateTime, default=_now)


class Book(db.Model):
    """A book in the user's personal library."""

    __tablename__ = "books"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    # Bibliographic data (imported automatically)
    title = db.Column(db.String(400), nullable=False)
    subtitle = db.Column(db.String(400))
    authors = db.Column(JSONText, default=list)
    description = db.Column(db.Text)
    publisher = db.Column(db.String(255))
    published_date = db.Column(db.String(40))
    year = db.Column(db.Integer)
    page_count = db.Column(db.Integer)
    isbn13 = db.Column(db.String(20), index=True)
    isbn10 = db.Column(db.String(20))
    language = db.Column(db.String(10))
    categories = db.Column(JSONText, default=list)  # raw subjects/categories from the APIs
    genres = db.Column(JSONText, default=list)  # app genre keys (see taxonomy)
    cover_url = db.Column(db.Text)
    cover_alt_url = db.Column(db.Text)
    source = db.Column(db.String(20))  # google | openlibrary | manual
    google_id = db.Column(db.String(40), index=True)
    ol_work_key = db.Column(db.String(40), index=True)
    dedupe_key = db.Column(db.String(300), index=True)

    # Personal data
    status = db.Column(db.String(12), nullable=False, default="want")  # want | reading | read
    rating = db.Column(db.Float)  # 0.5 .. 5
    started_at = db.Column(db.String(10))  # YYYY-MM-DD
    finished_at = db.Column(db.String(10))
    current_page = db.Column(db.Integer)
    notes = db.Column(db.Text)
    review = db.Column(db.Text)

    added_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now, onupdate=_now)


class Shelf(db.Model):
    """A custom list ("Mis favoritos", "Para releer"...)."""

    __tablename__ = "shelves"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    description = db.Column(db.String(400))
    color = db.Column(db.String(20))
    emoji = db.Column(db.String(8))
    created_at = db.Column(db.DateTime, default=_now)
    items = db.relationship("ShelfItem", backref="shelf", lazy=True, cascade="all, delete-orphan")


class ShelfItem(db.Model):
    __tablename__ = "shelf_items"
    id = db.Column(db.Integer, primary_key=True)
    shelf_id = db.Column(db.Integer, db.ForeignKey("shelves.id", ondelete="CASCADE"), nullable=False, index=True)
    book_id = db.Column(db.Integer, db.ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True)
    added_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("shelf_id", "book_id", name="uq_shelf_book"),)


class ReaderProfile(db.Model):
    """Literary profile built during onboarding and refined over time."""

    __tablename__ = "reader_profiles"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    display_name = db.Column(db.String(80))
    genres = db.Column(JSONText, default=list)  # ["filosofia", ...]
    preferences = db.Column(JSONText, default=dict)  # axes in [-1, 1] + purposes + language
    favorite_authors = db.Column(JSONText, default=list)  # [{name, key, photo}]
    reading_goal = db.Column(db.Integer, default=12)
    theme = db.Column(db.String(10), default="ink")
    onboarded_at = db.Column(db.DateTime)
    updated_at = db.Column(db.DateTime, default=_now, onupdate=_now)
    learn_from_activity = db.Column(db.Boolean, nullable=False, default=True, server_default=db.true())
    signals_since = db.Column(db.DateTime)  # set by "Borrar mis datos": older activity is never re-imported


class Interaction(db.Model):
    """Signals about catalog books: onboarding swipes, dismissals, likes."""

    __tablename__ = "interactions"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    item_id = db.Column(db.String(60), nullable=False)  # catalog id, e.g. "ol:OL45804W"
    kind = db.Column(db.String(12), nullable=False)  # like | love | dislike | dismiss
    title = db.Column(db.String(400))
    authors = db.Column(JSONText, default=list)
    terms = db.Column(JSONText, default=list)  # subjects used by the recommender
    genres = db.Column(JSONText, default=list)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("user_id", "item_id", name="uq_interaction_item"),)


class ReaderEvent(db.Model):
    """One gesture of the reader (opening, finishing, saving a poem…). Append-only
    history; `Interaction` keeps holding the current verdict on a catalog book."""

    __tablename__ = "reader_events"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    client_id = db.Column(db.String(80), nullable=False)  # makes batches idempotent
    item_type = db.Column(db.String(8), nullable=False)  # book | poem | topic
    item_key = db.Column(db.String(700), nullable=False)  # "ol:…", poem id, "theme:muerte"
    kind = db.Column(db.String(16), nullable=False)
    value = db.Column(db.Float)  # seconds, progress fraction or rating
    shelf = db.Column(db.String(80))  # recommendation shelf it happened in
    created_at = db.Column(db.DateTime, default=_now, index=True)
    __table_args__ = (db.UniqueConstraint("user_id", "client_id", name="uq_reader_event"),)


class ReaderItem(db.Model):
    """What the recommender needs to know about an item the reader touched. Kept
    per user, so nobody's data can shape anyone else's profile."""

    __tablename__ = "reader_items"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    item_key = db.Column(db.String(700), nullable=False)
    item_type = db.Column(db.String(8), nullable=False)
    title = db.Column(db.String(500))
    authors = db.Column(JSONText, default=list)
    genres = db.Column(JSONText, default=list)
    themes = db.Column(JSONText, default=list)
    terms = db.Column(JSONText, default=list)
    vector = db.Column(db.LargeBinary)
    vector_model = db.Column(db.String(8))
    updated_at = db.Column(db.DateTime, default=_now, onupdate=_now)
    __table_args__ = (db.UniqueConstraint("user_id", "item_key", name="uq_reader_item"),)


# ─── Writer's Studio ─────────────────────────────────────────────────────────


class StudioCategory(db.Model):
    """A book of the Writer's Studio (what the app used to call a category): Poesía, Relatos, a novel…

    The id is the book's identity everywhere (its sheet, its structure, publications, the atlas). The
    writings whose `category_id` is this id are its chapters; a writing with no book is "suelto"."""

    __tablename__ = "studio_categories"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = db.Column(db.String(80), nullable=False)
    color = db.Column(db.String(20))
    position = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=_now)


class StudioImage(db.Model):
    """An image uploaded to the studio's image library (used as covers)."""

    __tablename__ = "studio_images"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = db.Column(db.String(120), nullable=False)
    mime = db.Column(db.String(40), nullable=False)
    width = db.Column(db.Integer)
    height = db.Column(db.Integer)
    size_bytes = db.Column(db.Integer)
    data = db.Column(db.LargeBinary)  # image bytes (hosted); older rows live in uploads/studio
    token = db.Column(db.String(40), unique=True, index=True)  # unguessable media URL for <img>
    created_at = db.Column(db.DateTime, default=_now)


class Writing(db.Model):
    """A text written in the studio. Content is plain text (typewriter style)."""

    __tablename__ = "studio_writings"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(300), default="")
    content = db.Column(db.Text, default="")
    content_rich = db.Column(db.Text)  # JSON document of the formatted sheet (optional); `content` stays the text
    description = db.Column(db.String(600), default="")
    category_id = db.Column(db.Integer, db.ForeignKey("studio_categories.id", ondelete="SET NULL"))
    cover_image_id = db.Column(db.Integer, db.ForeignKey("studio_images.id", ondelete="SET NULL"))
    word_count = db.Column(db.Integer, default=0)
    char_count = db.Column(db.Integer, default=0)
    caret = db.Column(db.Integer, default=0)  # where the writer left off
    scroll = db.Column(db.Float, default=0.0)  # scroll position as a fraction of the page
    position = db.Column(db.Integer, default=0)  # manual ordering in the studio
    version = db.Column(db.Integer, default=1, nullable=False)  # optimistic concurrency
    client_key = db.Column(db.String(64), index=True)  # makes creation idempotent
    inspiration = db.Column(db.Text)  # JSON reference to a poem from the poetry library (optional)
    kind = db.Column(db.String(24))  # what it is: poema, cuento, ensayo, reflexión, carta, fragmento… (free text, optional)
    tags = db.Column(db.Text)  # JSON list of short strings (optional)
    status = db.Column(db.String(12), default="draft", server_default="draft", nullable=False)  # draft | revised | final
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now)  # set explicitly (caret moves don't count)
    last_written_at = db.Column(db.DateTime, default=_now)  # last change to the text itself
    deleted_at = db.Column(db.DateTime)  # in the trash since; services/trash.py hides it everywhere


# Social tables live in their own module; importing it here registers them with the
# same metadata (create_all, tests) wherever `models` is used.
import social_models  # noqa: E402,F401


class BookFile(db.Model):
    """An ebook or PDF the reader uploaded for one of their books (a personal copy).

    The bytes never live in the database: `storage_key` points into the storage
    backend (a folder on disk locally, a private Supabase bucket when hosted).
    """

    __tablename__ = "book_files"
    __table_args__ = (db.UniqueConstraint("user_id", "sha256", name="uq_book_file_hash"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    book_id = db.Column(db.Integer, db.ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True)
    sha256 = db.Column(db.String(64), nullable=False)
    format = db.Column(db.String(8), nullable=False)  # epub | pdf | mobi | fb2
    size_bytes = db.Column(db.BigInteger, nullable=False)
    original_name = db.Column(db.String(255))
    storage_key = db.Column(db.String(300), nullable=False)
    cover_token = db.Column(db.String(40), index=True)  # unguessable, like studio images
    cover_data = db.deferred(db.Column(db.LargeBinary))  # small JPEG/PNG thumbnail
    cover_mime = db.Column(db.String(30))
    position = db.Column(JSONText)  # exact locator (EPUB CFI / PDF page)
    fraction = db.Column(db.Float)  # 0..1
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now, onupdate=_now)


class StudioAudio(db.Model):
    """An audio of the writer's library (uploaded or recorded), placed inside writings by a marker line.

    The bytes never live in the database: `storage_key` points into the storage backend (a folder on
    disk locally, the private Supabase bucket `studio-audio` when hosted).
    """

    __tablename__ = "studio_audios"
    __table_args__ = (db.UniqueConstraint("user_id", "sha256", name="uq_studio_audio_hash"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = db.Column(db.String(40), unique=True, index=True, nullable=False)  # what a marker line refers to
    sha256 = db.Column(db.String(64), nullable=False)
    ext = db.Column(db.String(8), nullable=False)  # mp3 | m4a | ogg | webm
    size_bytes = db.Column(db.BigInteger, nullable=False)
    duration_s = db.Column(db.Float)
    title = db.Column(db.String(200), default="")
    storage_key = db.Column(db.String(300), nullable=False)
    created_at = db.Column(db.DateTime, default=_now)


class StudioBook(db.Model):
    """The book sheet of a Writer's Studio category: how that category reads as a book.

    One per (user, category). No row means the defaults (title = category name, every writing in the
    personal order, Clásica edition). Deleting the category deletes the sheet, never the writings.
    `chapters` is JSON: [{"writingId": n, "included": bool}] in the author's order.
    """

    __tablename__ = "studio_books"
    __table_args__ = (db.UniqueConstraint("user_id", "category_id", name="uq_studio_book_category"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category_id = db.Column(db.Integer, db.ForeignKey("studio_categories.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(200), default="")
    subtitle = db.Column(db.String(200), default="")
    author = db.Column(db.String(120), default="")
    dedication = db.Column(db.Text, default="")
    epigraph = db.Column(db.Text, default="")
    preface = db.Column(db.Text, default="")
    cover_image_id = db.Column(db.Integer, db.ForeignKey("studio_images.id", ondelete="SET NULL"))
    edition = db.Column(db.String(24), default="clasica")
    chapters = db.Column(db.Text, default="[]")  # legacy flat order; `book_items` takes over once a structure is saved
    kind = db.Column(db.String(24))  # type of the book: novela, poemario, relatos, ensayo… (free text)
    state = db.Column(db.String(16))  # idea | escribiendo | revisando | terminado
    extra = db.Column(db.Text)  # JSON, reserved (editorial design, labels…): readers ignore unknown keys
    work_id = db.Column(db.Integer)  # reserved: an optional umbrella "work" the book belongs to
    version = db.Column(db.Integer, default=1, nullable=False)
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now)


class WritingSnapshot(db.Model):
    """An earlier version of a writing's text, kept to compare and to go back to."""

    __tablename__ = "writing_snapshots"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    writing_id = db.Column(db.Integer, db.ForeignKey("studio_writings.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(300), default="")
    content = db.Column(db.Text, nullable=False, default="")
    content_rich = db.Column(db.Text)
    words = db.Column(db.Integer, default=0)
    label = db.Column(db.String(120), default="")
    auto = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=_now)


class BookItem(db.Model):
    """One node of a book's structure: a writing (chapter or scene), a section (part or named chapter)
    or an editorial piece (dedication, preface…). `book_id` is the id of the book (studio_categories).

    A tree of at most three levels (part → chapter → scene), enforced in `services/studio_book.py`,
    never here. A `writing` item whose writing belongs to another book is a guest: a reference, not a copy.
    """

    __tablename__ = "book_items"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    book_id = db.Column(db.Integer, db.ForeignKey("studio_categories.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id = db.Column(db.Integer, db.ForeignKey("book_items.id", ondelete="CASCADE"), index=True)
    kind = db.Column(db.String(12), nullable=False)  # writing | section | matter (unknown kinds are ignored by readers)
    writing_id = db.Column(db.Integer, db.ForeignKey("studio_writings.id", ondelete="CASCADE"), index=True)
    matter_kind = db.Column(db.String(24))  # dedication | epigraph | preface | acknowledgements | about | afterword | custom
    zone = db.Column(db.String(8), default="body")  # front | body | back
    title = db.Column(db.String(300), default="")
    body = db.Column(db.Text, default="")
    position = db.Column(db.Integer, default=0)
    included = db.Column(db.Boolean, default=True, nullable=False)
    extra = db.Column(db.Text)  # JSON, reserved
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now)


class BookHighlight(db.Model):
    """A passage the reader marked inside an uploaded book, with an optional note.

    Contract for later: any highlight may be sent to the Writer's Studio atlas as
    a research source or a personal note, keeping book, chapter/page and date.
    It is never sent anywhere automatically.
    """

    __tablename__ = "book_highlights"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    book_id = db.Column(db.Integer, db.ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True)
    locator = db.Column(JSONText, nullable=False)
    quote = db.Column(db.Text, nullable=False)
    note = db.Column(db.Text)
    color = db.Column(db.String(12), default="amber")
    chapter = db.Column(db.String(300))
    page = db.Column(db.Integer)
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now, onupdate=_now)


class ReaderChallenge(db.Model):
    """A reading challenge the reader accepted. The catalog lives in code
    (services/reading_challenges.py); this row only keeps the reader's side: state,
    the date automatic challenges count from, manual marks and how many times it
    was completed. Auto progress is computed on read, never stored."""

    __tablename__ = "reader_challenges"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    challenge_key = db.Column(db.String(40), nullable=False)
    state = db.Column(db.String(8), nullable=False, default="active")  # active | paused | done
    since = db.Column(db.String(10))  # YYYY-MM-DD; null = the whole history
    marks = db.Column(JSONText, default=list)  # [{at, bookId?, note?}]
    cycles = db.Column(db.Integer, nullable=False, default=0)
    started_at = db.Column(db.DateTime, default=_now)
    paused_at = db.Column(db.DateTime)
    completed_at = db.Column(db.DateTime)
    __table_args__ = (db.UniqueConstraint("user_id", "challenge_key", name="uq_reader_challenge"),)


# The Atlas narrativo lives in its own module too (see atlas_models.py); same metadata.
import atlas_models  # noqa: E402,F401

# Nuestro Libro (couples) lives in its own module too; same metadata.
import pareja_models  # noqa: E402,F401

import pareja_sheets_models  # noqa: E402,F401  Eros: the album sheets
import pareja_keepsake_models  # noqa: E402,F401  Eros: reliquias

import societies_models  # noqa: E402,F401  Secret Societies
