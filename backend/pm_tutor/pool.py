"""Fill the case pool ahead of time, so starting a practice needs no model call.

    cd backend
    PM_TUTOR_STORE=firestore GOOGLE_CLOUD_PROJECT=... LLM_BACKEND=gemini GEMINI_API_KEY=... python -m pm_tutor.pool --target 10 --pause 4.5
    ... --kind strategy --kind prd        (only some case types; default is every pooled type)

Each missing case is written and verified exactly as a live one is. On the Gemini free tier
(15 requests a minute) use --pause 4.5. Run it before launch and then on a schedule.
"""
import argparse
import logging
import time

from .erase import sweep_from_env
from .practice import POOLED_KINDS, PracticeError, add_to_pool, write_case
from .skills import RUBRICS
from .variety import variety_for

log = logging.getLogger(__name__)
FILLER = "pool-filler"  # the learner id the fill job writes its scratch scenarios under
DIFFICULTIES = ("easy", "medium", "hard")


def write_one(tools, llm, kind, difficulty):
    """Write, verify and pool one case. Returns its pool id, or None if it was a duplicate."""
    act = {"type": kind, "difficulty": difficulty, "focus_skill": "", "target_skills": list(RUBRICS[kind])}
    out = write_case(tools, llm, kind, act, variety=variety_for(tools.store, kind))
    return add_to_pool(tools, out["scenario_id"], act, seed=out.get("seed"))


def fill(store, llm, target=10, kind="prioritization", difficulties=DIFFICULTIES, pause=0.0, say=print) -> dict:
    """Top every (type, difficulty) bucket up to `target` verified cases. Returns how many were added."""
    from .tools import Tools
    tools = Tools(store, llm, FILLER, "pool")
    added = {}
    for d in difficulties:
        added[d], misses = 0, 0
        while store.pool_count(kind, d) < target and misses < 3:
            try:
                new = write_one(tools, llm, kind, d)
            except PracticeError as e:
                say(f"{kind}/{d}: {e.message}")
                new = None
            except Exception as e:  # the model service being busy or over its rate limit: wait, then carry on
                say(f"{kind}/{d}: {type(e).__name__}, waiting before the next try")
                time.sleep(max(pause, 30.0))
                new = None
            if new:
                added[d] += 1
                say(f"{kind}/{d}: added {added[d]} ({store.pool_count(kind, d)}/{target})")
            else:
                misses += 1  # a failed write or a duplicate; give up on this bucket after three in a row
            if pause:
                time.sleep(pause)
    return added


def fill_all(store, llm, target=10, kinds=POOLED_KINDS, difficulties=DIFFICULTIES, pause=0.0, say=print) -> dict:
    """fill() for every pooled case type. Returns {kind: {difficulty: added}}."""
    return {k: fill(store, llm, target, k, difficulties, pause, say) for k in kinds}


def print_coverage(store, kinds, say=print):
    """Read-only: how many tagged pooled cases use each situation and business model, per kind."""
    from .variety import coverage
    for kind, c in coverage(store, kinds).items():
        say(f"\n{kind}: {c['total']} active, {c['untagged']} without a seed")
        thin = [i for i, n in c["situations"].items() if n < 2]
        say("  situations: " + ", ".join(f"{i} {n}" for i, n in c["situations"].items()))
        say("  business models: " + (", ".join(f"{m} {n}" for m, n in sorted(c["models"].items(), key=lambda x: -x[1])) or "none yet"))
        if thin:
            say("  fewer than two cases: " + ", ".join(thin))


def preview(real, llm, kinds, n, pause=0.0, say=print):
    """Write n cases per kind into a throwaway in-memory store, reading titles and seeds from the real pool, so the
    picks and the title check see what is already there. Nothing is written to the real pool."""
    from .store import MemoryStore
    from .tools import Tools

    class Overlay(MemoryStore):
        def pool_titles(self, type, limit=30, include_retired=False):
            return (super().pool_titles(type, limit, include_retired) + real.pool_titles(type, limit, include_retired))[:max(limit, 30)]

        def pool_seeds(self, type):
            return super().pool_seeds(type) + real.pool_seeds(type)

    store = Overlay()
    tools = Tools(store, llm, FILLER, "pool")
    for kind in kinds:
        for i in range(n):
            d = DIFFICULTIES[i % len(DIFFICULTIES)]
            try:
                fp = write_one(tools, llm, kind, d)
            except Exception as e:
                say(f"{kind}/{d}: {type(e).__name__}"); time.sleep(max(pause, 20.0)); continue
            case = store.pool.get(fp) if fp else None
            if not case:
                say(f"{kind}/{d}: not pooled (taken title or failed review)")
            else:
                sd = case.get("seed") or {}
                say(f"{kind}/{d}: {case['public'].get('title')!r} | {sd.get('situation', '-')} | {sd.get('business_model', '-')}, {sd.get('sector', '-')}")
            if pause:
                time.sleep(pause)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--target", type=int, default=10, help="verified cases wanted per difficulty")
    ap.add_argument("--pause", type=float, default=0.0, help="seconds to wait between cases")
    ap.add_argument("--kind", choices=POOLED_KINDS, action="append", help="only this case type (repeatable); default all")
    ap.add_argument("--coverage", action="store_true", help="print how the pooled cases cover situations and business models, then stop (read-only)")
    ap.add_argument("--preview", type=int, metavar="N", help="write N cases per type to a throwaway store and print them; nothing is pooled")
    ap.add_argument("--difficulty", choices=DIFFICULTIES, action="append", help="only this difficulty (repeatable)")
    args = ap.parse_args()
    from .api import make_store
    from .llm import make_llm
    store = make_store()
    if args.coverage:
        print_coverage(store, tuple(args.kind or POOLED_KINDS))
        return
    if args.preview:
        preview(store, make_llm(), tuple(args.kind or POOLED_KINDS), args.preview, args.pause)
        return
    try:  # this daily job also finishes account deletions; a problem there must not stop the fill
        print("deletions:", sweep_from_env(store))
    except Exception:
        log.exception("deletion sweep failed")
    result = fill_all(store, make_llm(), args.target, tuple(args.kind or POOLED_KINDS), tuple(args.difficulty or DIFFICULTIES), args.pause)
    print("added:", result)


if __name__ == "__main__":
    main()
