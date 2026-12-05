"""
A small, private collaborative signal from the Tertulia.

Only accepted, unblocked friends who switched `share_taste` on (and don't hide
their books from everyone) contribute the books they rated well. The result is
an anonymous set of work keys that can nudge candidates already fetched from the
catalog: nothing is added, named or counted for the reader, and with too few
people it switches itself off.
"""
import config as app_config
from models import Book, db
from social_models import SocialProfile

from .rec_config import CONFIG


def liked_by_friends(user_id, config=None):
    config = config or CONFIG
    if not (config.collab_enabled and app_config.AUTH_REQUIRED):
        return set()
    from .social import friend_ids, hidden_ids

    allowed = friend_ids(user_id) - hidden_ids(user_id)
    if len(allowed) < config.collab_min_friends:
        return set()
    sharing = [p.user_id for p in SocialProfile.query.filter(
        SocialProfile.user_id.in_(allowed), SocialProfile.share_taste.is_(True),
        SocialProfile.show_books != "nobody").all()]
    if len(sharing) < config.collab_min_friends:
        return set()
    rows = (db.session.query(Book.user_id, Book.dedupe_key)
            .filter(Book.user_id.in_(sharing), Book.status == "read", Book.rating >= config.collab_min_rating).all())
    if len({uid for uid, _ in rows}) < config.collab_min_friends:
        return set()
    readers = {}
    for uid, key in rows:
        if key:
            readers.setdefault(key, set()).add(uid)
    return {key for key, who in readers.items() if len(who) >= config.collab_min_overlap}
