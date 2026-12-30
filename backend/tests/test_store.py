from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from pm_tutor.store import now
from tests import stores


@pytest.fixture(params=stores.KINDS)
def store(request):
    return stores.make(request.param)


def test_learner_roundtrip_keeps_datetimes(store):
    l = store.get_learner("a")
    l["skills"]["prio.tradeoffs"].update(mastery=0.6, evidence_count=2, last_practiced=now(), next_review=now() + timedelta(days=3))
    store.save_learner("a", l)
    back = store.get_learner("a")["skills"]["prio.tradeoffs"]
    assert back["mastery"] == 0.6 and back["evidence_count"] == 2
    assert back["next_review"] > now() and back["next_review"].tzinfo is not None
    assert store.get_learner("b")["skills"]["prio.tradeoffs"]["mastery"] == 0.3  # learners are separate


def test_scenario_create_get_update(store):
    sid = store.create_scenario({"type": "prioritization", "verified": False, "transcript": []})
    assert store.get_scenario("nope") is None
    store.update_scenario(sid, verified=True, graded=True)
    sc = store.get_scenario(sid)
    assert sc["verified"] is True and sc["graded"] is True and sc["type"] == "prioritization"


def test_grade_create_get_update(store):
    gid = store.create_grade("a", {"scores": [], "applied": False})
    store.update_grade("a", gid, applied=True)
    assert store.get_grade("a", gid)["applied"] is True
    assert store.get_grade("b", gid) is None


def test_sessions_and_events_do_not_raise(store):
    sid = store.start_session("a")
    store.add_event("a", sid, "learner", "hi")
    store.end_session("a", sid, 1)


def test_chat_roundtrip_and_delete(store):
    assert store.load_chat("a") is None
    store.save_chat("a", {"session_id": "s1", "turns": 2, "messages": "[]"})
    assert store.load_chat("a") == {"session_id": "s1", "turns": 2, "messages": "[]"}
    assert store.load_chat("b") is None  # another learner has no chat
    store.delete_chat("a")
    assert store.load_chat("a") is None
    store.delete_chat("a")  # deleting twice is fine


def test_list_grades_returns_only_that_learners(store):
    g1 = store.create_grade("a", {"scenario_id": "x", "scores": [], "feedback": "f", "applied": False, "created_at": now()})
    store.create_grade("b", {"scenario_id": "y", "scores": [], "feedback": "g", "applied": False, "created_at": now()})
    got = dict(store.list_grades("a"))
    assert list(got) == [g1] and got[g1]["feedback"] == "f"


# ---- case pool ------------------------------------------------------------------------

def pool_case(n, type="prioritization", difficulty="easy"):
    return {"type": type, "difficulty": difficulty, "skills": ["prio.tradeoffs"], "public": {"title": f"Case {n}"},
            "private": {"answer_key": {"top3": ["a", "b", "c"]}}, "verifier_notes": "fine", "version": 1}


def test_pool_add_dedupes_and_counts_per_bucket(store):
    assert store.pool_add(pool_case(1))
    assert store.pool_add(pool_case(1)) is None  # same public text
    store.pool_add(pool_case(2))
    store.pool_add(pool_case(3, difficulty="hard"))
    assert store.pool_count("prioritization", "easy") == 2
    assert store.pool_count("prioritization", "hard") == 1
    assert store.pool_count("prioritization", "medium") == 0


def test_pool_take_serves_least_served_and_never_repeats_for_a_learner(store):
    for n in (1, 2, 3):
        store.pool_add(pool_case(n))
    first = [store.pool_take("a", "prioritization", "easy")["public"]["title"] for _ in range(3)]
    assert sorted(first) == ["Case 1", "Case 2", "Case 3"]
    assert store.pool_take("a", "prioritization", "easy") is None  # learner a has had them all
    # another learner still gets cases, least-served first (all equal here, so any of them)
    got = store.pool_take("b", "prioritization", "easy")
    assert got["public"]["title"] in first and got["private"]["answer_key"]["top3"] == ["a", "b", "c"] and got["id"]
    assert store.pool_take("b", "prioritization", "hard") is None  # other bucket is empty


