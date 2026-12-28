"""Keep pooled cases from repeating themselves.

The case prompt is the same every time, so the model keeps writing its most likely scenario (a PDF export button,
a dark mode toggle, a pricing memo). Code picks a setting at random and lists the titles already in the pool,
and a pooled case whose title is already taken is turned away."""
import random
import re

INDUSTRIES = [
    "a telehealth service", "a meal-kit delivery company", "a logistics platform for small carriers", "an online bank",
    "a language-learning app", "a music streaming service", "a B2B payroll product", "a ride-sharing marketplace",
    "a fitness tracker maker", "an online grocery chain", "a legal-document tool", "a video-conferencing product",
    "an e-commerce marketplace for crafts", "a property-management platform", "a travel booking site",
    "a children's education app", "a cybersecurity vendor", "a restaurant reservation app", "a recruiting platform",
    "an insurance claims portal", "a podcast hosting company", "a farm-supply marketplace", "a ticketing platform",
    "a developer-tools company", "a pet-care subscription", "a smart-home device maker", "a nonprofit donation platform",
    "an accounting tool for freelancers", "a car-rental service", "a news and media subscription",
    "an online pharmacy", "a coworking-space network", "a customer-support software vendor", "a game studio's live game",
    "a utilities billing portal", "a university's student portal", "a hotel chain's mobile app", "a wholesale ordering tool",
    "a wedding-planning marketplace", "a clinic's patient app",
]
AREAS = [
    "onboarding new users", "search and discovery", "notifications", "checkout and payments", "a mobile app redesign",
    "admin permissions", "reporting and dashboards", "an API for partners", "a referral program", "customer support tooling",
    "data import from a competitor", "pricing and packaging", "a recommendations feature", "accessibility", "offline mode",
    "a loyalty scheme", "team collaboration", "scheduling and calendars", "fraud and trust", "a self-serve cancellation flow",
    "integrations with other tools", "a first-run tutorial", "personalisation", "billing and invoices", "a community forum",
    "a marketplace for sellers", "inventory and stock", "feedback collection", "security and sign-in", "performance and speed",
]


def pick_setting(rng=random) -> str:
    return f"{rng.choice(INDUSTRIES)}, around {rng.choice(AREAS)}"


def norm_title(title) -> str:
    """Lower case, letters and digits only, no leading 'the', so 'The PDF Export Button!' matches 'pdf export button'."""
    t = re.sub(r"[^a-z0-9 ]+", " ", str(title or "").lower())
    t = re.sub(r"^(the|a|an) ", "", " ".join(t.split()))
    return t


def note(variety: dict | None) -> str:
    """The extra lines for the case prompt."""
    if not variety:
        return ""
    out = f"\n\nSet this case in {variety['setting']}. Use that setting; do not swap in a more familiar one."
    avoid = [t for t in variety.get("avoid", []) if t][:30]
    if avoid:
        out += "\nCases already exist with these titles, so write a different scenario, not a reworded one: " + "; ".join(avoid) + "."
    return out


def variety_for(store, kind: str, rng=random) -> dict:
    """A random setting plus the titles already pooled for this kind. Never raises: a store problem just means no list."""
    try:
        avoid = store.pool_titles(kind, limit=30, include_retired=True)
    except Exception:
        avoid = []
    return {"setting": pick_setting(rng), "avoid": avoid}
