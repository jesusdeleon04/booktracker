"""
Tertulia: who can see whom, and what.

Every social route goes through these helpers, so the rules live in one place:

* Friendship is reciprocal: a `FriendLink` with status "accepted".
* A block hides both people from each other (search, profiles, requests,
  shares); the blocked person is never told.
* Book and poem shares are readable by the recipient only while the friendship
  lasts; the sender always keeps their record.
* Letters already delivered stay with their recipients (they are their
  correspondence), and are only ever readable by the sender and the recipient
  each copy belongs to.
"""
import re
import secrets
import unicodedata
from datetime import datetime, timedelta

from flask import abort, g
from sqlalchemy import and_, or_

import config
from models import Book, ReaderProfile, User, db
from services.users import current_user
from social_models import BookGift, BookGiftRecipient, Follow, FriendLink, Notification, Report, UserMute, Publication, PublishedBook, SocialProfile, UserBlock

VISIBILITY = ("everyone", "friends", "nobody")
USERNAME_RE = re.compile(r"^[a-z0-9](?:[a-z0-9_.]{1,22})[a-z0-9]$")
RESERVED = {"admin", "booktracker", "lectio", "soporte", "support", "tertulia", "root", "sistema", "system", "anonimo",
            "moderador", "staff", "api", "null", "undefined"}

LIMITS = {
    "friend_request": (40, timedelta(days=1)),
    "share": (120, timedelta(days=1)),
    "letter": (60, timedelta(days=1)),
    "publication": (30, timedelta(days=1)),
    "follow": (200, timedelta(days=1)),
    "report": (20, timedelta(days=1)),
    "book_publication": (10, timedelta(days=1)),
    "book_gift": (30, timedelta(days=1)),
    "comment": (100, timedelta(days=1)),
    "email_lookup_hour": (10, timedelta(hours=1)),
    "email_lookup_day": (30, timedelta(days=1)),
}


def require_social():
    """Tertulia needs real accounts: it is off in single-user local mode."""
    if not config.AUTH_REQUIRED:
        abort(403, description="La Tertulia necesita cuentas: activa el modo multiusuario (BOOKTRACKER_AUTH=supabase).")
    return current_user()


def now():
    return datetime.utcnow()


# ── usernames & profiles ──────────────────────────────────────────────────


def _slug(text):
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    text = re.sub(r"[^a-z0-9]+", "", text)
    return text[:18]


def valid_username(name):
    name = (name or "").strip().lower().lstrip("@")
    if not USERNAME_RE.match(name) or ".." in name or name in RESERVED:
        return None
    return name


def _unique_username(base):
    base = base if len(base) >= 3 else (base + "lector")[:18]
    candidate = base
    for _ in range(12):
        if valid_username(candidate) and not SocialProfile.query.filter_by(username=candidate).first():
            return candidate
        candidate = f"{base[:16]}{secrets.randbelow(9000) + 1000}"
    return f"lector{secrets.token_hex(4)}"


def ensure_profile(user):
    """The social card of `user`, created on first use. Google's name and
    picture are refreshed in their own columns and never overwrite the user's
    own choices (display name lives in reader_profiles, avatar mode, bio)."""
    profile = db.session.get(SocialProfile, user.id)
    info = getattr(g, "_bt_auth", None) or {}
    if profile is None:
        reader = ReaderProfile.query.filter_by(user_id=user.id).first()
        seed = info.get("name") or (reader.display_name if reader else "") or (user.email or "").split("@")[0]
        profile = SocialProfile(user_id=user.id, username=_unique_username(_slug(seed)),
                                google_name=(info.get("name") or "")[:120] or None,
                                google_avatar_url=info.get("picture"), favorite_books=[])
        db.session.add(profile)
        db.session.commit()
    elif info and g.get("_bt_user") is user:
        changed = False
        if info.get("name") and profile.google_name != info["name"][:120]:
            profile.google_name, changed = info["name"][:120], True
        if info.get("picture") and profile.google_avatar_url != info["picture"]:
            profile.google_avatar_url, changed = info["picture"], True
        if changed:
            db.session.commit()
    return profile


