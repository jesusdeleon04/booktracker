"""The trash of the Studio: a deleted writing is kept 30 days, hidden from everything, and can come back.

Every ORM read of `Writing` leaves the trashed ones out without each query having to remember it. A query that
must see them says so with `.execution_options(include_trashed=True)`.
"""
from datetime import datetime, timedelta

from sqlalchemy import event
from sqlalchemy.orm import Session, with_loader_criteria

from models import BookItem, Writing, WritingSnapshot, db

DAYS = 30


@event.listens_for(Session, "do_orm_execute")
def _hide_trashed(state):
    if state.is_select and not state.execution_options.get("include_trashed", False):
        state.statement = state.statement.options(
            with_loader_criteria(Writing, lambda cls: cls.deleted_at.is_(None), include_aliases=True))


def everything():
    return Writing.query.execution_options(include_trashed=True)


def trashed(user_id):
    return everything().filter(Writing.user_id == user_id, Writing.deleted_at.isnot(None))


def erase(writing):
    """For good: its places in books and its saved versions go with it."""
    BookItem.query.filter_by(user_id=writing.user_id, writing_id=writing.id).delete(synchronize_session=False)
    WritingSnapshot.query.filter_by(writing_id=writing.id).delete(synchronize_session=False)
    db.session.delete(writing)


def purge(user_id, now=None):
    """Erase what has been in the trash longer than DAYS. Returns how many."""
    limit = (now or datetime.utcnow()) - timedelta(days=DAYS)
    old = trashed(user_id).filter(Writing.deleted_at < limit).all()
    for w in old:
        erase(w)
    if old:
        db.session.commit()
    return len(old)
