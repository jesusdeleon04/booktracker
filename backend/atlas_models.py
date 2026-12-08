"""
Atlas narrativo: personajes, lugares, relaciones, cronología y hallazgos de cada libro del Estudio.

The Atlas keeps everything in its own `atlas_*` tables and never writes inside `studio_writings`,
`book_items` or `studio_books` (docs/atlas-contrato.md). Every table hangs from a user and a book
(`studio_categories`), both ON DELETE CASCADE: deleting a book or an account deletes its whole Atlas.

Anchors to a writing follow two policies:
- automatic mentions (`atlas_mentions`) and the analysis state (`atlas_writing_state`) go away with
  the writing (CASCADE), like every other anchor;
- the evidence behind confirmed or author-written data (`atlas_evidence`) is the one exception: its
  `writing_id` / `item_id` become NULL (SET NULL), it keeps its own copy of the quoted text, and the
  reconciler marks it `orphan` / `out_of_book` so the Atlas can ask what to do.

The allowed values of origin, sync_state, method, stage… come from services/atlas/vocab.json, the
one source shared by these models, the reconciler, the API and the frontend. In SQLite `create_all`
builds these tables; in Postgres they come from supabase/migrations/20261218120000_atlas.sql.
"""
from sqlalchemy import text

from models import JSONText, _now, db
from services.atlas import vocab


def _check(column, field, name, nullable=False):
    expr = vocab.check_sql(column, field)
    if nullable:
        expr = f"{column} is null or {expr}"
    return db.CheckConstraint(expr, name=name)


def _owner():
    """user_id + book_id, both required, indexed and cascading."""
    return (
        db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        db.Column(db.Integer, db.ForeignKey("studio_categories.id", ondelete="CASCADE"), nullable=False, index=True),
    )


def _run_ref():
    return db.Column(db.Integer, db.ForeignKey("atlas_runs.id", ondelete="SET NULL"), index=True)


class AtlasRun(db.Model):
    """One analysis of a book. At most one queued or running per book (partial unique index)."""

    __tablename__ = "atlas_runs"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    status = db.Column(db.String(12), nullable=False, default="queued")
    trigger = db.Column(db.String(12), nullable=False, default="manual")
    scope = db.Column(JSONText, default=dict)
    progress = db.Column(db.Float, nullable=False, default=0)
    stage = db.Column(db.String(40))
    ml = db.Column(db.Boolean, nullable=False, default=False)
    algo_version = db.Column(db.String(20))
    input_hash = db.Column(db.String(64))
    lease_until = db.Column(db.DateTime)
    error = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=_now)
    started_at = db.Column(db.DateTime)
    finished_at = db.Column(db.DateTime)
    __table_args__ = (
        _check("status", "run_status", "ck_atlas_runs_status"),
        _check("trigger", "run_trigger", "ck_atlas_runs_trigger"),
        db.Index("uq_atlas_runs_active", "book_id", unique=True,
                 sqlite_where=text("status in ('queued', 'running')"),
                 postgresql_where=text("status in ('queued', 'running')")),
    )


class AtlasEntity(db.Model):
    """A card of the Atlas: a character, a place, a theme…"""

    __tablename__ = "atlas_entities"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    kind = db.Column(db.String(16), nullable=False)
    name = db.Column(db.String(200), nullable=False)
    notes = db.Column(db.Text)
    stage = db.Column(db.String(12), nullable=False, default="activa")
    attrs = db.Column(JSONText, default=dict)
    origin = db.Column(db.String(24), nullable=False)
    method = db.Column(db.String(12))
    locked = db.Column(db.Boolean, nullable=False, default=False)
    author_fields = db.Column(JSONText, default=list)
    sync_state = db.Column(db.String(12), nullable=False, default="ok")
    version = db.Column(db.Integer, nullable=False, default=1)
    run_id = _run_ref()
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        _check("kind", "entity_kind", "ck_atlas_entities_kind"),
        _check("stage", "stage", "ck_atlas_entities_stage"),
        _check("origin", "origin", "ck_atlas_entities_origin"),
        _check("method", "method", "ck_atlas_entities_method", nullable=True),
        _check("sync_state", "sync_state", "ck_atlas_entities_sync_state"),
    )


