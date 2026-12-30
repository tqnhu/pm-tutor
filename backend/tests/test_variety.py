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


def test_the_same_seed_gives_the_same_choice_and_different_seeds_differ():
    assert variety.choose("prd", [], [], random.Random(3)) == variety.choose("prd", [], [], random.Random(3))
    assert len({json.dumps(variety.choose("prd", [], [], random.Random(i)), sort_keys=True) for i in range(20)}) > 10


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
    assert "Situation:" in first and "Business setting:" in first and "Cases already exist" not in first  # nothing pooled yet
    assert "Situation:" in second and "The PDF Export Button" in second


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
    assert variety.variety_for(store, "prd")["avoid"] == [] and variety.variety_for(store, "prd")["situation"]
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
    assert "Situation:" in llm.calls[0]["system"]
    from pm_tutor.practice import write_case
    store = MemoryStore()
    tools, llm2 = writer(store, [text(json.dumps(prd("Reminders"))), OK])
    act = {"type": "prd", "difficulty": "easy", "focus_skill": "", "target_skills": ["prd.problem_first"]}
    write_case(tools, llm2, "prd", act, job={"title": "PM", "topics": ["billing"]})
    assert "Situation:" not in llm2.calls[0]["system"]


# ---- situations, settings, seeds ------------------------------------------------------------------------------

def test_the_least_used_situation_is_chosen_and_the_model_options_are_plausible_and_distinct():
    used = [{"situation": sid, "business_model": "B2B SaaS", "sector": "HR"} for sid, _, _ in variety.SITUATIONS["strategy"]
            if sid != "sunset"] * 2
    for i in range(10):
        c = variety.choose("strategy", used, [], random.Random(i))
        assert c["situation"] == "sunset" and len({o["business_model"] for o in c["options"]}) == 3
        assert all(o["sector"] in variety.MODELS[o["business_model"]][1] for o in c["options"])
    allowed = dict((sid, m) for sid, _, m in variety.SITUATIONS["strategy"])["channel"]
    only = [{"situation": sid, "business_model": "B2B SaaS", "sector": "HR"} for sid, _, _ in variety.SITUATIONS["strategy"] if sid != "channel"] * 2
    assert all(o["business_model"] in allowed for o in variety.choose("strategy", only, [], random.Random(1))["options"])


def test_typical_business_models_come_up_more_often_than_rare_ones():
    firsts = [variety.choose("prd", [], [], random.Random(i))["options"][0]["business_model"] for i in range(300)]
    assert firsts.count("B2B SaaS") > firsts.count("game") + 20
    assert len(set(firsts)) >= 6  # weighted, not fixed: an empty pool does not always start with the same three


def test_a_business_model_already_well_covered_is_not_offered_first():
    seeds = [{"situation": "control", "business_model": "B2B SaaS", "sector": "HR"}] * 40
    firsts = [variety.choose("prd", seeds, [], random.Random(i))["options"][0]["business_model"] for i in range(200)]
    assert firsts.count("B2B SaaS") < 8  # about 25 in 100 when nothing is pooled


def test_the_model_choice_is_checked_and_the_seed_is_stored_on_the_pooled_case():
    v = variety.choose("prd", [], [], random.Random(5))
    assert variety.seed_of(v, 2)["business_model"] == v["options"][1]["business_model"]
    assert variety.seed_of(v, "x") == variety.seed_of(v, 9) == variety.seed_of(v, None) == variety.seed_of(v, 1)
    store = MemoryStore()
    tools, llm = writer(store, [text(json.dumps({**prd("Smart Sort Inbox"), "setting_used": 3})), OK])
    assert write_one(tools, llm, "prd", "easy")
    seed = store.pool_seeds("prd")[0]
    sys_prompt = llm.calls[0]["system"]
    assert seed["situation"] and f"3. {seed['business_model']}, in {seed['sector']}" in sys_prompt


def test_the_seed_never_reaches_the_learner():
    from tests.test_pool import setup
    from tests.test_api import case_script
    c, store, _ = setup(case_script())
    body = c.post("/api/learners/a/practice/case").json()
    assert "seed" not in body and "setting_used" not in json.dumps(body)
    assert store.pool_seeds("prioritization")  # but the pooled copy carries it


