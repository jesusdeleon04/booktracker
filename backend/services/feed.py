"""
The Tertulia's feeds. No generative model and no opaque ranking: every item carries the reasons it is there.

* «Siguiendo»: what the people you follow and your friends published, newest first.
* «Para ti»: what readers made public (plus friends' work), ordered by a small, readable score:
  recency + you follow the author + they are a friend + shared tastes + a little for readers' reactions,
  with a penalty so one author cannot fill the page. Hidden items, muted people, blocked people, private
  profiles you are not allowed into and publications with enough reports never appear.

Cost: one bounded query (recent items, at most CANDIDATES) and a few small ones; nothing heavy for a 0.1 CPU server.
"""
from datetime import datetime, timedelta

from models import db
from services import social as S
from social_models import Follow, FeedHide, Publication, PublicationReaction, SocialProfile, UserMute

CANDIDATES = 300
WINDOW = timedelta(days=120)
KIND_LABEL = {"escrito": "escrito", "poema": "poema", "resena": "reseña", "carta": "carta", "momento": "momento de lectura"}


def muted_ids(me_id):
    return {r[0] for r in db.session.query(UserMute.muted_id).filter(UserMute.user_id == me_id).all()}


def _candidates(me_id, tab):
    following = {r[0] for r in db.session.query(Follow.followed_id).filter_by(follower_id=me_id, status="active").all()}
    friends = S.friend_ids(me_id)
    skip = S.hidden_ids(me_id) | muted_ids(me_id) | {me_id}
    private = {r[0] for r in db.session.query(SocialProfile.user_id).filter(SocialProfile.is_private.is_(True)).all()}
    q = Publication.query.filter(Publication.audience == "friends", Publication.withdrawn_at.is_(None),
                                 Publication.published_at >= datetime.utcnow() - WINDOW)
    if skip:
        q = q.filter(Publication.author_id.notin_(skip))
    hidden = {r[0] for r in db.session.query(FeedHide.publication_id).filter_by(user_id=me_id).all()}
    if hidden:
        q = q.filter(Publication.id.notin_(hidden))
    flagged = S.flagged_publication_ids()
    if flagged:
        q = q.filter(Publication.id.notin_(flagged))
    near = following | friends
    if tab == "siguiendo":
        if not near:
            return [], following, friends
        q = q.filter(db.or_(db.and_(Publication.author_id.in_(following), Publication.is_public.is_(True)),
                            Publication.author_id.in_(friends)))
    else:
        q = q.filter(db.or_(Publication.is_public.is_(True), Publication.author_id.in_(friends)))
    rows = q.order_by(Publication.published_at.desc(), Publication.id.desc()).limit(CANDIDATES).all()
    # A private profile's public work is only for friends and approved followers.
    rows = [r for r in rows if r.author_id not in private or r.author_id in near]
    return rows, following, friends


def build(me, tab, offset=0, limit=12):
    """-> (rows, reasons_by_id, more). `rows` are Publication objects in feed order."""
    rows, following, friends = _candidates(me.id, tab)
    if tab == "siguiendo":
        page = rows[offset:offset + limit + 1]
        reasons = {r.id: [("Sigues a su autor" if r.author_id in following else "Es amigo tuyo")] for r in page}
        return page[:limit], reasons, len(page) > limit
    now = datetime.utcnow()
    ids = [r.id for r in rows]
    reacts = {}
    if ids:
        for pid, n in db.session.query(PublicationReaction.publication_id, db.func.count(PublicationReaction.id)) \
                .filter(PublicationReaction.publication_id.in_(ids)).group_by(PublicationReaction.publication_id).all():
            reacts[pid] = n
    affin = {}
    for aid in {r.author_id for r in rows}:
        if aid in following or aid in friends or len(affin) >= 60:
            continue
        profile = db.session.get(SocialProfile, aid)
        affin[aid] = S.affinity(me.id, aid, profile, False)
    scored = []
    for r in rows:
        age_days = max(0.0, (now - (r.published_at or now)).total_seconds() / 86400)
        score, why = 1.0 / (1.0 + age_days / 7.0), []
        if r.author_id in following:
            score += 2.0
            why.append("Sigues a su autor")
        if r.author_id in friends:
            score += 1.5
            why.append("Es amigo tuyo")
        common = affin.get(r.author_id) or []
        if common:
            score += 0.4 * len(common)
            why.append("Os une: " + ", ".join(common[:3]))
        n = reacts.get(r.id, 0)
        if n:
            score += 0.1 * min(n, 10)
            why.append("Ha gustado a otros lectores")
        if not why:
            why.append(f"Un {KIND_LABEL.get(r.kind or 'escrito', 'escrito')} publicado hace poco por la comunidad")
        scored.append([score, r, why])
    scored.sort(key=lambda t: (-t[0], -(t[1].id)))
    seen = {}
    for item in scored:  # one author must not fill the page
        k = seen.get(item[1].author_id, 0)
        item[0] *= 0.6 ** k
        seen[item[1].author_id] = k + 1
    scored.sort(key=lambda t: (-t[0], -(t[1].id)))
    page = scored[offset:offset + limit + 1]
    return [t[1] for t in page[:limit]], {t[1].id: t[2] for t in page}, len(page) > limit


def suggested_readers(me, limit=12):
    """Readers worth meeting, with the reason: shared tastes, people you follow follow them, public poems.
    Only profiles that are discoverable; never blocked, muted or already followed people."""
    skip = S.hidden_ids(me.id) | muted_ids(me.id) | {me.id}
    followed = {r[0] for r in db.session.query(Follow.followed_id).filter_by(follower_id=me.id).all()}
    skip |= followed
    rows = (SocialProfile.query.filter(SocialProfile.discoverable.is_(True), SocialProfile.user_id.notin_(skip))
            .order_by(SocialProfile.created_at.desc()).limit(120).all())
    near = followed | S.friend_ids(me.id)
    out = []
    for p in rows:
        reasons, score = [], 0.0
        common = S.affinity(me.id, p.user_id, p, False)
        if common:
            reasons.append("Os une: " + ", ".join(common[:3]))
            score += 0.5 * len(common)
        via = db.session.query(db.func.count(Follow.id)).filter(Follow.followed_id == p.user_id, Follow.status == "active",
                                                                 Follow.follower_id.in_(near or {0})).scalar() or 0
        if via:
            reasons.append(f"Le sigue{'n' if via > 1 else ''} {via} persona{'s' if via > 1 else ''} de tu círculo")
            score += 0.8 * min(via, 3)
        if S.poet_public_count(p.user_id):
            reasons.append("Publica poesía en Lectio")
            score += 0.6
        if reasons:
            out.append((score, p, reasons))
    out.sort(key=lambda t: -t[0])
    return out[:limit]
