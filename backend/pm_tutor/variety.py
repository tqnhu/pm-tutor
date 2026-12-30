"""Keep pooled cases varied and spread over typical product-management work.

The case prompt is the same on every write, so the model keeps writing its most likely scenario. Code now chooses:
 - the situation (what kind of PM problem the case is about), the least-used one among the pool's tagged cases;
 - three plausible business settings (a business model and a sector it really occurs in), the least covered ones,
   weighted toward typical work. The model picks the one that fits the situation best and says which.
Each pooled case keeps a `seed` (situation, business model, sector) so coverage can be counted and balanced.
A pooled case whose title is already taken is turned away."""
import random
import re
from collections import Counter

# business model -> (weight in percent, sectors it really occurs in)
MODELS = {
    "B2B SaaS": (25, ["HR", "finance", "legal", "logistics", "real estate", "insurance", "customer support", "construction"]),
    "B2C subscription app": (15, ["fitness", "education", "media", "health", "personal finance", "food", "productivity"]),
    "two-sided marketplace": (12, ["food delivery", "travel", "freelance work", "crafts", "home services", "used goods"]),
    "e-commerce": (10, ["grocery", "fashion", "electronics", "furniture", "pharmacy"]),
    "fintech or payments": (8, ["banking", "lending", "payroll", "insurance", "personal finance"]),
    "healthtech": (6, ["clinics", "telehealth", "pharmacy", "mental health"]),
    "edtech": (5, ["schools", "language learning", "professional training", "universities"]),
    "media or content": (5, ["news", "podcasts", "video", "music"]),
    "internal enterprise tool": (5, ["HR", "finance operations", "IT service desk", "sales operations"]),
    "developer platform or API": (4, ["payments", "cloud tools", "analytics", "identity"]),
    "hardware plus app": (3, ["smart home", "wearables", "vehicles", "energy"]),
    "game": (2, ["mobile", "console", "live service"]),
}
_B2B = ["B2B SaaS", "internal enterprise tool", "developer platform or API", "fintech or payments", "healthtech"]
_CONSUMER = ["B2C subscription app", "two-sided marketplace", "e-commerce", "fintech or payments", "game", "edtech", "media or content"]