class AtlasAlias(db.Model):
    """Another name of a card. `kind` copies the card's so a folded form is unique per book and kind."""

    __tablename__ = "atlas_aliases"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    entity_id = db.Column(db.Integer, db.ForeignKey("atlas_entities.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = db.Column(db.String(16), nullable=False)
    form = db.Column(db.String(200), nullable=False)
    folded = db.Column(db.String(200), nullable=False)
    origin = db.Column(db.String(24), nullable=False)
    locked = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.UniqueConstraint("book_id", "kind", "folded", name="uq_atlas_aliases_folded"),
        _check("kind", "entity_kind", "ck_atlas_aliases_kind"),
        _check("origin", "origin", "ck_atlas_aliases_origin"),
    )


class AtlasRelation(db.Model):
    """A tie between two cards (kinship, conflict, cause…)."""

    __tablename__ = "atlas_relations"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    source_id = db.Column(db.Integer, db.ForeignKey("atlas_entities.id", ondelete="CASCADE"), nullable=False, index=True)
    target_id = db.Column(db.Integer, db.ForeignKey("atlas_entities.id", ondelete="CASCADE"), nullable=False, index=True)
    type = db.Column(db.String(16), nullable=False)
    directed = db.Column(db.Boolean, nullable=False, default=False)
    sign = db.Column(db.Integer, nullable=False, default=0)
    label = db.Column(db.String(200))
    weight = db.Column(db.Float, nullable=False, default=1)
    since = db.Column(db.String(10))  # partial dates: 1931, 1931-04, 1931-04-14
    until = db.Column(db.String(10))
    origin = db.Column(db.String(24), nullable=False)
    method = db.Column(db.String(12))
    locked = db.Column(db.Boolean, nullable=False, default=False)
    author_fields = db.Column(JSONText, default=list)
    sync_state = db.Column(db.String(12), nullable=False, default="ok")
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        _check("type", "relation_type", "ck_atlas_relations_type"),
        db.CheckConstraint("sign in (-1, 0, 1)", name="ck_atlas_relations_sign"),
        _check("origin", "origin", "ck_atlas_relations_origin"),
        _check("method", "method", "ck_atlas_relations_method", nullable=True),
        _check("sync_state", "sync_state", "ck_atlas_relations_sync_state"),
    )


class AtlasOrder(db.Model):
    """A temporal constraint between two events (a before b, during, overlaps…)."""

    __tablename__ = "atlas_order"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    a_id = db.Column(db.Integer, db.ForeignKey("atlas_entities.id", ondelete="CASCADE"), nullable=False, index=True)
    b_id = db.Column(db.Integer, db.ForeignKey("atlas_entities.id", ondelete="CASCADE"), nullable=False, index=True)
    rel = db.Column(db.String(14), nullable=False)
    min_gap = db.Column(db.Integer)
    max_gap = db.Column(db.Integer)
    cycle_group = db.Column(db.String(40))
    origin = db.Column(db.String(24), nullable=False)
    method = db.Column(db.String(12))
    locked = db.Column(db.Boolean, nullable=False, default=False)
    author_fields = db.Column(JSONText, default=list)
    sync_state = db.Column(db.String(12), nullable=False, default="ok")
    note = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.CheckConstraint("a_id <> b_id", name="ck_atlas_order_distinct"),
        _check("rel", "order_rel", "ck_atlas_order_rel"),
        _check("origin", "origin", "ck_atlas_order_origin"),
        _check("method", "method", "ck_atlas_order_method", nullable=True),
        _check("sync_state", "sync_state", "ck_atlas_order_sync_state"),
    )


class AtlasMention(db.Model):
    """An automatic mention of a card inside a writing. Goes away with the writing (CASCADE)."""

    __tablename__ = "atlas_mentions"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    entity_id = db.Column(db.Integer, db.ForeignKey("atlas_entities.id", ondelete="CASCADE"), nullable=False, index=True)
    alias_id = db.Column(db.Integer, db.ForeignKey("atlas_aliases.id", ondelete="SET NULL"), index=True)
    writing_id = db.Column(db.Integer, db.ForeignKey("studio_writings.id", ondelete="CASCADE"), nullable=False, index=True)
    item_id = db.Column(db.Integer, db.ForeignKey("book_items.id", ondelete="SET NULL"), index=True)
    writing_version = db.Column(db.Integer, nullable=False)
    start_pos = db.Column(db.Integer, nullable=False)
    end_pos = db.Column(db.Integer, nullable=False)
    quote = db.Column(db.String(160))
    method = db.Column(db.String(12))
    run_id = _run_ref()
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        _check("method", "method", "ck_atlas_mentions_method", nullable=True),
    )


