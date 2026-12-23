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
