"""Photos and audios of the Atlas quick notes live in the Studio library; deleting one there must warn first."""
from atlas_models import AtlasEntity
from models import db


def atlas_notes_using(user_id, token):
    return AtlasEntity.query.filter(AtlasEntity.user_id == user_id, db.cast(AtlasEntity.attrs, db.Text).contains(token)).count()
