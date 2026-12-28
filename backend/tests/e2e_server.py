"""The real API serving the built web app, with a scripted model and in-memory storage, for web/e2e/journey.mjs.
No keys, no login, no model calls. Run from backend/:  PM_TUTOR_WEB_DIR=... uvicorn tests.e2e_server:app"""
from pm_tutor.api import create_app
from pm_tutor.store import MemoryStore
from tests.fake_llm import FakeLLM
from tests.test_api import case_script, grade

SKILLS = ["prio.tradeoffs", "prio.evidence_weighting", "prio.effort_estimation", "prio.saying_no"]
# One journey: write the case, check it twice, grade the answer. The quote must be in the learner's answer.
llm = FakeLLM([*case_script(), grade(SKILLS, "retention beats the loud request")])
app = create_app(MemoryStore(), lambda: llm)
