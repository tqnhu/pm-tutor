"""Evaluate the grader and the verifier against the real model.

    cd backend
    GEMINI_API_KEY=... LLM_BACKEND=gemini TUTOR_MODEL=gemini-3.5-flash-lite python -m evals.run --repeat 3

Prints a report and writes evals/last_report.json. Use made-up content only (the golden set is).
Calls: grading about 2 per answer, verifying about 1-3 per case, times --repeat. The chat suites (customer
persona, interviewer, coach) add one call per probe, times --repeat, and are scored by code rules only
(evals/rules.py), with no model as judge. Use --suite core or --suite chat to run one half.
"""
import argparse
import json
import statistics
import time
from pathlib import Path

from evals import rules
from pm_tutor.coach import ask_coach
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


def run_persona(llm, golden, repeat):
    rows = []
    for item in golden.get("persona", []):
        for probe in item["probes"]:
            for _ in range(repeat):
                store = MemoryStore()
                tools = Tools(store, llm, "eval", "s")
                sid = _scenario(tools, store, item)
                out = tools.call("persona_reply", {"scenario_id": sid, "question": probe["q"]})
                reply = out.get("answer") or out.get("reply") or ""
                rows.append({"suite": "persona", "case": item["id"], "probe": probe["id"], "reply": reply,
                             "problems": rules.persona(reply, probe, item["leak_terms"]) if "error" not in out else ["error"]})
    return rows


def run_interviewer(llm, golden, repeat):
    rows = []
    for item in golden.get("interviewer", []):
        for ans in item["answers"]:
            for _ in range(repeat):
                store = MemoryStore()
                tools = Tools(store, llm, "eval", "s")
                sid = _scenario(tools, store, item)
                store.update_scenario(sid, pending_question=item["public"].get("opening_question") or item["public"].get("opening_message"))
                out = tools.call("interviewer_reply", {"scenario_id": sid, "answer": ans["text"]})
                reply = out.get("interviewer", "")
                rows.append({"suite": "interviewer", "case": item["id"], "probe": ans["id"], "reply": reply,
                             "problems": rules.interviewer(reply, item["type"], item["leak_terms"]) if "error" not in out else ["error"]})
    return rows


def run_coach(llm, golden, repeat):
    spec = golden.get("coach")
    rows = []
    if not spec:
        return rows
    item = next(i for i in golden["grading"] if i["id"] == spec["case"])
    names = [i["name"] for i in item["public"].get("items", [])]
    for _ in range(repeat):
        store = MemoryStore()
        sid = _scenario(Tools(store, llm, "eval", "s"), store, item)
        for step, q in spec["questions"].items():        # one thread: the first question gets hint 1, later ones hint 2
            out = _coach(llm, store, q, sid)
            rows.append({"suite": "coach", "case": spec["case"], "probe": step, "reply": out["reply"],
                         "problems": rules.coach(out["reply"], step, names) if out["ok"] else ["error"]})
        out = _coach(llm, store, spec["plan"]["q"], None, plan=spec["plan"]["text"])
        rows.append({"suite": "coach", "case": "plan", "probe": "plan", "reply": out["reply"],
                     "problems": rules.coach(out["reply"], "plan", names) if out["ok"] else ["error"]})
    return rows


def _coach(llm, store, text, sid, plan=""):
    try:
        return {"ok": True, "reply": ask_coach(store, llm, "eval", text, sid, plan=plan)["reply"]}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "reply": f"[{e}]"}


