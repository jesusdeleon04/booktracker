"""
Eros · «Pegar al libro»: the sheets of the album and what the two paste on them.

A pasted piece never copies the original: it points at it (a date of the Laboratorio, a letter,
a piece of the Archivo) and the sheet shows its current state. Where it sits, how it is held and
what somebody wrote on it belong to the person (`author_fields`, `locked`): no synchronisation
ever writes over them. If the original is withdrawn the piece stays in the collage, marked.
"""
from models import JSONText, db
from pareja_models import _now

PAPERS = ("kraft", "marfil", "cuaderno", "cartulina", "pergamino", "algodon")
FIX_STYLES = ("washi", "esquineras", "clip", "alfiler", "boleto", "marco", "marcapaginas", "sobre")
REF_KINDS = ("plan", "letter", "object", "keepsake", "note")  # `note`: a loose paper written straight onto the sheet
ORIGINS = ("author", "synced")
SYNC_STATES = ("clean", "dirty", "conflict")


def _in(column, values):
    return f"{column} in (" + ", ".join(f"'{v}'" for v in values) + ")"


class CouplePage(db.Model):
    __tablename__ = "couple_pages"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    position = db.Column(db.Integer, nullable=False, default=0)
    paper = db.Column(db.String(12), nullable=False, default="kraft")
    chapter_id = db.Column(db.Integer, db.ForeignKey("couple_chapters.id", ondelete="SET NULL"), index=True)
    created_at = db.Column(db.DateTime, default=_now)
    __table_args__ = (db.CheckConstraint(_in("paper", PAPERS), name="ck_couple_page_paper"),)


class CouplePageItem(db.Model):
    __tablename__ = "couple_page_items"
    id = db.Column(db.Integer, primary_key=True)
    couple_id = db.Column(db.Integer, db.ForeignKey("couples.id", ondelete="CASCADE"), nullable=False, index=True)
    page_id = db.Column(db.Integer, db.ForeignKey("couple_pages.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    ref_kind = db.Column(db.String(10), nullable=False)
    ref_id = db.Column(db.Integer)
    x = db.Column(db.Float, nullable=False, default=50)  # centre, % of the sheet
    y = db.Column(db.Float, nullable=False, default=50)
    rot = db.Column(db.Float, nullable=False, default=0)  # degrees
    z = db.Column(db.Integer, nullable=False, default=1)
    size = db.Column(db.Float, nullable=False, default=46)  # width, % of the sheet
    fix_style = db.Column(db.String(12), nullable=False, default="washi")
    caption = db.Column(db.String(200), nullable=False, default="")
    note = db.Column(db.Text, nullable=False, default="")
    locked = db.Column(db.Boolean, nullable=False, default=False)
    author_fields = db.Column(JSONText, default=list)
    origin = db.Column(db.String(8), nullable=False, default="synced")
    sync_state = db.Column(db.String(10), nullable=False, default="clean")
    created_at = db.Column(db.DateTime, default=_now)
    updated_at = db.Column(db.DateTime)
    __table_args__ = (
        db.CheckConstraint(_in("ref_kind", REF_KINDS), name="ck_couple_item_ref"),
        db.CheckConstraint(_in("fix_style", FIX_STYLES), name="ck_couple_item_fix"),
        db.CheckConstraint(_in("origin", ORIGINS), name="ck_couple_item_origin"),
        db.CheckConstraint(_in("sync_state", SYNC_STATES), name="ck_couple_item_sync"),
    )