def display_name(user, profile=None, reader=None):
    reader = reader if reader is not None else ReaderProfile.query.filter_by(user_id=user.id).first()
    profile = profile if profile is not None else db.session.get(SocialProfile, user.id)
    return ((reader.display_name if reader else None) or (profile.google_name if profile else None)
            or (f"@{profile.username}" if profile else "Lector"))


def avatar_url(profile):
    if profile is None or profile.avatar_mode == "none":
        return None
    if profile.avatar_mode == "custom" and profile.avatar_token:
        return f"/api/social/avatar/{profile.avatar_token}"
    return profile.google_avatar_url


# ── relationships ─────────────────────────────────────────────────────────


def pair(a, b):
    return (a, b) if a < b else (b, a)


def link_between(a, b):
    lo, hi = pair(a, b)
    return FriendLink.query.filter_by(user_low=lo, user_high=hi).first()


def are_friends(a, b):
    link = link_between(a, b)
    return bool(link and link.status == "accepted")


def blocked_between(a, b):
    """True if either person blocked the other."""
    return UserBlock.query.filter(
        or_(and_(UserBlock.blocker_id == a, UserBlock.blocked_id == b),
            and_(UserBlock.blocker_id == b, UserBlock.blocked_id == a))
    ).first() is not None


def i_blocked(me, other):
    return UserBlock.query.filter_by(blocker_id=me, blocked_id=other).first() is not None


def hidden_ids(me):
    """People this user must not see at all (anyone who blocked them, anyone they blocked)."""
    rows = UserBlock.query.filter(or_(UserBlock.blocker_id == me, UserBlock.blocked_id == me)).all()
    return {r.blocked_id if r.blocker_id == me else r.blocker_id for r in rows}


def friend_ids(me):
    rows = FriendLink.query.filter(FriendLink.status == "accepted",
                                   or_(FriendLink.user_low == me, FriendLink.user_high == me)).all()
    return {r.user_high if r.user_low == me else r.user_low for r in rows}


# ── following (one-way, public side of the Tertulia) ──────────────────────


def follow_row(follower, followed):
    return Follow.query.filter_by(follower_id=follower, followed_id=followed).first()


def follow_state(me, other):
    """none | active | pending: how `me` follows `other`."""
    row = follow_row(me, other)
    return row.status if row else "none"


def is_private_profile(user_id):
    profile = db.session.get(SocialProfile, user_id)
    return bool(profile and profile.is_private)


def follower_count(user_id):
    return Follow.query.filter_by(followed_id=user_id, status="active").count()


def following_count(user_id):
    return Follow.query.filter_by(follower_id=user_id, status="active").count()


REPORT_THRESHOLD = 3  # distinct readers whose open reports take a public publication out of circulation


def flagged_publication_ids(ids=None):
    """Publications with enough open reports from different readers (they stay with their author and friends)."""
    q = db.session.query(Report.publication_id).filter(Report.status == "open")
    if ids is not None:
        q = q.filter(Report.publication_id.in_(list(ids)))
    rows = q.group_by(Report.publication_id).having(db.func.count(db.func.distinct(Report.reporter_id)) >= REPORT_THRESHOLD).all()
    return {r[0] for r in rows}


def can_see_public_work(me_id, author_id):
    """Public poems of `author`: anyone signed in, unless the profile is private (then friends and approved
    followers) or either person blocked the other."""
    if me_id == author_id:
        return True
    if blocked_between(me_id, author_id):
        return False
    if are_friends(me_id, author_id) or not is_private_profile(author_id):
        return True
    return follow_state(me_id, author_id) == "active"


def relationship(me, other):
    """self | friends | pending_out | pending_in | none | blocked (I blocked them)."""
    if me == other:
        return "self", None
    if i_blocked(me, other):
        return "blocked", None
    link = link_between(me, other)
    if not link or link.status == "declined":
        return "none", link
    if link.status == "accepted":
        return "friends", link
    return ("pending_out" if link.requested_by == me else "pending_in"), link