class AtlasEvidence(db.Model):
    """The quote behind a confirmed or author-written datum. Survives its writing (SET NULL), with its own
    copy of the text, and is then marked orphan/out_of_book for the author to decide."""

    __tablename__ = "atlas_evidence"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    entity_id = db.Column(db.Integer, db.ForeignKey("atlas_entities.id", ondelete="CASCADE"), index=True)
    relation_id = db.Column(db.Integer, db.ForeignKey("atlas_relations.id", ondelete="CASCADE"), index=True)
    order_id = db.Column(db.Integer, db.ForeignKey("atlas_order.id", ondelete="CASCADE"), index=True)
    writing_id = db.Column(db.Integer, db.ForeignKey("studio_writings.id", ondelete="SET NULL"), index=True)
    item_id = db.Column(db.Integer, db.ForeignKey("book_items.id", ondelete="SET NULL"), index=True)
    writing_version = db.Column(db.Integer)
    start_pos = db.Column(db.Integer)
    end_pos = db.Column(db.Integer)
    quote = db.Column(db.String(300), nullable=False, default="")
    origin = db.Column(db.String(24), nullable=False)
    sync_state = db.Column(db.String(12), nullable=False, default="ok")
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.CheckConstraint(
            "(case when entity_id is null then 0 else 1 end) + (case when relation_id is null then 0 else 1 end)"
            " + (case when order_id is null then 0 else 1 end) = 1",
            name="ck_atlas_evidence_one_target"),
        _check("origin", "origin", "ck_atlas_evidence_origin"),
        _check("sync_state", "sync_state", "ck_atlas_evidence_sync_state"),
    )


class AtlasFinding(db.Model):
    """Something the engine noticed (an inconsistency, a suggestion) waiting in the tray."""

    __tablename__ = "atlas_findings"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    code = db.Column(db.String(40), nullable=False)
    severity = db.Column(db.String(12), nullable=False)
    method = db.Column(db.String(12))
    area = db.Column(db.String(24))
    message = db.Column(db.Text, nullable=False, default="")
    entity_ids = db.Column(JSONText, default=list)
    evidence = db.Column(JSONText, default=list)
    fingerprint = db.Column(db.String(64), nullable=False, index=True)
    status = db.Column(db.String(12), nullable=False, default="nuevo")
    run_id = _run_ref()
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (
        db.UniqueConstraint("book_id", "fingerprint", name="uq_atlas_findings_fingerprint"),
        _check("severity", "severity", "ck_atlas_findings_severity"),
        _check("method", "method", "ck_atlas_findings_method", nullable=True),
        _check("status", "finding_status", "ck_atlas_findings_status"),
    )


class AtlasDismissal(db.Model):
    """A finding the author dismissed: it does not come back while the text it was about stays the same."""

    __tablename__ = "atlas_dismissals"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    fingerprint = db.Column(db.String(64), nullable=False)
    kind = db.Column(db.String(40))
    text_hash = db.Column(db.String(64))
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.UniqueConstraint("book_id", "fingerprint", name="uq_atlas_dismissals_fingerprint"),)


class AtlasWritingState(db.Model):
    """Which version of each writing the Atlas last read for a book."""

    __tablename__ = "atlas_writing_state"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    writing_id = db.Column(db.Integer, db.ForeignKey("studio_writings.id", ondelete="CASCADE"), nullable=False, index=True)
    analyzed_version = db.Column(db.Integer)
    content_hash = db.Column(db.String(64))
    analyzed_at = db.Column(db.DateTime)
    in_book = db.Column(db.Boolean, nullable=False, default=True)
    __table_args__ = (db.UniqueConstraint("book_id", "writing_id", name="uq_atlas_writing_state"),)


class AtlasChange(db.Model):
    """The log of every change to the Atlas, by the author or by the engine."""

    __tablename__ = "atlas_changes"
    id = db.Column(db.Integer, primary_key=True)
    user_id, book_id = _owner()
    target = db.Column(db.String(24), nullable=False)
    target_id = db.Column(db.Integer)
    actor = db.Column(db.String(8), nullable=False)
    action = db.Column(db.String(24), nullable=False)
    before = db.Column(JSONText)
    after = db.Column(JSONText)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (_check("actor", "actor", "ck_atlas_changes_actor"),)


ATLAS_TABLES = (
    "atlas_runs", "atlas_entities", "atlas_aliases", "atlas_relations", "atlas_order", "atlas_mentions",
    "atlas_evidence", "atlas_findings", "atlas_dismissals", "atlas_writing_state", "atlas_changes",
)
