from routes.profile import _clean_prefs


def test_writer_profile_keeps_only_known_values():
    prefs = _clean_prefs({"writer": {"writes": "yes", "forms": ["poesia", "poesia", "x", 3, ["a"]], "interests": ["atlas", "nada", "retos"]}}, {})
    assert prefs["writer"] == {"writes": "yes", "forms": ["poesia"], "interests": ["atlas", "retos"]}


def test_writer_profile_tolerates_garbage_and_leaves_other_prefs():
    assert _clean_prefs({"writer": "no soy un objeto"}, {"language": "en"}) == {"language": "en", "writer": {"writes": None, "forms": [], "interests": []}}
    assert "writer" not in _clean_prefs({"language": "es"}, {})