def require_friend(me, other_id):
    """Abort unless `other_id` is an existing, unblocked friend of `me`."""
    other = db.session.get(User, other_id) if isinstance(other_id, int) else None
    if other is None or blocked_between(me.id, other.id) or not are_friends(me.id, other.id):
        abort(403, description="Solo puedes compartir con amigos que te hayan aceptado.")
    return other


# ── publications (writings shared in the Tertulia) ────────────────────────


def can_read_publication(pub, me_id):
    """The one rule every publication route and listing goes through: the author
    always; anyone else only while the publication is addressed to friends, it
    has not been withdrawn, and they are an accepted, unblocked friend."""
    if pub.author_id == me_id:
        return True
    if pub.audience != "friends" or pub.withdrawn_at is not None or blocked_between(me_id, pub.author_id):
        return False
    if are_friends(me_id, pub.author_id):
        return True
    return bool(pub.is_public) and can_see_public_work(me_id, pub.author_id) and pub.id not in flagged_publication_ids([pub.id])


def readable_publications(me_id, author_id=None, as_others_see=False):
    """Publications `me` may read (optionally from one author), newest first.
    `as_others_see` limits the author's own list to what friends can read."""
    q = Publication.query
    if author_id is not None and author_id != me_id:
        if blocked_between(me_id, author_id):
            return q.filter(db.false())
        q = q.filter(Publication.author_id == author_id)
        if not are_friends(me_id, author_id):  # not a friend: only what the author made public
            if not can_see_public_work(me_id, author_id):
                return q.filter(db.false())
            q = q.filter(Publication.is_public.is_(True))
    elif author_id == me_id:
        q = q.filter(Publication.author_id == me_id)
    else:
        allowed = friend_ids(me_id) - hidden_ids(me_id)
        if not allowed:
            return q.filter(db.false())
        q = q.filter(Publication.author_id.in_(allowed))
    if author_id != me_id or as_others_see:
        q = q.filter(Publication.audience == "friends", Publication.withdrawn_at.is_(None))
    return q.order_by(Publication.published_at.desc(), Publication.id.desc())


def publication_preview(text, max_lines=6, max_chars=360):
    """First lines of a text, keeping its line breaks (never reflowed into one paragraph)."""
    text = (text or "").replace("\r\n", "\n")
    out, size = [], 0
    for line in text.split("\n"):
        if not line.strip() and not out:
            continue
        if size + len(line) > max_chars:
            out.append(line[: max(0, max_chars - size)].rstrip() + "…")
            return "\n".join(out), True
        out.append(line.rstrip())
        size += len(line)
        if len(out) >= max_lines:
            break
    preview = "\n".join(out).strip()
    return preview, preview != text.strip()


# ── cards ─────────────────────────────────────────────────────────────────


def _visible(level, is_friend, is_self):
    return is_self or level == "everyone" or (level == "friends" and is_friend)


def _fold(s):
    s = unicodedata.normalize("NFKD", (s or "").lower())
    return "".join(c for c in s if not unicodedata.combining(c)).strip()


def affinity(me_id, other_id, other_profile, is_friend):
    """A few shared literary interests, only from what `other` lets `me` see."""
    mine = ReaderProfile.query.filter_by(user_id=me_id).first()
    theirs = ReaderProfile.query.filter_by(user_id=other_id).first()
    if not mine or not theirs or not other_profile:
        return []
    out = []
    if _visible(other_profile.show_genres, is_friend, False):
        from services.taxonomy import genre_label

        common = [g for g in (theirs.genres or []) if g in set(mine.genres or [])]
        out += [genre_label(g) for g in common[:3]]
    if _visible(other_profile.show_authors, is_friend, False):
        names = {_fold(a.get("name")) for a in (mine.favorite_authors or []) if isinstance(a, dict)}
        out += [a["name"] for a in (theirs.favorite_authors or [])
                if isinstance(a, dict) and a.get("name") and _fold(a["name"]) in names][:2]
    return out[:4]


