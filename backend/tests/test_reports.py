import json

import pytest
from fastapi.testclient import TestClient

from pm_tutor import reports
from pm_tutor.api import create_app
from pm_tutor.store import now
from tests import stores

PUBLIC = {"title": "Billing: what first?", "context": "Two engineers, six weeks.", "items": []}
PRIVATE = {"top3": ["a", "b", "c"], "rationale": "Cheap and backed by tickets."}
ANSWER = "Export first because it has the most tickets."


@pytest.fixture(params=stores.KINDS)
def store(request):
    return stores.make(request.param)


def pooled(store, public=PUBLIC):
    return store.pool_add({"type": "prioritization", "difficulty": "medium", "skills": [], "public": public, "private": PRIVATE})


def case(store, lid="a", public=PUBLIC, type="prioritization", **more):
    return store.create_scenario({"type": type, "public": public, "private": PRIVATE, "learner_id": lid,
                                  "created_at": now(), "transcript": [], **more})


def graded(store, sid, lid="a"):
    store.update_scenario(sid, graded=True, answer=ANSWER)
    return store.create_grade(lid, {"scenario_id": sid, "feedback": "Name the trade-off.", "created_at": now(),
                                    "scores": [{"skill": "prio.tradeoffs", "score": 2, "quote": "most tickets", "reason": "No cost."}]})


def send(store, sid="", lid="a", target="case", reason="contradiction", **kw):
    return reports.report(store, lid, target, reason, scenario_id=sid, **kw)


def only(store):
    ((_, r),) = store.report_list()
    return r


def test_one_report_of_a_broken_case_pulls_it_from_the_pool(store):
    pid = pooled(store)
    sid = case(store)  # written on a pool miss, so it carries no pool_id
    out = send(store, sid)
    assert out["pulled"] is True and out["already"] is False
    assert store.pool_get(pid)["retired"] is True
    assert store.pool_take("b", "prioritization", "medium") is None
    r = only(store)
    assert r["pool_action"] == "pulled" and r["difficulty"] == "medium" and r["status"] == "open"
    assert r["snapshot"] == {"public": PUBLIC, "private": PRIVATE}
    assert r["learner"] != "a"


@pytest.mark.parametrize("reason,note", [("repeat", ""), ("other", "Odd wording.")])
def test_other_reasons_are_saved_without_pulling(store, reason, note):
    pid = pooled(store)
    assert send(store, case(store), reason=reason, note=note)["pulled"] is False
    assert store.pool_get(pid)["retired"] is False


def test_a_job_ad_case_is_saved_and_nothing_is_pulled(store):
    public = {**PUBLIC, "for_job": True}
    out = send(store, case(store, public=public))
    assert out["pulled"] is False
    assert only(store)["personal"] is True and only(store)["pool_action"] == "not_shared"


def test_reporting_twice_keeps_the_first_report_and_a_retake_counts_as_the_same_case(store):
    pooled(store)
    sid = case(store)
    send(store, sid, reason="repeat")
    again = send(store, case(store, root_scenario_id=sid))
    assert again["already"] is True and again["reason"] == "repeat"
    assert len(store.report_list()) == 1
    assert store.spend_daily("a", "report", now().strftime("%Y-%m-%d"), 5) == 2  # one was counted


def test_only_the_learners_own_work_can_be_reported(store):
    with pytest.raises(reports.ReportError) as e:
        send(store, case(store, lid="someone else"))
    assert e.value.status == 404
    with pytest.raises(reports.ReportError):
        send(store, "nope")


@pytest.mark.parametrize("target,reason,note", [("case", "weak", ""), ("nothing", "other", "x"), ("case", "other", "  "),
                                                ("case", "other", "x" * 501), ("case", "answer_key", ""),
                                                ("feedback", "too_low", "")])
def test_a_report_that_does_not_make_sense_is_refused(store, target, reason, note):
    with pytest.raises(reports.ReportError) as e:
        send(store, case(store), target=target, reason=reason, note=note)
    assert e.value.status == 422
    assert store.report_list() == []


def test_five_reports_a_day_per_learner(store):
    for _ in range(5):
        send(store, case(store), reason="repeat")
    with pytest.raises(Exception) as e:
        send(store, case(store), reason="repeat")
    assert "5 reports" in str(e.value)