def test_pool_spreads_serves_across_cases(store):
    for n in (1, 2):
        store.pool_add(pool_case(n))
    titles = [store.pool_take(lid, "prioritization", "easy")["public"]["title"] for lid in ("a", "b")]
    assert sorted(titles) == ["Case 1", "Case 2"]  # the second learner is not handed the case just served


def test_pool_creator_does_not_get_their_own_case_back(store):
    store.pool_add(pool_case(1), seen_by="a")
    assert store.pool_take("a", "prioritization", "easy") is None
    assert store.pool_take("b", "prioritization", "easy")["public"]["title"] == "Case 1"


def test_pool_retired_cases_are_not_served(store):
    pid = store.pool_add(pool_case(1))
    store.pool_retire(pid)
    assert store.pool_count("prioritization", "easy") == 0
    assert store.pool_take("a", "prioritization", "easy") is None


def test_grades_list_newest_first_with_a_limit_and_can_be_deleted(store):
    ids = [store.create_grade("a", {"scores": [], "created_at": now() + timedelta(seconds=i)}) for i in range(5)]
    store.create_grade("b", {"scores": [], "created_at": now()})
    assert [g for g, _ in store.list_grades("a")] == ids[::-1]
    assert [g for g, _ in store.list_grades("a", 2)] == ids[:2:-1]
    store.delete_grade("a", ids[4])
    store.delete_grade("a", "missing")  # deleting twice is fine
    assert ids[4] not in [g for g, _ in store.list_grades("a")] and store.get_grade("a", ids[4]) is None
    sid = store.create_scenario({"type": "strategy"})
    store.delete_scenario(sid)
    assert store.get_scenario(sid) is None


def test_reports_are_created_once_listed_and_updated(store):
    assert store.report_get("r1") is None
    assert store.report_create("r1", {"created_at": now(), "status": "open"}) is True
    assert store.report_create("r1", {"created_at": now(), "status": "other"}) is False
    store.report_create("r2", {"created_at": now() + timedelta(seconds=1), "status": "open"})
    store.report_update("r1", status="kept")
    assert store.report_get("r1")["status"] == "kept"
    assert [i for i, _ in store.report_list()] == ["r2", "r1"]


def test_a_pulled_case_keeps_its_title_and_can_be_restored(store):
    pid = store.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": "Dark mode"}, "private": {}})
    store.pool_retire(pid)
    assert store.pool_get(pid)["retired"] is True
    assert store.pool_titles("prd") == [] and store.pool_titles("prd", include_retired=True) == ["Dark mode"]
    store.pool_restore(pid)
    assert store.pool_get(pid)["retired"] is False and store.pool_get(pid)["reviewed"] is True
    assert store.pool_get("nope") is None


def test_a_daily_count_holds_when_requests_arrive_together(store):
    with ThreadPoolExecutor(12) as pool:
        got = list(pool.map(lambda _: store.spend_daily("a", "report", "2026-12-28", 5), range(12)))
    assert sorted(n for n in got if n is not None) == [1, 2, 3, 4, 5]
    assert got.count(None) == 7
    assert store.spend_daily("a", "report", "2026-12-29", 5) == 1  # a new day starts again
    assert store.spend_daily("b", "report", "2026-12-28", 5) == 1


def test_pulls_at_the_same_moment_use_the_whole_cap_and_no_more(store):
    ids = [store.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": f"T{i}"}, "private": {}})
           for i in range(12)]
    with ThreadPoolExecutor(12) as pool:
        got = list(pool.map(lambda i: store.pool_pull(i, "2026-12-28", 8), ids))
    assert got.count("pulled") == 8 and got.count("daily_cap") == 4
    assert sum(store.pool_get(i)["retired"] for i in ids) == 8


def test_many_reports_of_one_case_use_one_pull(store):
    pid = store.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": "T"}, "private": {}})
    other = store.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": "U"}, "private": {}})
    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(lambda _: store.pool_pull(pid, "2026-12-28", 2), range(8)))
    assert got.count("pulled") == 1 and got.count("already_pulled") == 7
    assert store.pool_pull(other, "2026-12-28", 2) == "pulled"
    assert store.pool_pull("nope", "2026-12-28", 2) == "not_shared"