def person_card(me, user, profile=None, rel=None):
    """What `me` may see of `user` in lists and search results (never the e-mail)."""
    profile = profile or ensure_profile(user)
    rel = rel or relationship(me.id, user.id)[0]
    return {
        "id": user.id,
        "username": profile.username,
        "name": display_name(user, profile),
        "avatar": avatar_url(profile),
        "bio": profile.bio or "",
        "relationship": rel,
        "affinity": affinity(me.id, user.id, profile, rel == "friends") if rel != "self" else [],
        "kind": "user",
        "following": follow_state(me.id, user.id) if rel != "self" else "none",
        "isPrivate": bool(profile.is_private),
    }


def reader_archetype(user, reader):
    """The archetype name and description of `user` (derived from their own taste;
    it never exposes titles, ratings or notes). Shown under the genres setting."""
    from routes.common import library_dicts
    from services.serializers import profile_to_dict
    from services.taste import archetype, build_taste

    if not (reader.genres or (reader.preferences or {}).get("purposes")):  # no answers: it would only be the default archetype
        return None
    try:
        taste = build_taste(profile_to_dict(reader), library_dicts(user.id), [])
        arche = archetype(taste)
    except Exception:  # a missing archetype must never break a profile
        return None
    return {"name": arche.get("name"), "description": arche.get("description")} if arche else None


def publication_card(pub):
    """Light card for lists and profiles. Never carries the full text."""
    preview, truncated = publication_preview(pub.content)
    return {
        "id": pub.id, "title": pub.title, "intro": pub.intro or "", "preview": preview, "truncated": truncated,
        "category": {"name": pub.category_name, "color": pub.category_color} if pub.category_name else None,
        "wordCount": pub.word_count, "audience": pub.audience, "hasCover": pub.cover_data is not None,
        "kind": pub.kind or "escrito", "public": bool(pub.is_public),
        "publishedAt": pub.published_at.isoformat() + "Z" if pub.published_at else None,
        "updatedAt": pub.updated_at.isoformat() + "Z" if pub.updated_at else None,
        "withdrawn": pub.withdrawn_at is not None,
    }


def full_profile(me, user):
    """Public view of a profile, filtered by its privacy settings."""
    profile = ensure_profile(user)
    rel, link = relationship(me.id, user.id)
    is_self = rel == "self"
    is_friend = rel == "friends"
    reader = ReaderProfile.query.filter_by(user_id=user.id).first()
    card = person_card(me, user, profile, rel)
    card["friendsSince"] = link.responded_at.isoformat() + "Z" if (is_friend and link and link.responded_at) else None
    card["requestId"] = link.id if rel in ("pending_in", "pending_out") and link else None
    if _visible(profile.show_genres, is_friend, is_self) and reader:
        from services.taxonomy import genre_label

        card["genres"] = [{"key": g, "label": genre_label(g)} for g in (reader.genres or [])][:12]
    if _visible(profile.show_authors, is_friend, is_self) and reader:
        card["authors"] = [a.get("name") for a in (reader.favorite_authors or []) if isinstance(a, dict) and a.get("name")][:12]
    if _visible(profile.show_books, is_friend, is_self):
        card["favoriteBooks"] = (profile.favorite_books or [])[:8]
    if _visible(profile.show_genres, is_friend, is_self) and reader:
        card["archetype"] = reader_archetype(user, reader)
    if (is_self or is_friend) and profile.show_writings != "nobody":
        rows = readable_publications(me.id, user.id, as_others_see=True).limit(12).all()
        card["writings"] = [publication_card(r) for r in rows]
    elif is_self:
        card["writings"] = []
    card["followers"], card["followingCount"] = follower_count(user.id), following_count(user.id)
    card["muted"] = UserMute.query.filter_by(user_id=me.id, muted_id=user.id).first() is not None if not is_self else False
    card["followsMe"] = follow_state(user.id, me.id) == "active" if not is_self else False
    poems = readable_publications(me.id, user.id, as_others_see=True).filter(Publication.kind == "poema").limit(12).all()
    card["poems"] = [publication_card(r) for r in poems]  # public poems stay visible whatever "show_writings" says
    # The grid of the profile: everything this viewer may read, newest first (the owner also sees their private ones).
    posts_q = readable_publications(me.id, user.id, as_others_see=not is_self)
    if not is_self:
        flagged = flagged_publication_ids()
        if flagged:
            posts_q = posts_q.filter(Publication.id.notin_(flagged))
    card["postCount"] = posts_q.count()
    card["posts"] = [publication_card(r) for r in posts_q.limit(60).all()]
    card["isPoet"] = poet_public_count(user.id) > 0
    if _visible(profile.show_reading, is_friend, is_self):
        reading = Book.query.filter_by(user_id=user.id, status="reading").order_by(Book.updated_at.desc()).limit(4).all()
        card["reading"] = [{"title": b.title, "authors": (b.authors or [])[:2], "coverUrl": b.cover_url} for b in reading]
    return card


