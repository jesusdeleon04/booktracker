"""The Atlas vocabulary: the one source of the names of origin, sync_state, method, stage…

Read from vocab.json next to this file. Models, the reconciler, the API and the frontend all take their
values from there, so a name can never differ between layers. No imports of models, no network.
"""
import json
import os
from types import MappingProxyType

_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vocab.json")

with open(_PATH, encoding="utf-8") as _f:
    _RAW = json.load(_f)

LABELS = MappingProxyType({k: MappingProxyType(v) for k, v in _RAW["labels"].items()})


def values(field):
    """The allowed values of one field, in order, as a tuple."""
    return tuple(_RAW[field])


def fields():
    """Every field name the vocabulary defines (labels excluded)."""
    return tuple(k for k in _RAW if k != "labels")


def label(field, value):
    """What the screen shows for a value ('' when it has no label)."""
    return LABELS.get(field, {}).get(value, "")


def check_sql(column, field):
    """A CHECK expression for a column, e.g. "origin in ('author_written', …)"."""
    quoted = ", ".join("'" + v + "'" for v in values(field))
    return f"{column} in ({quoted})"
