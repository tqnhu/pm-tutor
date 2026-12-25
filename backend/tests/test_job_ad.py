"""Practice aimed at a pasted job ad."""
import json
from datetime import timedelta

from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.store import MemoryStore, now
from tests.fake_llm import NUMBERS_OK, FakeLLM, text
from tests.test_new_cases import CASES, OK
from tests.test_total_limit import use

AD = ("Senior Product Manager, Payments at Zorbly. You will own checkout conversion and the metrics behind it, run A/B "
      "tests with our data team, and align risk, finance and bank partners on trade-offs. Five years in product needed.")
READ = {"title": "Senior PM, Payments", "company": "Zorbly", "level": "Senior",
        "areas": [{"id": "met", "quote": "the metrics behind it"}, {"id": "stk", "quote": "align risk, finance and bank partners"},
                  {"id": "str", "quote": "set the company vision"}, {"id": "nope", "quote": "checkout"}],
        "topics": ["checkout", "Zorbly wallet", "bank partners"]}
JOB = {"title": "Senior PM, Payments", "areas": [{"id": "met", "quote": "the metrics behind it"}], "topics": ["checkout"]}
GOAL = {"role": "Senior PM", "level": "Senior", "interview_date": "", "focus": "interview"}


def client(script=()):
    llm, store = FakeLLM(list(script)), MemoryStore()
    return TestClient(create_app(store, lambda: llm)), llm, store


def read(c, t=AD):
    return c.post("/api/learners/a/goal/job-ad", json={"text": t})


def put(c, **kw):
    return c.put("/api/learners/a/goal", json={**GOAL, **kw})


def test_reading_keeps_only_quoted_known_areas_and_saves_nothing():
    c, llm, store = client([text(json.dumps(READ))])
    out = read(c).json()
    assert [a["id"] for a in out["job"]["areas"]] == ["met", "stk"]
    assert out["job"]["topics"] == ["checkout", "bank partners"]  # the company is never named
    assert out["level"] == "Senior"
    assert store.get_learner("a")["goal"] is None
    assert "company" not in out["job"]


def test_short_long_and_unrelated_text():
    c, llm, _ = client([text(json.dumps({"areas": []}))])
    assert read(c, "too short").status_code == 422
    assert read(c, "x" * 8001).status_code == 422
    assert not llm.calls
    r = read(c)
    assert r.status_code == 422 and "No product skills" in r.json()["detail"]


def test_reads_have_a_daily_limit_and_stop_with_the_shared_one(monkeypatch):
    monkeypatch.setenv("JOBAD_DAILY_CAP", "1")
    c, _, _ = client([text(json.dumps(READ))])
    assert read(c).status_code == 200
    assert read(c).status_code == 429
    monkeypatch.setenv("TOTAL_DAILY_CAP", "10")
    c, llm, store = client()
    use(store, 8)
    assert read(c).status_code == 429 and not llm.calls


def test_the_saved_summary_survives_goal_edits_until_removed():
    c, _, _ = client()
    assert put(c, job=JOB).json()["goal"]["job"] == JOB
    assert put(c, level="Group").json()["goal"]["job"] == JOB      # an edit that says nothing about the ad
    assert put(c, focus="general", role="").json()["goal"]["job"] == JOB
    assert "job" not in put(c, job=None).json()["goal"]


def test_saving_the_ad_on_a_goal_whose_date_has_passed():
    c, _, store = client()
    past = (now() - timedelta(days=3)).date().isoformat()
    learner = store.get_learner("a")
    learner["goal"] = {**GOAL, "interview_date": past}
    store.save_learner("a", learner)
    assert put(c, interview_date=past, job=JOB).status_code == 200
    assert put(c, interview_date=(now() - timedelta(days=4)).date().isoformat()).status_code == 422


def strategy():
    return [text(json.dumps(CASES["strategy"])), NUMBERS_OK, OK]


def test_a_personal_case_uses_the_topics_and_stays_out_of_the_pool():
    c, llm, store = client(strategy())
    put(c, job=JOB)
    case = c.post("/api/learners/a/practice/case?kind=strategy&personal=true").json()
    assert case["public"]["for_job"] is True
    assert "checkout" in llm.calls[0]["system"]
    assert not store.pool


def test_personal_needs_an_ad_and_ready_never_calls_the_model():
    c, llm, _ = client()
    assert c.post("/api/learners/a/practice/case?kind=strategy&personal=true").status_code == 409
    r = c.post("/api/learners/a/practice/case?kind=strategy&ready=true")
    assert r.status_code == 404 and "ready-made" in r.json()["detail"]
    assert c.post("/api/learners/a/pushback?personal=true").status_code == 409
    assert not llm.calls


def test_a_ready_made_case_still_opens_from_the_pool_and_has_no_job_label():
    c, llm, store = client(strategy())
    assert c.post("/api/learners/other/practice/case?kind=strategy").status_code == 200
    put(c, job=JOB)
    case = c.post("/api/learners/a/practice/case?kind=strategy&ready=true").json()
    assert "for_job" not in case["public"] and len(llm.calls) == 3


def test_mocks_are_written_around_the_ad_only_while_preparing_for_an_interview():
    mock = text(json.dumps({"setting": "A payments firm.", "opening_question": "Tell me.", "private": "notes"}))
    c, llm, _ = client([mock, OK, mock, OK])
    put(c, job=JOB)
    assert c.post("/api/learners/a/mock?kind=metrics").status_code == 200
    assert "checkout" in llm.calls[0]["system"]
    put(c, focus="general", role="")
    assert c.post("/api/learners/a/mock?kind=metrics").status_code == 200
    assert "specific job" not in llm.calls[-2]["system"]