def poet_public_count(user_id):
    q = Publication.query.filter_by(author_id=user_id, kind="poema", is_public=True, audience="friends", withdrawn_at=None)
    flagged = flagged_publication_ids()
    if flagged:
        q = q.filter(Publication.id.notin_(flagged))
    return q.count()


def can_view_profile(me, user):
    """Profiles are visible to friends, to people with a pending request between
    them, and to everyone else only if the owner is discoverable. Blocks hide."""
    if me.id == user.id:
        return True
    if blocked_between(me.id, user.id) and not i_blocked(me.id, user.id):
        return False
    profile = ensure_profile(user)
    link = link_between(me.id, user.id)
    return profile.discoverable or (link is not None and link.status in ("accepted", "pending"))


# ── books (published books and gifts) ─────────────────────────────────────


def can_read_published_book(pb, me_id):
    """Same rule as a published writing: the author, or an accepted, unblocked friend
    while the book is addressed to friends and has not been withdrawn."""
    if pb.author_id == me_id:
        return True
    return (pb.audience == "friends" and pb.withdrawn_at is None
            and not blocked_between(me_id, pb.author_id) and are_friends(me_id, pb.author_id))


def readable_published_books(me_id, author_id=None):
    q = PublishedBook.query
    if author_id is not None and author_id != me_id:
        if blocked_between(me_id, author_id) or not are_friends(me_id, author_id):
            return q.filter(db.false())
        q = q.filter(PublishedBook.author_id == author_id)
    else:
        allowed = friend_ids(me_id) - hidden_ids(me_id)
        if not allowed:
            return q.filter(db.false())
        q = q.filter(PublishedBook.author_id.in_(allowed))
    q = q.filter(PublishedBook.audience == "friends", PublishedBook.withdrawn_at.is_(None))
    return q.order_by(PublishedBook.published_at.desc(), PublishedBook.id.desc())


def gift_envelope(gift, me_id):
    """The recipient's own (not hidden) envelope, or None."""
    return BookGiftRecipient.query.filter_by(gift_id=gift.id, recipient_id=me_id, hidden_at=None).first()


def can_read_gift(gift, me_id):
    """The sender always keeps the gift they sent (until they hide it); a recipient only while
    the friendship stands and nobody blocked anybody (the rows stay, so it comes back with it)."""
    if gift.sender_id == me_id:
        return gift.sender_hidden_at is None
    if gift.sender_id is None:
        return gift_envelope(gift, me_id) is not None
    return (gift_envelope(gift, me_id) is not None
            and not blocked_between(me_id, gift.sender_id) and are_friends(me_id, gift.sender_id))


# ── notifications & limits ────────────────────────────────────────────────


def notify(user_id, kind, actor_id=None, ref_id=None):
    db.session.add(Notification(user_id=user_id, kind=kind, actor_id=actor_id, ref_id=ref_id))


def rate_limit(query, column, key, adding=1):
    """Abort with 429 when the rows this user created within the window (plus the
    ones about to be added) exceed the limit."""
    limit, window = LIMITS[key]
    count = query.filter(column >= now() - window).count()
    if count + adding > limit:
        abort(429, description="Has hecho muchas operaciones seguidas. Vuelve a intentarlo más tarde.")