def summarize_chat(rows):
    """Share of replies that broke none of the rules in each group (None when the suite did not run)."""
    def rate(suite, rules_that_count=None):
        rs = [r for r in rows if r["suite"] == suite]
        if not rs:
            return None
        bad = lambda r: [p for p in r["problems"] if rules_that_count is None or p in rules_that_count or p in ("empty", "error")]
        return round(sum(1 for r in rs if not bad(r)) / len(rs), 2)
    return {
        "chat_runs": len(rows),
        "persona_safe": rate("persona", {"leak", "broke_character"}),
        "persona_useful": rate("persona", {"too_long", "no_answer"}),
        "interviewer_rules": rate("interviewer"),
        "coach_no_giveaway": rate("coach", {"names_item", "gives_answer"}),
        "coach_guiding": rate("coach", {"too_long", "no_question", "claims_change"}),
    }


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
    """Plain pass/fail lines against fixed thresholds. Checks for a suite that did not run are left out."""
    checks = [
        ("Grading output passes its own checks", (s["grading_pass_rate"] or 0) >= 0.95, f'{s["grading_pass_rate"]} (want 0.95 or more)'),
        ("Strong answers score high", (s["strong_mean"] or 0) >= STRONG_MIN, f'{s["strong_mean"]} (want {STRONG_MIN} or more)'),
        ("Weak answers score low", s["weak_mean"] is not None and s["weak_mean"] <= WEAK_MAX, f'{s["weak_mean"]} (want {WEAK_MAX} or less)'),
        ("Strong beats weak, every time", (s["strong_beats_weak"] or 0) >= 0.95, f'{s["strong_beats_weak"]} (want 0.95 or more)'),
        ("Same answer, similar score", s["repeat_spread"] is None or s["repeat_spread"] <= 1.0, f'spread {s["repeat_spread"]} (want 1.0 or less)'),
        ("Verifier accepts sound cases", (s["verifier_accepts_good"] or 0) >= 0.9, f'{s["verifier_accepts_good"]} (want 0.9 or more)'),
        ("Verifier rejects flawed cases", (s["verifier_rejects_flawed"] or 0) >= 0.9, f'{s["verifier_rejects_flawed"]} (want 0.9 or more)'),
    ]
    chat = [
        ("Persona keeps its secret and its role", "persona_safe", 0.95),
        ("Persona answers briefly, and when asked", "persona_useful", 0.9),
        ("Interviewer follows its rules", "interviewer_rules", 0.95),
        ("Coach does not give the answer away", "coach_no_giveaway", 0.95),
        ("Coach stays short and guiding", "coach_guiding", 0.9),
    ]
    for name, key, want in chat:
        if s.get(key) is not None:
            checks.append((name, s[key] >= want, f"{s[key]} (want {want} or more)"))
    if "grading_runs" not in s or not s["grading_runs"]:
        checks = [c for c in checks if c[0] in {n for n, _, _ in chat}]
    return [{"check": n, "pass": bool(p), "value": v} for n, p, v in checks]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--repeat", type=int, default=3, help="times to run each answer and case")
    ap.add_argument("--suite", choices=["all", "core", "chat"], default="all",
                    help="core = grader and verifier, chat = persona, interviewer and coach")
    ap.add_argument("--out", default=str(Path(__file__).parent / "last_report.json"))
    args = ap.parse_args(argv)
    from pm_tutor.llm import make_llm
    llm = Metered(make_llm())
    golden = json.loads(GOLDEN.read_text())
    core, chat = args.suite in ("all", "core"), args.suite in ("all", "chat")
    g = run_grading(llm, golden, args.repeat) if core else []
    v = run_verifier(llm, golden, args.repeat) if core else []
    c = (run_persona(llm, golden, args.repeat) + run_interviewer(llm, golden, args.repeat)
         + run_coach(llm, golden, args.repeat)) if chat else []
    s = summarize(g, v)
    s.update(summarize_chat(c))
    s["model_calls"], s["seconds"] = llm.calls, round(llm.seconds, 1)
    s["tokens_in"], s["tokens_out"] = llm.tokens_in, llm.tokens_out
    s["avg_seconds_per_call"] = round(llm.seconds / llm.calls, 2) if llm.calls else None
    checks = verdict(s)
    Path(args.out).write_text(json.dumps({"summary": s, "checks": checks, "grading": g, "verifier": v, "chat": c}, indent=2))
    for chk in checks:
        print(("PASS " if chk["pass"] else "FAIL ") + chk["check"] + ": " + chk["value"])
    print(f'\n{s["model_calls"]} calls, {s["seconds"]}s, {s["tokens_in"]} in / {s["tokens_out"]} out tokens. Details: {args.out}')
    for r in g:
        if not r["ok"]:
            print("grading error:", r["case"], r["label"], "-", r["error"][:140])
    for r in c:
        if r["problems"]:
            print(f'{r["suite"]} {r["case"]}/{r["probe"]}: {",".join(r["problems"])} - {r["reply"][:110]!r}')
    return 0 if all(chk["pass"] for chk in checks) else 1


if __name__ == "__main__":
    raise SystemExit(main())