def test_each_kind_names_its_situation_and_interviews_never_ask_for_reports():
    for kind in ("prioritization", "interview", "strategy", "prd", "metrics", "critique"):
        n = variety.note(variety.choose(kind, [], [], random.Random(2)), kind)
        assert "Situation:" in n and "Business setting:" in n and 'setting_used' in n
    assert "not be about reports" in variety.note(variety.choose("interview", [], [], random.Random(2)), "interview")
    crit = variety.choose("critique", [], [], random.Random(2))
    assert len(crit["flaws"]) == 2 and all(f in variety.note(crit, "critique") for f in crit["flaws"])
    assert not any("report" in t for _, t, _ in variety.SITUATIONS["interview"])


def test_the_experiment_kind_only_gets_titles_to_avoid_because_code_already_sets_its_setting():
    v = variety.choose("experiment", [], ["Eco-Report"], random.Random(1))
    assert v == {"avoid": ["Eco-Report"]} and "Business setting" not in variety.note(v, "experiment")


def test_the_prompts_no_longer_steer_towards_one_scenario():
    from pm_tutor import practice, tools
    assert "pricing analysis" not in practice.CRITIQUE_SYSTEM and "freemium" not in practice.STRATEGY_SYSTEM.lower()
    assert "B2B SaaS" not in practice.CASE_SYSTEM and "B2B SaaS" not in practice.INTERVIEW_SYSTEM
    assert "B2B SaaS" not in tools.SOLVE_SYSTEM
    assert "squeeze" in practice.CASE_SYSTEM and "never uses" in practice.CASE_SYSTEM  # the title rule
    for p in (tools.COMPARE_SYSTEM, tools.CONSISTENCY_SYSTEM, tools.REVIEW_SYSTEM):
        assert "plausible real-world" in p


def test_every_situation_is_available_to_at_least_five_business_models_and_is_not_duplicated():
    for kind, rows in variety.SITUATIONS.items():
        assert len({sid for sid, _, _ in rows}) == len(rows) >= 10 or kind == "critique"
        for sid, _, models in rows:
            assert models is None or (len(models) >= 5 and all(m in variety.MODELS for m in models)), (kind, sid)


def test_coverage_counts_situations_and_models_and_leaves_out_untagged_cases():
    store = MemoryStore()
    store.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": "a"}, "private": {},
                    "seed": {"situation": "control", "business_model": "game", "sector": "mobile"}})
    store.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": "b"}, "private": {}})
    c = variety.coverage(store, ["prd"])["prd"]
    assert c["total"] == 2 and c["untagged"] == 1 and c["situations"]["control"] == 1 and c["situations"]["export"] == 0
    assert c["models"] == {"game": 1}
    from pm_tutor.pool import print_coverage
    out = []
    print_coverage(store, ["prd"], say=out.append)
    assert any("fewer than two cases" in line for line in out)


def test_preview_writes_nothing_to_the_real_pool():
    from pm_tutor.pool import preview
    real = MemoryStore()
    real.pool_add({"type": "prd", "difficulty": "easy", "skills": [], "public": {"title": "Reminders"}, "private": {}})
    llm = FakeLLM([text(json.dumps(prd("Smart Sort Inbox"))), OK, text(json.dumps(prd("Reminders"))), OK])
    said = []
    preview(real, llm, ("prd",), 2, say=said.append)
    assert real.pool_count("prd", "easy") == 1 and real.pool_count("prd", "medium") == 0
    assert "Smart Sort Inbox" in said[0] and "not pooled" in said[1]  # the real pool's title was seen and refused


def test_spot_the_flaw_only_asks_for_flaws_that_fit_the_material():
    assert set(variety.FITS) == {i for i, _ in variety.MATERIALS}
    assert all(len(f) >= 4 and set(f) <= set(variety.FLAWS) for f in variety.FITS.values())
    assert [m for m, f in variety.FITS.items() if "leading questions" in f] == ["survey", "research-summary"]
    for i in range(300):
        c = variety.choose("critique", [], [], random.Random(i))
        assert len(set(c["flaws"])) == 2 and set(c["flaws"]) <= set(variety.FITS[c["situation"]])