# kind -> [(id, text, business models it fits or None for any)]
SITUATIONS = {
    "prioritization": [
        ("roadmap-asks", "a quarter's roadmap with several competing asks", None),
        ("tech-debt", "technical debt competing with new features", None),
        ("sales-asks", "asks that mostly come from sales", ["B2B SaaS", "developer platform or API", "fintech or payments", "healthtech", "edtech", "hardware plus app"]),
        ("support-asks", "asks that mostly come from customer support", None),
        ("exec-asks", "asks that mostly come from executives", None),
        ("compliance", "a compliance or legal deadline among the asks", ["fintech or payments", "healthtech", "B2B SaaS", "edtech", "internal enterprise tool", "developer platform or API"]),
        ("outage", "follow-up work after a serious outage", None),
        ("migration", "a platform migration among the asks", None),
        ("partner", "a promise made to a partner among the asks", None),
        ("growth-vs-retention", "growth work competing with retention work", _CONSUMER + ["B2B SaaS"]),
    ],
    "interview": [
        ("feature", "the customer asks for a specific new feature", None),
        ("workaround", "the customer complains about a clumsy workaround", None),
        ("integration", "the customer asks for an integration with another tool", _B2B),
        ("pricing", "the customer complains about price or plan limits", None),
        ("onboarding", "the customer says getting started was confusing", None),
        ("slowness", "the customer says the product is slow", None),
        ("support-burden", "the customer says they need too much help from support", None),
        ("permissions", "the customer asks about access or permissions", _B2B + ["edtech"]),
        ("mobile", "the customer wants to do something on their phone", None),
        ("competitor", "the customer is thinking of switching to a competitor", None),
    ],
    "strategy": [
        ("competitor-launch", "a competitor has just launched something", None),
        ("new-segment", "moving into a new customer segment", None),
        ("build-buy-partner", "build, buy or partner for a missing capability", None),
        ("new-market", "entering a new country or region", None),
        ("pricing-change", "a pricing or packaging change", None),
        ("sunset", "retiring an ageing product or feature", None),
        ("bundling", "bundling products together", None),
        ("channel", "a change in how the product is sold or distributed", ["B2B SaaS", "e-commerce", "hardware plus app", "developer platform or API", "B2C subscription app", "game"]),
        ("regulation", "responding to a new regulation", None),
        ("platform", "opening the product as a platform for others", ["B2B SaaS", "developer platform or API", "two-sided marketplace", "fintech or payments", "media or content", "game"]),
    ],
    "prd": [
        ("control", "a new button, toggle or setting in the interface", None),
        ("automation", "automating a manual task", None),
        ("integration", "an integration with another product", _B2B),
        ("notification", "new or changed notifications", None),
        ("permission", "a new role or permission", _B2B + ["edtech"]),
        ("self-serve", "a self-serve flow that support handles today", None),
        ("ai-assist", "an AI assistant feature", None),
        ("migration", "moving users from an old version to a new one", _B2B),
        ("mobile", "a mobile feature", None),
        ("export", "a report or export", None),
    ],
    "metrics": [
        ("onboarding", "a change to the sign-up or first-run flow", None),
        ("feature", "a new feature", None),
        ("notification", "a change to notifications", None),
        ("ranking", "a change to ranking or recommendations", None),
        ("packaging", "a pricing or packaging change", None),
        ("performance", "a performance improvement", None),
        ("redesign", "a redesign of a main screen", None),
        ("referral", "a referral or invite loop", ["B2C subscription app", "two-sided marketplace", "fintech or payments", "e-commerce", "game", "edtech"]),
        ("deflection", "a change meant to reduce support requests, such as a help centre or a bot", ["B2B SaaS", "B2C subscription app", "e-commerce", "fintech or payments", "two-sided marketplace", "healthtech"]),
        ("checkout", "a checkout or payment flow change", ["e-commerce", "two-sided marketplace", "fintech or payments", "B2C subscription app", "game", "media or content", "edtech", "healthtech"]),
    ],
}
MATERIALS = [
    ("roadmap", "a product roadmap"), ("survey", "a set of survey questions"), ("metrics-summary", "a metrics summary"),
    ("launch-plan", "a launch plan"), ("ab-readout", "an A/B test readout"), ("research-summary", "a user-research summary"),
    ("funnel", "a funnel analysis"), ("experiment-plan", "an experiment plan"), ("competitive", "a competitive analysis"),
    ("post-launch", "a post-launch review"), ("okr", "a draft of OKRs"), ("pricing", "a pricing analysis"),
]
FLAWS = [
    "survivorship bias", "a sample that is too small", "the wrong metric for the goal", "a comparison with a hidden confounder",
    "seasonality read as a trend", "an average that hides segments", "correlation read as cause", "leading questions",
    "a goal that is not tied to a user problem", "a missing baseline",
]
# Which flaws can really appear in which material: "leading questions" cannot be in an OKR draft.
_SURV, _SMALL, _METRIC, _CONF, _SEAS, _AVG, _CAUSE, _LEAD_Q, _GOAL, _BASE = FLAWS
FITS = {
    "roadmap": [_METRIC, _GOAL, _BASE, _CAUSE],
    "survey": [_LEAD_Q, _SMALL, _SURV, _AVG, _GOAL],
    "metrics-summary": [_METRIC, _SEAS, _AVG, _BASE, _CAUSE, _CONF],
    "launch-plan": [_GOAL, _METRIC, _BASE, _SEAS],
    "ab-readout": [_SMALL, _CONF, _SEAS, _METRIC, _AVG, _BASE],
    "research-summary": [_SMALL, _SURV, _LEAD_Q, _AVG, _CAUSE],
    "funnel": [_SURV, _AVG, _SEAS, _METRIC, _CONF, _CAUSE, _BASE],
    "experiment-plan": [_SMALL, _METRIC, _BASE, _CONF, _SEAS],
    "competitive": [_SURV, _CAUSE, _METRIC, _GOAL, _SMALL],
    "post-launch": [_CAUSE, _SEAS, _CONF, _BASE, _METRIC, _GOAL, _SURV],
    "okr": [_GOAL, _METRIC, _BASE, _CAUSE],
    "pricing": [_SMALL, _METRIC, _AVG, _SURV, _CONF, _BASE, _SEAS],
}
SITUATIONS["critique"] = [(i, t, None) for i, t in MATERIALS]
NO_SETTING = ("experiment",)  # code already draws this kind's setting and numbers


def pick_setting(rng=random) -> str:  # kept for callers that only want a one-line setting
    m = rng.choice(list(MODELS))
    return f"{m}, in {rng.choice(MODELS[m][1])}"


def norm_title(title) -> str:
    """Lower case, letters and digits only, no leading 'the', so 'The PDF Export Button!' matches 'pdf export button'."""
    t = re.sub(r"[^a-z0-9 ]+", " ", str(title or "").lower())
    t = re.sub(r"^(the|a|an) ", "", " ".join(t.split()))
    return t


