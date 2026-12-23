"""Pool top-ups through Cloud Tasks: when one is queued, who may run it, and that it is safe to retry."""
import json

import pytest
from fastapi.testclient import TestClient

from pm_tutor import tasks
from pm_tutor.api import create_app
from pm_tutor.store import MemoryStore
from tests.fake_llm import FakeLLM
from tests.stores import KINDS, make
from tests.test_api import case_script

CASE_URL = "/api/learners/a/practice/case"
AUTH = {"Authorization": "Bearer good"}


class FakeQueue:
    def __init__(self):
        self.sent = []

    def enqueue(self, *task):
        self.sent.append(task)

    def verify(self, token):
        if token != "good":
            raise ValueError("bad token")


def setup(script):
    store, queue, llm = MemoryStore(), FakeQueue(), FakeLLM(script)
    return TestClient(create_app(store, lambda: llm, queue=queue)), store, queue, llm


def body(queue, **change):
    kind, difficulty, have = queue.sent[-1]
    return {"kind": kind, "difficulty": difficulty, "have": have, **change}


def test_handing_out_a_case_queues_a_top_up_and_the_task_adds_one():
    c, store, queue, llm = setup(case_script())
    first = c.post(CASE_URL).json()
    assert queue.sent == [("prioritization", first["difficulty"], 1)]
    llm.script = case_script()
    llm.script[0]["content"][0]["text"] = llm.script[0]["content"][0]["text"].replace('"title": "', '"title": "Second ')
    r = c.post(tasks.PATH, json=body(queue), headers=AUTH)
    assert r.status_code == 200 and r.json() == {"added": True}, r.text
    assert store.pool_count("prioritization", first["difficulty"]) == 2
    llm.script = []  # the same learner's next case is now ready: no model call
    assert c.post(CASE_URL).status_code == 200


def test_a_repeated_task_does_nothing():
    c, _, queue, llm = setup(case_script())
    c.post(CASE_URL)
    calls = len(llm.calls)
    assert c.post(tasks.PATH, json=body(queue, have=0), headers=AUTH).json() == {"added": False}
    assert len(llm.calls) == calls


def test_only_the_queue_may_run_a_task():
    c, _, queue, llm = setup(case_script())
    c.post(CASE_URL)
    calls = len(llm.calls)
    for headers in ({}, {"Authorization": "Bearer wrong"}):
        assert c.post(tasks.PATH, json=body(queue), headers=headers).status_code == 401
    assert c.post(tasks.PATH, json=body(queue, kind="mock"), headers=AUTH).status_code == 422
    assert len(llm.calls) == calls


def test_without_a_queue_the_task_address_does_not_exist():
    c = TestClient(create_app(MemoryStore(), lambda: FakeLLM([])))
    r = c.post(tasks.PATH, json={"kind": "prd", "difficulty": "easy", "have": 0}, headers=AUTH)
    assert r.status_code == 404


def test_a_queue_failure_never_blocks_practice():
    c, _, queue, _ = setup(case_script())
    def boom(*a):
        raise RuntimeError("queue down")
    queue.enqueue = boom
    assert c.post(CASE_URL).status_code == 200


def case(i):
    return {"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": f"case {i}"}, "private": {}}


@pytest.mark.parametrize("kind", KINDS)
def test_has_unseen_is_per_learner(kind):
    store = make(kind)
    assert store.pool_has_unseen("a", "prd", "easy") is False
    store.pool_add(case(1), seen_by="a")
    assert store.pool_has_unseen("a", "prd", "easy") is False
    assert store.pool_has_unseen("b", "prd", "easy") is True


def test_a_full_bucket_is_topped_up_only_for_a_learner_who_used_it_up(monkeypatch):
    monkeypatch.setattr(tasks, "TARGET", 2)
    monkeypatch.setattr(tasks, "CAP", 3)
    store, queue = MemoryStore(), FakeQueue()
    store.pool_add(case(1), seen_by="a")
    store.pool_add(case(2), seen_by="a")
    tasks.request_top_up(queue, store, "b", "prd", "easy")
    assert queue.sent == []  # b still has cases to take
    tasks.request_top_up(queue, store, "a", "prd", "easy")
    assert queue.sent == [("prd", "easy", 2)]
    store.pool_add(case(3), seen_by="a")
    tasks.request_top_up(queue, store, "a", "prd", "easy")
    assert len(queue.sent) == 1  # at the cap


def test_the_task_is_signed_for_this_service():
    class Client:
        def create_task(self, request, timeout):
            self.request = request
    client = Client()
    q = tasks.CloudTasks("projects/p/locations/r/queues/q", "https://app.run.app/", "sa@p.iam", client)
    q.enqueue("prd", "easy", 4)
    task = client.request["task"]
    http = task["http_request"]
    assert task["name"].startswith("projects/p/locations/r/queues/q/tasks/prd-easy-4-")
    assert http["url"] == "https://app.run.app/api/tasks/pool"
    assert http["oidc_token"] == {"service_account_email": "sa@p.iam", "audience": "https://app.run.app"}
    assert json.loads(http["body"]) == {"kind": "prd", "difficulty": "easy", "have": 4}
