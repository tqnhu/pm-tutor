"""HTTP API for the web app.

  uvicorn pm_tutor.api:app --reload          # from backend/

Env: PM_TUTOR_STORE=memory|firestore|redis (default memory), GOOGLE_CLOUD_PROJECT,
PM_TUTOR_BQ_TABLE (copy events to BigQuery), PM_TUTOR_WEB_DIR (serve the built web app),
FIREBASE_PROJECT_ID (require a Google sign-in token; the learner id in the URL must be the token's uid.
Unset means no login, for local runs).
The chat endpoint needs model credentials (GEMINI_API_KEY with LLM_BACKEND=gemini, Vertex AI, or ANTHROPIC_API_KEY);
without them it answers 503 and the read-only endpoints still work.
"""
import os
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

from .analytics import maybe_wrap
from .practice import PracticeError, ask, new_case, submit
from .skills import IN_SCOPE, INTERVIEW_PREFIX, SKILLS
from .store import FirestoreStore, MemoryStore, RedisStore

GROUPS = {"prio": "Prioritization", "disc": "Customer discovery", "int": "Interview preparation"}


def make_store():
    kind = os.environ.get("PM_TUTOR_STORE", "memory")
    if kind == "firestore":
        store = FirestoreStore(os.environ.get("GOOGLE_CLOUD_PROJECT"))
    elif kind == "redis":
        store = RedisStore()
    else:
        store = MemoryStore()
    return maybe_wrap(store)


def _cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def _aware(t):
    if t is None:
        return None
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def skill_rows(learner: dict, now=None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    rows = []
    for sid in IN_SCOPE:
        s = learner["skills"][sid]
        nr = _aware(s.get("next_review"))
        rows.append({
            "id": sid,
            "name": _cap(SKILLS[sid].split(": ", 1)[1]),
            "group": GROUPS[sid.split(".")[0]],
            "mastery": round(s["mastery"] * 100),
            "due": bool(nr and nr <= now and s.get("evidence_count", 0) > 0),
            "interview_only": sid.startswith(INTERVIEW_PREFIX),
        })
    return rows


class ChatIn(BaseModel):
    text: str


class QuestionIn(BaseModel):
    question: str


class AnswerIn(BaseModel):
    answer: str


def firebase_verifier(project_id: str):
    """Returns verify(token) -> uid for Firebase / Identity Platform ID tokens (Google sign-in)."""
    def verify(token: str) -> str:
        from google.auth.transport import requests as greq
        from google.oauth2 import id_token
        claims = id_token.verify_firebase_token(token, greq.Request(), audience=project_id)
        return claims["sub"]
    return verify


def create_app(store=None, llm_factory=None, verifier=None) -> FastAPI:
    app = FastAPI(title="PM tutor")

    @app.exception_handler(Exception)
    async def model_errors(request, exc):
        """Turn a failed model call into a readable message instead of a bare 500."""
        import logging
        from fastapi.responses import JSONResponse
        logging.getLogger("pm_tutor").exception("unhandled error")
        text = str(exc)
        if any(k in text for k in ("RESOURCE_EXHAUSTED", "429", "402", "credits", "quota")):
            return JSONResponse({"detail": "The AI service is out of quota or credits. Try again later or check the model key."}, status_code=503)
        return JSONResponse({"detail": "Something went wrong on the server. Please try again."}, status_code=500)
    project = os.environ.get("FIREBASE_PROJECT_ID")
    verifier = verifier or (firebase_verifier(project) if project else None)

    def guard(lid: str, authorization: str | None = Header(None)):
        """With login on, the bearer token must be valid and its uid must equal the learner id."""
        if verifier is None:
            return
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(401, "sign in required")
        try:
            uid = verifier(authorization[7:].strip())
        except Exception:
            raise HTTPException(401, "invalid or expired sign-in")
        if uid != lid:
            raise HTTPException(403, "not your learner")

    app.state.store = store or make_store()
    app.state.tutors = {}

    def llm():
        if not hasattr(app.state, "llm"):
            try:
                app.state.llm = llm_factory() if llm_factory else __import__("pm_tutor.llm", fromlist=["make_llm"]).make_llm()
            except Exception as e:  # missing credentials or SDK config
                raise HTTPException(503, f"model not configured: {e}")
        return app.state.llm

    def tools_for(lid: str):
        from .tools import Tools
        return Tools(app.state.store, llm(), lid, "web")

    def tutor_for(lid: str):
        if lid not in app.state.tutors:
            from .loop import Tutor
            app.state.tutors[lid] = Tutor(llm(), app.state.store, lid)
        return app.state.tutors[lid]

    @app.get("/api/health")
    def health():
        return {"ok": True}

    @app.get("/api/learners/{lid}/skills", dependencies=[Depends(guard)])
    def skills(lid: str):
        return {"skills": skill_rows(app.state.store.get_learner(lid))}

    @app.get("/api/learners/{lid}/today", dependencies=[Depends(guard)])
    def today(lid: str):
        learner = app.state.store.get_learner(lid)
        rows = skill_rows(learner)
        has_goal = bool(learner.get("goal"))
        pool = [r for r in rows if has_goal or not r["interview_only"]]
        pick = min(pool, key=lambda r: r["mastery"])
        return {"pick": pick, "due": [r for r in rows if r["due"]], "has_goal": has_goal}

    @app.post("/api/learners/{lid}/chat", dependencies=[Depends(guard)])
    def chat(lid: str, body: ChatIn):
        return {"reply": tutor_for(lid).turn(body.text)}

    @app.post("/api/learners/{lid}/practice/case", dependencies=[Depends(guard)])
    def practice_case(lid: str, kind: str = "prioritization"):
        try:
            return new_case(tools_for(lid), llm(), kind)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/{sid}/ask", dependencies=[Depends(guard)])
    def practice_ask(lid: str, sid: str, body: QuestionIn):
        try:
            return ask(tools_for(lid), app.state.store, lid, sid, body.question)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/{sid}/submit", dependencies=[Depends(guard)])
    def practice_submit(lid: str, sid: str, body: AnswerIn):
        try:
            return submit(tools_for(lid), app.state.store, lid, sid, body.answer)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/end", dependencies=[Depends(guard)])
    def end(lid: str):
        t = app.state.tutors.pop(lid, None)
        if t:
            t.end()
        return {"ok": True}

    # Cloud Run serves the built web app from the same container. Mounted last so /api wins.
    web = os.environ.get("PM_TUTOR_WEB_DIR")
    if web and os.path.isdir(web):
        from fastapi.staticfiles import StaticFiles
        app.mount("/", StaticFiles(directory=web, html=True), name="web")

    return app


app = create_app()
