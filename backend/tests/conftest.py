"""Run every test against a throwaway data directory (DB cache, uploads)."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ["BOOKTRACKER_DATA_DIR"] = tempfile.mkdtemp(prefix="booktracker-tests-")
# A developer's backend/.env may switch on multi-user mode; tests always start in local mode.
os.environ["BOOKTRACKER_AUTH"] = ""
# The tests never call the real Gemini API, whatever a developer's backend/.env holds (config only fills missing variables).
os.environ["GEMINI_API_KEY"] = ""
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(os.environ["BOOKTRACKER_DATA_DIR"], "tests.db")  # never a real database


import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _no_real_gemini(monkeypatch):
    """A test that forgets to fake the Gemini client fails loudly instead of reaching the network."""
    from services import atlas_gemini

    def boom(key):
        raise AssertionError("A test tried to build the real Gemini client: replace atlas_gemini._client with a fake.")

    monkeypatch.setattr(atlas_gemini, "_client", boom)


@pytest.fixture(autouse=True)
def _gemini_local_cache(monkeypatch, tmp_path):
    """Every test gets its own empty Gemini cache file and no pause between calls (the tests that check pacing set it)."""
    monkeypatch.setenv("ATLAS_GEMINI_CACHE", str(tmp_path / "gemini_cache.db"))
    monkeypatch.setenv("GEMINI_MIN_INTERVAL", "0")
