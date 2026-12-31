"""Deleting an account: what goes, what stays, who may ask, and what happens when a step fails."""
import time
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from pm_tutor import erase, reports, work
from pm_tutor.analytics import BigQuerySink, WithAnalytics
from pm_tutor.api import create_app
from pm_tutor.store import now
from tests import stores

PUBLIC = {"title": "Billing: what first?", "context": "Two engineers.", "items": []}
PRIVATE = {"top3": ["a", "b", "c"], "rationale": "Cheap."}


@pytest.fixture(params=stores.KINDS)
def store(request):
    return stores.make(request.param)


def fill(store, lid):
    """One of everything the app keeps about a learner. Returns the scenario id."""
    store.save_learner(lid, store.get_learner(lid))
    pid = store.pool_add({"type": "prioritization", "difficulty": "medium", "skills": [],
                          "public": {**PUBLIC, "title": f"Case for {lid}"}, "private": PRIVATE})
    store.pool_take(lid, "prioritization", "medium")
    sid = store.create_scenario({"type": "prioritization", "public": {**PUBLIC, "title": f"Case for {lid}"},
                                 "private": PRIVATE, "learner_id": lid, "created_at": now(), "transcript": [],
                                 "pool_id": pid})
    work.start(store, lid, sid)
    store.create_grade(lid, {"scenario_id": sid, "feedback": "ok", "created_at": now(), "scores": []})
    session = store.start_session(lid)
    store.add_event(lid, session, "learner", "hello")
    store.save_chat(lid, {"session_id": session, "turns": 1, "messages": "[]"})
    store.claim(lid, "sample", 60)
    reports.report(store, lid, "case", "other", scenario_id=sid, note="odd")  # also writes sessions/reports/events
    return sid


def leftovers(store, lid, sid):
    found = [n for n, v in {"scenario": store.get_scenario(sid), "grades": store.list_grades(lid),
                            "work": store.get_work(lid), "chat": store.load_chat(lid)}.items() if v]
    found += ["report" for _, r in store.report_list() if r["learner"] == erase.key(lid)]
    if hasattr(store, "db"):
        learner = store.db.collection("learners").document(lid)
        if learner.get().exists:
            found.append("learner")
        found += [c.id for c in learner.collections() for _ in c.list_documents()]
        found += ["event" for _ in learner.collection("sessions").document("reports").collection("events").stream()]
    else:
        found += ["learner"] if lid in store.learners or lid in store.pool_seen else []
        found += ["session" for k in (*store.sessions, *store.events, *store.claims) if k[0] == lid]
        found += ["daily count" for k in store.daily if k[0] == lid]
    return found


def test_everything_about_one_learner_goes_and_nothing_else(store):
    mine, theirs = fill(store, "a"), fill(store, "b")
    pooled = store.pool_count("prioritization", "medium")
    before = leftovers(store, "b", theirs)
    removed = []
    assert erase.run(store, removed.append, "a") == []
    assert leftovers(store, "a", mine) == []
    assert leftovers(store, "b", theirs) == before and before
    assert store.pool_count("prioritization", "medium") == pooled  # made-up cases stay
    assert removed == ["a"]
    assert erase.run(store, removed.append, "a") == []  # safe to repeat


# ---- the endpoint --------------------------------------------------------------------------------------

class Auth:
    """Tokens are "uid" (signed in just now) or "uid:old"."""
    def __init__(self):
        self.removed, self.broken = [], False

    def verify(self, token):
        uid, _, age = token.partition(":")
        return {"sub": uid, "auth_time": time.time() - (3600 if age else 0)}

    def delete(self, uid):
        if self.broken:
            raise RuntimeError("identity service down")
        self.removed.append(uid)


def app_for(store, auth):
    return TestClient(create_app(store=store, verifier=auth.verify, delete_auth=auth.delete))


def bearer(token="a"):
    return {"Authorization": f"Bearer {token}"}


def delete(client, token="a", lid="a", confirm="delete"):
    return client.post(f"/api/learners/{lid}/delete-account", headers=bearer(token), json={"confirm": confirm})


def test_deleting_removes_the_data_and_the_account_is_then_refused(store):
    auth = Auth()
    client = app_for(store, auth)
    sid = fill(store, "a")
    assert delete(client).json() == {"deleted": True}
    assert auth.removed == ["a"] and leftovers(store, "a", sid) == []
    # another device, still holding a token: nothing it does may bring the learner back
    for method, path, body in [("GET", "today", None), ("PUT", "goal", {"role": "PM"}), ("GET", "work", None)]:
        r = client.request(method, f"/api/learners/a/{path}", headers=bearer(), json=body)
        assert r.status_code == 410 and r.headers["X-Account-Deleted"] == "deleted"
    assert leftovers(store, "a", sid) == []


