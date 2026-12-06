"""
Every tunable number of the taste and recommendation system lives here.

`CONFIG` is read at call time, so tests (and the evaluation script) can pass
their own `RecConfig(...)` instead. Only the two switches at the bottom come
from environment variables.
"""
import os
from dataclasses import dataclass, field


def _event_weights():
    return {
        "open": 0.15,
        "dwell": 0.40,  # reached after `dwell_full_seconds`
        "want": 0.60,
        "progress": 0.80,  # at 100 %; never below `progress_floor`
        "finish": 1.00,
        "note": 0.50,
        "poem_note": 0.80,
        "share": 0.90,
        "read_end": 0.50,
        "save": 0.90,
        "favorite": 1.30,
        "reflect": 1.00,
        "explore": 0.20,
        "rate": 0.80,  # multiplies the rating's own pull or push
    }


def _daily_caps():
    """Events of one kind that count per item and day."""
    return {"open": 3, "dwell": 3, "impression": 1, "explore": 3, "read_end": 1, "note": 3, "progress": 2,
            "share": 3, "want": 1, "finish": 1, "rate": 2, "reflect": 2, "save": 1, "favorite": 1}


@dataclass(frozen=True)
class RecConfig:
    # ── signals ─────────────────────────────────────────────────────────
    event_weights: dict = field(default_factory=_event_weights)
    daily_caps: dict = field(default_factory=_daily_caps)
    progress_floor: float = 0.20
    dwell_full_seconds: int = 60
    skip_penalty: float = 0.04  # per day a card was seen and left unopened
    skip_penalty_max: float = 0.12
    batch_max: int = 100
    retention_days: int = 365
    retention_rows: int = 5000
    poem_text_limit: int = 2000  # characters used for themes and vector, never stored

    # ── client capture (served in /api/meta) ────────────────────────────
    client_batch: int = 20
    client_flush_seconds: int = 15
    read_min_seconds: int = 8
    read_words_per_second: float = 4.0
    dwell_min_seconds: int = 5
    dwell_cap_seconds: int = 300

    # ── time ────────────────────────────────────────────────────────────
    background_half_life_days: float = 180.0
    rated_floor: float = 0.35  # rated books and onboarding never fade below this
    unrated_floor: float = 0.20
    moment_half_life_days: float = 3.0
    moment_window_days: float = 30.0
    session_minutes: int = 30
    session_boost: float = 1.5
    moment_mix_max: float = 0.35  # μ: share of the score given to the moment
    moment_mix_k: float = 1.5  # evidence at which μ reaches half of its maximum
    recent_days: float = 7.0  # window for "estos días" reasons
    recent_opens_for_reason: int = 3

    # ── scoring ─────────────────────────────────────────────────────────
    score_weights: dict = field(default_factory=lambda: {
        "genre": 0.24, "theme": 0.17, "terms": 0.20, "semantic": 0.17, "author": 0.10, "pref": 0.06,
        "quality": 0.06})
    negative_weight: float = 0.35
    semantic_scale: float = 1.6
    collab_boost: float = 0.05

    # ── variety (MMR) ───────────────────────────────────────────────────
    mmr_lambda: float = 0.75  # 1 = relevance only, 0 = diversity only
    mmr_pool: int = 24  # best candidates that compete for a shelf; wider trades precision for spread

    # ── exploration (Thompson sampling) ─────────────────────────────────
    bandit_prior: tuple = (1.0, 1.0)
    bandit_half_life_days: float = 30.0
    bandit_min_observations: int = 10  # below this the editorial order is kept
    explore_share_min: float = 0.05
    explore_share_max: float = 0.30
    comfort_min_size: int = 4

    # ── friends (collaborative) ─────────────────────────────────────────
    collab_min_friends: int = 3  # contributing friends before anything happens
    collab_min_overlap: int = 2  # of them must like the same book
    collab_min_rating: float = 4.0

    # ── poetry ──────────────────────────────────────────────────────────
    poem_theme_queries: int = 2
    poem_author_queries: int = 1
    poem_shelf_size: int = 8
    poem_max_per_author: int = 2
    poem_theme_penalty: float = 0.08  # per poem of the same theme already on the shelf

    # ── vectors ─────────────────────────────────────────────────────────
    hash_dims: int = 256
    onnx_model: str = "intfloat/multilingual-e5-small-int8"

    # ── switches ────────────────────────────────────────────────────────
    embeddings: str = "lexical"  # lexical | onnx
    collab_enabled: bool = True  # each person still has to opt in

    def client(self):
        return {"batchSize": self.client_batch, "flushSeconds": self.client_flush_seconds,
                "readMinSeconds": self.read_min_seconds, "wordsPerSecond": self.read_words_per_second,
                "dwellMinSeconds": self.dwell_min_seconds, "dwellCapSeconds": self.dwell_cap_seconds}


CONFIG = RecConfig(
    embeddings="onnx" if os.environ.get("BOOKTRACKER_EMBEDDINGS", "").strip().lower() == "onnx" else "lexical",
    collab_enabled=os.environ.get("BOOKTRACKER_COLLAB", "").strip().lower() != "off",
)
