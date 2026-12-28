"""Pooled cases must not repeat: a random setting and the titles already pooled go into the prompt, and a taken title is refused."""
import json
import random

from pm_tutor.pool import fill, write_one
from pm_tutor.store import MemoryStore
from pm_tutor.tools import Tools
from pm_tutor import variety
from tests.fake_llm import FakeLLM
from tests.test_pool import TEXT_CASES

text = lambda t: {"stop_reason": "end_turn", "content": [{"type": "text", "text": t}]}
OK = text(json.dumps({"verified": True, "notes": "ok"}))


def prd(title, request="Customers want reminders."):
    return {**TEXT_CASES["prd"], "title": title, "request": request}


def writer(store, steps):
    llm = FakeLLM(steps)
    return Tools(store, llm, "pool-filler", "pool"), llm


def test_the_same_seed_gives_the_same_setting_and_different_seeds_differ():
    assert variety.pick_setting(random.Random(3)) == variety.pick_setting(random.Random(3))
    assert len({variety.pick_setting(random.Random(i)) for i in range(20)}) > 10


def test_titles_match_whatever_the_case_or_punctuation():
    assert variety.norm_title("The PDF Export Button!") == variety.norm_title("pdf export  button")
    assert variety.norm_title("The PDF Export Button") != variety.norm_title("The PDF Export Panic")


def test_the_prompt_names_the_setting_and_the_titles_already_pooled():
    store = MemoryStore()
    tools, llm = writer(store, [text(json.dumps(prd("The PDF Export Button"))), OK,
                                text(json.dumps(prd("Smart Sort Inbox"))), OK])
    assert write_one(tools, llm, "prd", "easy")
    assert write_one(tools, llm, "prd", "medium")
    first, second = llm.calls[0]["system"], llm.calls[2]["system"]
    assert "Set this case in " in first and "Cases already exist" not in first  # nothing pooled yet
    assert "Set this case in " in second and "The PDF Export Button" in second


def test_a_case_whose_title_is_already_pooled_is_turned_away_even_if_the_text_differs():
    store = MemoryStore()
    tools, llm = writer(store, [text(json.dumps(prd("The PDF Export Button"))), OK,
                                text(json.dumps(prd("the pdf export button", "A different request."))), OK])
    assert write_one(tools, llm, "prd", "easy")
    assert write_one(tools, llm, "prd", "hard") is None
    assert store.pool_count("prd", "hard") == 0 and store.pool_count("prd", "easy") == 1


def test_a_taken_title_in_one_kind_does_not_block_another_kind():
    store = MemoryStore()
    crit = {**TEXT_CASES["critique"], "title": "The PDF Export Button"}
    tools, llm = writer(store, [text(json.dumps(prd("The PDF Export Button"))), OK, text(json.dumps(crit)), OK])
    assert write_one(tools, llm, "prd", "easy") and write_one(tools, llm, "critique", "easy")


def test_pool_titles_are_newest_first_and_leave_out_retired_cases():
    store = MemoryStore()
    ids = [store.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": t}, "private": {}})
           for t in ("one", "two", "three")]
    store.pool_retire(ids[1])
    store.pool_add({"type": "strategy", "difficulty": "easy", "skills": [], "public": {"title": "other kind"}, "private": {}})
    assert store.pool_titles("prd") == ["three", "one"] and store.pool_titles("prd", limit=1) == ["three"]


def test_a_store_that_cannot_list_titles_does_not_stop_a_case_being_written():
    store = MemoryStore()
    def boom(*a, **k):
        raise RuntimeError("firestore down")
    store.pool_titles = boom
    assert variety.variety_for(store, "prd")["avoid"] == []
    tools, llm = writer(store, [text(json.dumps(prd("Reminders"))), OK])
    assert write_one(tools, llm, "prd", "easy")


def test_fill_gives_up_on_a_bucket_that_only_produces_a_taken_title():
    store = MemoryStore()
    steps = [text(json.dumps(prd("Reminders"))), OK] * 4
    said = []
    added = fill(store, FakeLLM(steps), target=2, kind="prd", difficulties=("easy",), say=said.append)
    assert added == {"easy": 1} and store.pool_count("prd", "easy") == 1


def test_a_live_pool_miss_gets_a_setting_but_a_personal_job_ad_case_does_not():
    from tests.test_pool import setup
    from tests.test_api import case_script
    c, _, llm = setup(case_script())
    assert c.post("/api/learners/a/practice/case").status_code == 200
    assert "Set this case in " in llm.calls[0]["system"]
    from pm_tutor.practice import write_case
    store = MemoryStore()
    tools, llm2 = writer(store, [text(json.dumps(prd("Reminders"))), OK])
    act = {"type": "prd", "difficulty": "easy", "focus_skill": "", "target_skills": ["prd.problem_first"]}
    write_case(tools, llm2, "prd", act, job={"title": "PM", "topics": ["billing"]})
    assert "Set this case in " not in llm2.calls[0]["system"]
