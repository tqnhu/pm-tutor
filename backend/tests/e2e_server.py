"""The real API serving the built web app, with a scripted model and in-memory storage, for web/e2e/journey.mjs.
No keys, no login, no model calls. Run from backend/:
    PM_TUTOR_WEB_DIR=... E2E_SCRIPT=written|interview uvicorn tests.e2e_server:app"""
import os

from pm_tutor.api import create_app
from pm_tutor.store import MemoryStore
from tests.fake_llm import FakeLLM, text
from tests.test_api import case_script, grade, interview_script

# The model's replies in the order one journey asks for them. A graded quote must be something the learner wrote.
SCRIPTS = {
    "written": lambda: [
        *case_script(),
        grade(["prio.tradeoffs", "prio.evidence_weighting", "prio.effort_estimation", "prio.saying_no"],
              "retention beats the loud request"),
    ],
    "interview": lambda: [
        *interview_script(),
        text("We lost two renewals in March."),
        grade(["disc.open_questions", "disc.avoid_leading", "disc.follow_up", "disc.problem_vs_solution"],
              "Tell me about the last renewal."),
    ],
}
llm = FakeLLM(SCRIPTS[os.environ.get("E2E_SCRIPT", "written")]())
app = create_app(MemoryStore(), lambda: llm)