def _least(items, count, rng):
    """The items with the lowest count, ties in random order."""
    return sorted(items, key=lambda x: (count(x), rng.random()))


def choose(kind: str, seeds: list, avoid: list, rng=random) -> dict:
    """Pick the situation and three settings for one new case. `seeds` are the seeds of the pooled cases of this kind."""
    out = {"avoid": [t for t in avoid if t][:30]}
    if kind in NO_SETTING or kind not in SITUATIONS:
        return out
    used = Counter(s.get("situation") for s in seeds)
    sid, text, models = _least(SITUATIONS[kind], lambda s: used[s[0]], rng)[0]
    ok = [m for m in MODELS if models is None or m in models]
    mcount = Counter(s.get("business_model") for s in seeds)
    pcount = Counter((s.get("business_model"), s.get("sector")) for s in seeds)
    options = []
    # weighted random order: with nothing pooled a model comes first in proportion to its weight, and every case
    # already pooled makes that model less likely to be offered
    keys = {m: (mcount[m] + 1) / MODELS[m][0] * rng.expovariate(1.0) for m in ok}
    for m in sorted(ok, key=lambda m: keys[m])[:3]:
        options.append({"business_model": m, "sector": _least(MODELS[m][1], lambda s, m=m: pcount[(m, s)], rng)[0]})
    out.update(situation=sid, situation_text=text, options=options)
    if kind == "critique":
        out["flaws"] = rng.sample(FITS[sid], 2)
    return out


_LEAD = {
    "prioritization": "The backlog is about: {t}.",
    "interview": "The customer's stated request is this: {t}. It must not be about reports, dashboards or exports.",
    "strategy": "The market move is: {t}.",
    "prd": "The colleague's request is for {t}.",
    "metrics": "The change that is about to ship is {t}.",
    "critique": "Write the material as {t}.",
}


def note(variety: dict | None, kind: str = "") -> str:
    """The extra lines for the case prompt."""
    if not variety:
        return ""
    out = ""
    if variety.get("situation"):
        out += "\n\nSituation: " + _LEAD.get(kind, "{t}.").format(t=variety["situation_text"])
        if variety.get("flaws"):
            out += " At least two of its flaws must be of these kinds: " + "; ".join(variety["flaws"]) + ". You may add others."
        out += ("\nBusiness setting: choose the one of these that fits the situation best, and set the case there in an invented "
                "company (never a real one):\n")
        out += "\n".join(f"{i}. {o['business_model']}, in {o['sector']}" for i, o in enumerate(variety["options"], 1))
        out += '\nAdd one more field to the JSON: "setting_used", the number (1, 2 or 3) of the option you chose.'
    avoid = variety.get("avoid") or []
    if avoid:
        out += "\nCases already exist with these titles, so write a different scenario, not a reworded one: " + "; ".join(avoid) + "."
    return out


def seed_of(variety: dict | None, used=None) -> dict | None:
    """What to store on the case: the situation and the setting the model said it used (the first if it said nothing valid)."""
    if not variety or not variety.get("situation"):
        return None
    try:
        i = int(used) - 1
    except (TypeError, ValueError):
        i = 0
    opts = variety["options"]
    o = opts[i] if 0 <= i < len(opts) else opts[0]
    seed = {"situation": variety["situation"], "business_model": o["business_model"], "sector": o["sector"]}
    if variety.get("flaws"):
        seed["flaws"] = list(variety["flaws"])
    return seed


def variety_for(store, kind: str, rng=random) -> dict:
    """Situation, settings and titles to avoid for one new case. Never raises: a store problem just means less information."""
    def got(name):
        try:
            return getattr(store, name)(kind) if name == "pool_seeds" else getattr(store, name)(kind, limit=30)
        except Exception:
            return []
    return choose(kind, got("pool_seeds"), got("pool_titles"), rng)


def coverage(store, kinds) -> dict:
    """How many tagged pooled cases use each situation and each business model, per kind. Untagged cases are counted apart."""
    out = {}
    for kind in kinds:
        seeds = store.pool_seeds(kind)
        total = sum(store.pool_count(kind, d) for d in ("easy", "medium", "hard"))
        sit = Counter(s.get("situation") for s in seeds)
        out[kind] = {"total": total, "untagged": total - len(seeds),
                     "situations": {i: sit[i] for i, _, _ in SITUATIONS.get(kind, [])},
                     "models": dict(Counter(s.get("business_model") for s in seeds))}
    return out
