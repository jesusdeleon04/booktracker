"""Who may touch what in the Writer's Studio. One place, always on the server.

Everything in the Studio belongs to one person. Somebody else's book or writing, or one that does not
exist, is the same answer: not found (404), so a request never confirms that an id exists. Friends never
reach the Studio: what they read are frozen copies, decided in `services/social.py`.
"""
from models import StudioCategory, Writing


def book_for(user, book_id):
    """The book (a category, same id) if it is this person's, else None."""
    try:
        book_id = int(book_id)
    except (TypeError, ValueError):
        return None
    return StudioCategory.query.filter_by(id=book_id, user_id=user.id).first()


def writing_for(user, writing_id):
    """The writing if it is this person's, else None."""
    try:
        writing_id = int(writing_id)
    except (TypeError, ValueError):
        return None
    return Writing.query.filter_by(id=writing_id, user_id=user.id).first()


def own_writing_ids(user):
    """Ids of every writing of this person (to check a structure that names writings)."""
    from models import db

    return {w for (w,) in db.session.query(Writing.id).filter_by(user_id=user.id).all()}