def test_a_daily_cap_on_pulls_across_learners(store, monkeypatch):
    monkeypatch.setenv("PULL_DAILY_CAP", "1")
    first, second = pooled(store), pooled(store, {**PUBLIC, "title": "Another"})
    send(store, case(store))
    out = send(store, case(store, lid="b", public={**PUBLIC, "title": "Another"}), lid="b")
    assert out["pulled"] is False
    assert store.pool_get(first)["retired"] is True and store.pool_get(second)["retired"] is False


def test_feedback_reports_hold_the_answer_only_when_the_learner_allows_it(store):
    sid = case(store)
    gid = graded(store, sid)
    send(store, target="feedback", reason="too_low", grade_id=gid)
    snap = only(store)["snapshot"]
    assert snap["answer"] == ANSWER and snap["scores"][0]["quote"] == "most tickets"
    sid2 = case(store, lid="b")
    send(store, lid="b", target="feedback", reason="too_low", grade_id=graded(store, sid2, "b"), include_answer=False)
    other = next(r for _, r in store.report_list() if r["scenario_id"] == sid2)["snapshot"]
    assert "answer" not in other and "quote" not in other["scores"][0] and other["feedback"]


def test_mock_reports_leave_the_replies_out_unless_allowed(store):
    turns = [{"q": "Tell me about a launch.", "a": "We slipped two weeks."}]
    sid = case(store, type="mock_interview", public={"kind": "behavioral"}, transcript=turns)
    gid = graded(store, sid)
    send(store, target="conversation", reason="unfair", grade_id=gid, include_answer=False)
    assert only(store)["snapshot"]["transcript"] == [{"q": "Tell me about a launch."}]


def test_the_owner_keeps_a_case_and_reports_stop_pulling_it(store, capsys):
    pid = pooled(store)
    send(store, case(store))
    ((rid, _),) = store.report_list()
    reports.main([], store)
    listed = capsys.readouterr().out
    assert rid in listed and "PULLED" in listed and PUBLIC["title"] in listed
    reports.main(["keep", rid], store)
    assert store.pool_get(pid)["retired"] is False and store.report_get(rid)["status"] == "kept"
    assert send(store, case(store, lid="b"), lid="b")["pulled"] is False
    assert store.pool_get(pid)["retired"] is False
    reports.main(["remove", rid], store)
    assert store.pool_get(pid)["retired"] is True
    capsys.readouterr()
    reports.main([], store)
    assert rid not in capsys.readouterr().out
    reports.main(["show", rid], store)
    assert json.loads(capsys.readouterr().out)["status"] == "removed"


def test_the_log_line_for_the_alert_carries_no_note(store, caplog):
    send(store, case(store), reason="other", note="my private words")
    (line,) = [m for m in caplog.messages if "content_report" in m]
    assert "reason=other" in line and "private words" not in line


def test_api_reports_and_shows_what_was_reported_on_any_device(store):
    c = TestClient(create_app(store))
    sid = case(store)
    pooled(store)
    body = {"target": "case", "reason": "contradiction", "scenario_id": sid}
    assert c.post("/api/learners/a/reports", json=body).json()["pulled"] is True
    assert c.get(f"/api/learners/a/reports?scenario_id={sid}").json()["reported"]["case"]["reason"] == "contradiction"
    gid = graded(store, sid)
    assert set(c.get(f"/api/learners/a/reports?grade_id={gid}").json()["reported"]) == {"case"}
    assert c.post("/api/learners/a/reports", json={**body, "reason": "nope"}).status_code == 422
    assert c.post("/api/learners/b/reports", json=body).status_code == 404


@pytest.mark.parametrize("bad", ["a/b", "..", "__x__", "x" * 1600])
def test_an_id_that_cannot_exist_is_not_found(store, bad):
    c = TestClient(create_app(store))
    body = {"target": "case", "reason": "repeat", "scenario_id": bad}
    assert c.post("/api/learners/a/reports", json=body).status_code == 404
    assert c.post("/api/learners/a/reports", json={"target": "feedback", "reason": "vague", "grade_id": bad}).status_code == 404
    assert c.get("/api/learners/a/reports", params={"scenario_id": bad}).status_code == 404
