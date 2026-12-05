"""
Exploration: which shelves and which far-away genres to show.

Beta-Bernoulli Thompson sampling (Russo et al., "A Tutorial on Thompson
Sampling"). A card that was seen and then opened or kept is a success; seen and
left alone is a failure. Taste moves, so old observations are discounted: each
one counts `0.5 ** (age / half_life)` on top of a fixed prior, which brings an
arm back towards "unknown" when it stops being observed.

No state is stored: everything is derived from the reader's events, and the
random generator is seeded by (reader, day, "otra tanda" number), so shelves
don't jump around during a session.
"""
import hashlib
import random

from .rec_config import CONFIG

_SUCCESS = {"open", "dwell", "want", "save", "favorite", "read_end", "finish"}


def rng_for(user_key, day, seed, purpose):
    digest = hashlib.sha256(f"{user_key}|{day}|{seed}|{purpose}".encode("utf-8")).digest()
    return random.Random(int.from_bytes(digest[:8], "big"))


def shelf_kind(key):
    return (key or "").split(":", 1)[0]


def arms(events, now, config=None):
    """{("shelf"|"genre"|"theme", name): [successes, failures, observations]}"""
    config = config or CONFIG
    engaged = {e["itemKey"] for e in events if e["kind"] in _SUCCESS}
    seen = {}
    for e in events:
        if e.get("shelf") and (e["kind"] == "impression" or e["kind"] in _SUCCESS):
            seen[(e["itemKey"], shelf_kind(e["shelf"]))] = e
    out = {}
    for (key, kind), e in seen.items():
        age = max(0.0, (now - e["at"]).total_seconds() / 86400) if e.get("at") else 0.0
        weight = 0.5 ** (age / config.bandit_half_life_days)
        facets = [("shelf", kind)]
        facets += [("genre", g) for g in (e.get("genres") or [])[:2]]
        facets += [("theme", t) for t in (e.get("themes") or [])[:2]]
        for arm in facets:
            stats = out.setdefault(arm, [0.0, 0.0, 0])
            stats[0 if key in engaged else 1] += weight
            stats[2] += 1
    return out


def observations(stats):
    return sum(v[2] for arm, v in stats.items() if arm[0] == "shelf")


def sample(stats, arm, rng, config=None):
    config = config or CONFIG
    alpha, beta = config.bandit_prior
    successes, failures, _ = stats.get(arm, (0.0, 0.0, 0))
    return rng.betavariate(alpha + successes, beta + failures)


def order(candidates, arm_of, stats, rng, config=None):
    """Candidates by sampled appeal; the given order while there is too little evidence."""
    config = config or CONFIG
    if observations(stats) < config.bandit_min_observations:
        return list(candidates)
    drawn = [(sample(stats, arm_of(c), rng, config), -i, c) for i, c in enumerate(candidates)]
    return [c for _, _, c in sorted(drawn, key=lambda x: (x[0], x[1]), reverse=True)]


def explore_share(stats, rng, config=None):
    """Share of "far from usual" books, or None while there is too little evidence."""
    config = config or CONFIG
    if observations(stats) < config.bandit_min_observations:
        return None
    drawn = sample(stats, ("shelf", "comfort"), rng, config)
    lo, hi = config.explore_share_min, config.explore_share_max
    return lo + (hi - lo) * drawn
