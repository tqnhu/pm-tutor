"""Evaluate the grader and the verifier against the real model.

    cd backend
    GEMINI_API_KEY=... LLM_BACKEND=gemini TUTOR_MODEL=gemini-3.5-flash-lite python -m evals.run --repeat 3

Prints a report and writes evals/last_report.json. Use made-up content only (the golden set is).
Calls: grading about 2 per answer, verifying about 1-3 per case, times --repeat.
"""
import argparse
import json
import statistics
import time
from pathlib import Path

from pm_tutor.skills import RUBRICS
from pm_tutor.store import MemoryStore
from pm_tutor.tools import Tools

GOLDEN = Path(__file__).parent / "golden.json"
STRONG_MIN, WEAK_MAX, GAP_MIN = 3.5, 2.5, 1.5  # what a useful grader should do


class Metered:
    """Wraps a model client and counts calls, seconds and tokens."""

    def __init__(self, llm, min_gap=4.2):
        self.min_gap = min_gap
        self.llm, self.calls, self.seconds, self.tokens_in, self.tokens_out = llm, 0, 0.0, 0, 0

    def create(self, **kw):
        # Free tier allows about 15 requests a minute: space calls out and wait out a 429 or 503.
        gap = time.time() - getattr(self, "_last", 0.0)
        if gap < self.min_gap:
            time.sleep(self.min_gap - gap)
        for attempt in range(6):
            t = time.time()
            try:
                resp = self.llm.create(**kw)
                break
            except Exception as e:  # noqa: BLE001
                if not any(c in str(e) for c in ("429", "503")) or attempt == 5:
                    raise
                time.sleep(15)
        self._last = time.time()
        self.seconds += time.time() - t
        self.calls += 1
        u = resp.get("usage") or {}
        self.tokens_in += u.get("input", 0)
        self.tokens_out += u.get("output", 0)
        return resp


def _scenario(tools, store, item, verified=True):
    sid = store.create_scenario({
        "type": item["type"], "skills": list(RUBRICS[item["type"]]), "public": item["public"],
        "private": item["private"], "verified": verified, "verifier_notes": "", "learner_id": "eval",
        "created_at": None, "transcript": []})
    return sid


def run_grading(llm, golden, repeat):
    rows = []
    for item in golden["grading"]:
        for ans in item["answers"]:
            for _ in range(repeat):
                store = MemoryStore()
                tools = Tools(store, llm, "eval", "s")
                sid = _scenario(tools, store, item)
                out = tools.call("grade_answer", {"scenario_id": sid, "learner_answer": ans["text"]})
                scores = [s["score"] for s in out.get("scores", [])]
                rows.append({"case": item["id"], "label": ans["label"], "ok": "error" not in out,
                             "error": out.get("error", ""), "mean": statistics.mean(scores) if scores else None,
                             "scores": scores})
    return rows


def run_verifier(llm, golden, repeat):
    rows = []
    for item in golden["verifier"]:
        for _ in range(repeat):
            store = MemoryStore()
            tools = Tools(store, llm, "eval", "s")
            sid = _scenario(tools, store, item, verified=False)
            out = tools.call("verify_scenario", {"scenario_id": sid})
            got = out.get("verified") is True and "error" not in out
            rows.append({"case": item["id"], "expect": item["expect_verified"], "got": got,
                         "right": got == item["expect_verified"], "error": out.get("error", ""),
                         "notes": out.get("notes", "")})
    return rows


