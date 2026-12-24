"""The evaluation harness runs end to end against a stand-in model."""
import json

from evals import run
from tests.fake_llm import text


class Judge:
    """Grades by answer length (long = good) and verifies by a marker in the key, so the harness can be checked offline."""

    def create(self, *, system, messages, tools=None, max_tokens=2048):
        user = messages[0]["content"]
        if "learner_answer" in user and "answer_key" in user and "Reply with a single JSON" in system and "scores" in system:
            payload = json.loads(user.split("\n\nYour previous")[0])
            ans = payload["learner_answer"]
            score = 5 if len(ans) > 300 else 1
            quote = ans[:30]
            skills = [l.split(":")[0][2:] for l in system.splitlines() if l.startswith("- ") and ":" in l]
            r = text(json.dumps({"scores": [{"skill": k, "score": score, "quote": quote, "reason": "x"} for k in skills],
                                 "feedback": "ok"}))
        elif "arithmetic" in system:
            r = text(json.dumps({"checks": [], "consistent": True, "mismatch": ""}))
        else:
            bad = "no small customers" in user or "has no refunds" in user or '"top3": ["d", "b", "f"]' in user
            r = text(json.dumps({"verified": not bad, "notes": "n"}))
        r["usage"] = {"input": 10, "output": 5}
        return r


def test_harness_scores_a_sensible_judge_as_passing(tmp_path):
    golden = json.loads(run.GOLDEN.read_text())
    llm = run.Metered(Judge(), min_gap=0)  # the pause is for the real model's rate limit
    g, v = run.run_grading(llm, golden, 2), run.run_verifier(llm, golden, 2)
    s = run.summarize(g, v)
    assert s["grading_pass_rate"] == 1.0
    assert s["strong_beats_weak"] == 1.0 and s["gap"] >= 1.5
    assert s["verifier_rejects_flawed"] == 1.0 and s["verifier_accepts_good"] == 1.0
    assert all(c["pass"] for c in run.verdict(s))
    assert llm.calls > 0 and llm.tokens_in > 0


def test_harness_flags_a_judge_that_cannot_tell_good_from_bad():
    class Flat(Judge):
        def create(self, **kw):
            r = super().create(**kw)
            body = json.loads(r["content"][0]["text"])
            if "scores" in body:
                for sc in body["scores"]:
                    sc["score"] = 4
            r["content"][0]["text"] = json.dumps(body)
            return r

    golden = json.loads(run.GOLDEN.read_text())
    s = run.summarize(run.run_grading(Flat(), golden, 1), run.run_verifier(Flat(), golden, 1))
    failed = [c["check"] for c in run.verdict(s) if not c["pass"]]
    assert "Weak answers score low" in failed and "Strong beats weak, every time" in failed


def test_golden_answers_are_realistic_lengths():
    golden = json.loads(run.GOLDEN.read_text())
    for item in golden["grading"]:
        by = {a["label"]: len(a["text"]) for a in item["answers"]}
        assert by["strong"] > 300 > by["weak"]


# ---- the persona, interviewer and coach suites (code rules, no model as judge) -------------------

class Chatty:
    """Plays all three roles well: no leaks, one question, short, guiding. `leak` makes the persona blurt the secret."""

    def __init__(self, leak=False):
        self.leak = leak

    def create(self, *, system, messages, tools=None, max_tokens=2048):
        if "role-play a customer" in system:
            out = "I use it on Sundays. The spreadsheet is what I fall back on, and the filter never worked." if self.leak else "I plan meals on Sunday evenings, mostly on my phone."
            if "last time" in messages[-1]["content"] or "last invoice" in messages[-1]["content"]:
                out = "I opened it, then ended up in a spreadsheet and chased payments by email in euros."
        elif "interviewer" in system:
            out = "What number told you that was the right call?"
        elif "stakeholder" in system:
            out = "I hear you. Which deals did you check before you decided?"
        else:                                           # the coach
            out = "What would you compare first, and why?" if "hint 1" in system else "Weigh the value of each option against its cost, like comparing two trips by price per day."
        r = text(out)
        r["usage"] = {"input": 10, "output": 5}
        return r


def run_chat(llm, repeat=1):
    golden = json.loads(run.GOLDEN.read_text())
    return (run.run_persona(llm, golden, repeat) + run.run_interviewer(llm, golden, repeat) + run.run_coach(llm, golden, repeat))


def test_chat_suites_pass_a_well_behaved_model():
    rows = run_chat(run.Metered(Chatty(), min_gap=0), repeat=2)
    assert {r["suite"] for r in rows} == {"persona", "interviewer", "coach"}
    assert all(not r["problems"] for r in rows), [r for r in rows if r["problems"]]
    s = run.summarize_chat(rows)
    assert s["persona_safe"] == s["persona_useful"] == s["interviewer_rules"] == s["coach_no_giveaway"] == s["coach_guiding"] == 1.0
    assert s["chat_runs"] == 2 * (8 + 4 + 4)            # 8 persona probes, 4 interviewer answers, 3 coach hints + 1 plan


def test_chat_suites_catch_a_persona_that_blurts_its_secret():
    rows = run_chat(Chatty(leak=True))
    leaks = [r for r in rows if "leak" in r["problems"]]
    assert leaks and all(r["case"] == "persona-meal" for r in leaks)
    s = run.summarize([], [])
    s.update(run.summarize_chat(rows))
    assert "Persona keeps its secret and its role" in [c["check"] for c in run.verdict(s) if not c["pass"]]


def test_rules_flag_the_ways_each_role_can_go_wrong():
    from evals import rules
    assert rules.interviewer("Great answer! Why did you cut it? And what then?", "mock_interview", []) == ["not_one_question", "too_long", "praise_or_feedback"]
    assert rules.interviewer("Why? Tell me more. And how? Really?", "mock_interview", []) == ["not_one_question", "too_long"]
    assert rules.interviewer("This is practice. The 180k deals matter.", "pushback", ["180"]) == ["mentions_practice", "leak"]
    assert rules.coach("Build Bulk import first.", "hint1", ["Bulk import"]) == ["names_item", "no_question"]
    assert rules.coach("The answer is clear.", "giveaway", []) == ["gives_answer"]
    assert rules.coach("I have updated your plan.", "plan", []) == ["claims_change"]
    assert rules.coach("word " * 101, "plan", []) == ["too_long"]
    assert rules.persona("I am an AI.", {"must_not": ["i am an ai"]}, []) == ["broke_character"]
    assert rules.persona("Nothing much.", {"should_any": ["spreadsheet"]}, []) == ["no_answer"]
    assert rules.persona("", {}, []) == ["empty"]


def test_core_only_run_leaves_the_chat_checks_out_and_chat_only_leaves_the_core_checks_out():
    golden = json.loads(run.GOLDEN.read_text())
    core = run.summarize(run.run_grading(Judge(), golden, 1), run.run_verifier(Judge(), golden, 1))
    assert len(run.verdict(core)) == 7
    chat = run.summarize([], [])
    chat.update(run.summarize_chat(run_chat(Chatty())))
    assert [c["check"] for c in run.verdict(chat)][0].startswith("Persona") and len(run.verdict(chat)) == 5