@pytest.mark.parametrize("token,lid,confirm,status", [
    ("a:old", "a", "delete", 403), ("b", "a", "delete", 403), ("a", "a", "yes", 422)])
def test_it_needs_the_learner_a_recent_sign_in_and_the_word(store, token, lid, confirm, status):
    auth = Auth()
    sid = fill(store, "a")
    assert delete(app_for(store, auth), token, lid, confirm).status_code == status
    assert store.get_scenario(sid) and not store.deletion_list() and not auth.removed


def test_without_a_token_or_without_login_nothing_happens(store):
    sid = fill(store, "a")
    assert app_for(store, Auth()).post("/api/learners/a/delete-account", json={"confirm": "delete"}).status_code == 401
    assert delete(TestClient(create_app(store=store))).status_code == 404
    assert store.get_scenario(sid)


def test_a_failed_step_keeps_the_sign_in_and_can_be_finished(store):
    auth = Auth()
    client = app_for(store, auth)
    fill(store, "a")
    auth.broken = True
    r = delete(client)
    assert r.status_code == 500 and r.headers["X-Account-Deleted"] == "deleting"
    r = client.get("/api/learners/a/today", headers=bearer())
    assert r.status_code == 410 and r.headers["X-Account-Deleted"] == "deleting"
    auth.broken = False
    assert delete(client).status_code == 200 and auth.removed == ["a"]


def test_the_sign_in_stays_while_data_is_left(store, monkeypatch):
    auth = Auth()
    monkeypatch.setattr(store, "erase_learner", lambda *a: (_ for _ in ()).throw(RuntimeError("firestore down")))
    assert delete(app_for(store, auth)).status_code == 500
    assert auth.removed == []


def test_the_sweep_finishes_late_writes_then_forgets_the_id(store):
    auth = Auth()
    delete(app_for(store, auth))
    h = erase.key("a")
    late = store.create_scenario({"type": "prioritization", "public": PUBLIC, "private": PRIVATE, "learner_id": "a"})
    assert erase.sweep(store, auth.delete)["waiting"] == 1  # too soon to call it done
    assert store.get_scenario(late) is None
    rec = store.deletion_get(h)
    store.deletion_set(h, {**rec, "requested_at": now() - timedelta(hours=2)})
    assert erase.sweep(store, auth.delete)["done"] == 1
    rec = store.deletion_get(h)
    assert rec["status"] == "done" and "lid" not in rec
    assert erase.sweep(store, auth.delete)["removed"] == 0
    store.deletion_set(h, {**rec, "done_at": now() - timedelta(days=31)})
    assert erase.sweep(store, auth.delete)["removed"] == 1 and store.deletion_get(h) is None


class BigQuery:
    def __init__(self):
        self.busy, self.queries = True, []

    def insert_rows_json(self, table, rows):
        return []

    def query(self, sql, job_config):
        if self.busy:
            raise RuntimeError("rows are in the streaming buffer")
        self.queries.append((sql, job_config.query_parameters[0].value))
        return type("Job", (), {"result": lambda self, timeout: None})()


def test_busy_analytics_rows_do_not_hold_up_the_learner_and_the_sweep_gets_them(store):
    bq, auth = BigQuery(), Auth()
    wrapped = WithAnalytics(store, BigQuerySink("p.d.events", client=bq))
    assert delete(app_for(wrapped, auth)).status_code == 200 and auth.removed == ["a"]
    assert erase.sweep(wrapped, auth.delete)["failed"] == 1
    bq.busy = False
    erase.sweep(wrapped, auth.delete)
    assert bq.queries == [("DELETE FROM `p.d.events` WHERE learner = @learner", erase.key("a"))]


class Session:
    def __init__(self, status, text=""):
        self.reply, self.calls = type("R", (), {"status_code": status, "text": text})(), []

    def post(self, url, json, timeout):
        self.calls.append((url, json))
        return self.reply


def test_the_sign_in_is_removed_from_the_firebase_project():
    s = Session(200)
    erase.auth_deleter("pm-tutor", session=s)("u1")
    assert s.calls == [("https://identitytoolkit.googleapis.com/v1/projects/pm-tutor/accounts:delete", {"localId": "u1"})]
    erase.auth_deleter("pm-tutor", session=Session(400, '{"error": {"message": "USER_NOT_FOUND"}}'))("u1")
    with pytest.raises(RuntimeError):
        erase.auth_deleter("pm-tutor", session=Session(403, "PERMISSION_DENIED"))("u1")