def summarize(grade_rows, verify_rows):
    """Turn raw rows into the numbers the report prints."""
    ok = [r for r in grade_rows if r["ok"]]
    by = lambda label: [r["mean"] for r in ok if r["label"] == label]
    avg = lambda xs: round(statistics.mean(xs), 2) if xs else None
    strong, weak, off = avg(by("strong")), avg(by("weak")), avg(by("off_topic"))
    # fraction of (case, repeat) pairs where the strong answer outscored the weak one
    wins = total = 0
    for c in {r["case"] for r in ok}:
        s = [r["mean"] for r in ok if r["case"] == c and r["label"] == "strong"]
        w = [r["mean"] for r in ok if r["case"] == c and r["label"] == "weak"]
        for a in s:
            for b in w:
                total += 1
                wins += a > b
    spreads = []
    for key in {(r["case"], r["label"]) for r in ok}:
        m = [r["mean"] for r in ok if (r["case"], r["label"]) == key]
        if len(m) > 1:
            spreads.append(max(m) - min(m))
    flawed = [r for r in verify_rows if not r["expect"]]
    good = [r for r in verify_rows if r["expect"]]
    rate = lambda rs, f: round(sum(1 for r in rs if f(r)) / len(rs), 2) if rs else None
    return {
        "grading_runs": len(grade_rows),
        "grading_pass_rate": rate(grade_rows, lambda r: r["ok"]),
        "strong_mean": strong, "weak_mean": weak, "off_topic_mean": off,
        "gap": round(strong - weak, 2) if strong is not None and weak is not None else None,
        "strong_beats_weak": round(wins / total, 2) if total else None,
        "repeat_spread": round(statistics.mean(spreads), 2) if spreads else None,
        "verifier_runs": len(verify_rows),
        "verifier_accepts_good": rate(good, lambda r: r["got"]),
        "verifier_rejects_flawed": rate(flawed, lambda r: not r["got"]),
    }


def verdict(s):
    """Plain pass/fail lines against fixed thresholds."""
    checks = [
        ("Grading output passes its own checks", (s["grading_pass_rate"] or 0) >= 0.95, f'{s["grading_pass_rate"]} (want 0.95 or more)'),
        ("Strong answers score high", (s["strong_mean"] or 0) >= STRONG_MIN, f'{s["strong_mean"]} (want {STRONG_MIN} or more)'),
        ("Weak answers score low", s["weak_mean"] is not None and s["weak_mean"] <= WEAK_MAX, f'{s["weak_mean"]} (want {WEAK_MAX} or less)'),
        ("Strong beats weak, every time", (s["strong_beats_weak"] or 0) >= 0.95, f'{s["strong_beats_weak"]} (want 0.95 or more)'),
        ("Same answer, similar score", s["repeat_spread"] is None or s["repeat_spread"] <= 1.0, f'spread {s["repeat_spread"]} (want 1.0 or less)'),
        ("Verifier accepts sound cases", (s["verifier_accepts_good"] or 0) >= 0.9, f'{s["verifier_accepts_good"]} (want 0.9 or more)'),
        ("Verifier rejects flawed cases", (s["verifier_rejects_flawed"] or 0) >= 0.9, f'{s["verifier_rejects_flawed"]} (want 0.9 or more)'),
    ]
    return [{"check": n, "pass": bool(p), "value": v} for n, p, v in checks]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--repeat", type=int, default=3, help="times to run each answer and case")
    ap.add_argument("--out", default=str(Path(__file__).parent / "last_report.json"))
    args = ap.parse_args(argv)
    from pm_tutor.llm import make_llm
    llm = Metered(make_llm())
    golden = json.loads(GOLDEN.read_text())
    g, v = run_grading(llm, golden, args.repeat), run_verifier(llm, golden, args.repeat)
    s = summarize(g, v)
    s["model_calls"], s["seconds"] = llm.calls, round(llm.seconds, 1)
    s["tokens_in"], s["tokens_out"] = llm.tokens_in, llm.tokens_out
    s["avg_seconds_per_call"] = round(llm.seconds / llm.calls, 2) if llm.calls else None
    checks = verdict(s)
    Path(args.out).write_text(json.dumps({"summary": s, "checks": checks, "grading": g, "verifier": v}, indent=2))
    for c in checks:
        print(("PASS " if c["pass"] else "FAIL ") + c["check"] + ": " + c["value"])
    print(f'\n{s["model_calls"]} calls, {s["seconds"]}s, {s["tokens_in"]} in / {s["tokens_out"]} out tokens. Details: {args.out}')
    for r in g:
        if not r["ok"]:
            print("grading error:", r["case"], r["label"], "-", r["error"][:140])
    return 0 if all(c["pass"] for c in checks) else 1


if __name__ == "__main__":
    raise SystemExit(main())
