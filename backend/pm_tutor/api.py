"""HTTP API for the web app.

  uvicorn pm_tutor.api:app --reload          # from backend/

Env: PM_TUTOR_STORE=memory|firestore (default memory), GOOGLE_CLOUD_PROJECT,
PM_TUTOR_BQ_TABLE (copy events to BigQuery), PM_TUTOR_WEB_DIR (serve the built web app),
FIREBASE_PROJECT_ID (require a Google sign-in token; the learner id in the URL must be the token's uid.
Unset means no login, for local runs).
The chat endpoint needs model credentials (GEMINI_API_KEY with LLM_BACKEND=gemini, or Vertex AI with LLM_BACKEND=gemini-vertex);
without them it answers 503 and the read-only endpoints still work.
"""
import os
import time
from datetime import date, datetime, timedelta, timezone

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from . import erase, work
from .analytics import maybe_wrap
from .jobad import JobAdError, read_ad
from .coach import CoachError, ask_coach, thread as coach_thread
from .compare import compare
from .limits import LimitError, count_call, require_any, require_new, spend, total_state
from .practice import KINDS, MAX_ATTEMPTS, POOLED_KINDS, PracticeError, ask, mock_answer, mock_finish, new_case, new_mock, new_pushback, retake, revise, submit, submit_sample
from .pool import DIFFICULTIES, FILLER, write_one
from .reports import ReportError, report, reported
from .skills import CRUNCH_DAYS, IN_SCOPE, INTERVIEW_PREFIX, SKILLS
from .tools import ToolError, wants_interview
from .tutor import TutorError, ask_tutor, clean_messages
from .store import FirestoreStore, MemoryStore, now
from .tasks import CAP, PATH as TASK_PATH, make_queue

GROUPS = {"prio": "Prioritization", "disc": "Customer discovery", "int": "Interview preparation",
          "str": "Strategy", "prd": "Writing a PRD", "crit": "Spot the flaw", "stk": "Stakeholders",
          "met": "Metrics and success", "exp": "Reading experiments"}
# Which Practice case type trains each skill group ("mock" skills are trained in Interview prep).
KIND_BY_PREFIX = {"prio": "prioritization", "disc": "interview", "int": "mock", "str": "strategy",
                  "prd": "prd", "crit": "critique", "stk": "pushback", "met": "metrics", "exp": "experiment"}


SLOTS = (*KINDS, "pushback", "mock")


def make_store():
    kind = os.environ.get("PM_TUTOR_STORE", "memory")
    if kind == "firestore":
        store = FirestoreStore(os.environ.get("GOOGLE_CLOUD_PROJECT"))
    else:
        store = MemoryStore()
    return maybe_wrap(store)


def _cap(s: str) -> str:
    return s[:1].upper() + s[1:]


def _aware(t):
    if t is None:
        return None
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def _iso(t):
    t = _aware(t)
    return t.isoformat() if t else None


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
            "kind": KIND_BY_PREFIX[sid.split(".")[0]],
            "evidence": s.get("evidence_count", 0),
            "last_practiced": _iso(s.get("last_practiced")),
            "next_review": _iso(nr) if s.get("evidence_count", 0) > 0 else None,
        })
    return rows


class ChatIn(BaseModel):
    text: str


class TutorIn(BaseModel):
    messages: list[dict]


class CoachIn(BaseModel):
    text: str
    sid: str | None = None
    draft: str = ""
    plan: str = ""


class QuestionIn(BaseModel):
    question: str


class AnswerIn(BaseModel):
    answer: str


class ReplyIn(AnswerIn):
    turn: int | None = None


class DraftIn(BaseModel):
    sid: str
    base: int = 0       # the version this draft was made on top of
    writer: str = ""    # which device, so it can recognise its own save if the reply was lost
    draft: dict
    meta: dict | None = None


class ReportIn(BaseModel):
    target: str
    reason: str
    note: str = ""
    scenario_id: str = ""     # a case in progress
    grade_id: str = ""        # or a graded answer
    include_answer: bool = True


class DeleteAccountIn(BaseModel):
    confirm: str


class TopUpIn(BaseModel):
    kind: str
    difficulty: str
    have: int


class GoalIn(BaseModel):
    role: str
    level: str = ""
    interview_date: str = ""
    company_style: str = ""
    focus: str = "interview"          # "interview" or "general"
    days: list[int] = [0, 1, 2, 3, 4]  # practice weekdays, Monday = 0
    minutes: int = 20                  # minutes a day: 10, 20 or 30
    job: dict | None = None            # job ad summary: left as it is when not sent, removed when sent as null


class JobAdIn(BaseModel):
    text: str


def firebase_verifier(project_id: str):
    """Returns verify(token) -> claims for Firebase / Identity Platform ID tokens (Google sign-in)."""
    def verify(token: str) -> dict:
        from google.auth.transport import requests as greq
        from google.oauth2 import id_token
        claims = id_token.verify_firebase_token(token, greq.Request(), audience=project_id)
        return claims
    return verify


RECENT_SIGN_IN = 300  # seconds: deleting an account needs a sign-in at most this old
GONE_HEADER = "X-Account-Deleted"  # "deleting" or "deleted"; a header, because 410 already means other things


def create_app(store=None, llm_factory=None, verifier=None, queue=None, delete_auth=None) -> FastAPI:
    app = FastAPI(title="PM tutor")

    @app.exception_handler(Exception)
    async def model_errors(request, exc):
        """Turn a failed model call into a readable message instead of a bare 500."""
        import logging
        logging.getLogger("pm_tutor").exception("unhandled error")
        text = str(exc)
        if any(k in text for k in ("RESOURCE_EXHAUSTED", "429", "402", "credits", "quota")):
            return JSONResponse({"detail": "The AI service is out of quota or credits. Try again later or check the model key."}, status_code=503)
        return JSONResponse({"detail": "Something went wrong on the server. Please try again."}, status_code=500)
    @app.exception_handler(LimitError)
    async def over_limit(request, exc):
        return JSONResponse({"detail": exc.message}, status_code=exc.status)

    project = os.environ.get("FIREBASE_PROJECT_ID")
    verifier = verifier or (firebase_verifier(project) if project else None)

    if delete_auth is None and project:
        delete_auth = erase.auth_deleter(project)

    def signed_in(lid: str, authorization: str | None) -> dict:
        """The token's claims. It must be valid and its uid must equal the learner id."""
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(401, "sign in required")
        try:
            claims = verifier(authorization[7:].strip())
            claims = claims if isinstance(claims, dict) else {"sub": claims}
            uid = claims["sub"]
        except Exception:
            raise HTTPException(401, "invalid or expired sign-in")
        if uid != lid:
            raise HTTPException(403, "not your learner")
        return claims

    def guard(lid: str, authorization: str | None = Header(None)):
        """With login on, the caller must be this learner, and the account must not be deleted or being deleted."""
        if verifier is None:
            return
        signed_in(lid, authorization)
        rec = app.state.store.deletion_get(erase.key(lid))
        if rec:
            state = "deleting" if rec["status"] == "deleting" else "deleted"
            raise HTTPException(410, "This account was deleted.", headers={GONE_HEADER: state})

    app.state.store = store or make_store()
    queue = queue or make_queue()

    def llm():
        if not hasattr(app.state, "llm"):
            try:
                from .llm import UsageLog, make_llm
                model = (llm_factory or make_llm)()
                if not isinstance(model, UsageLog):
                    model = UsageLog(model)
                model.on_call = lambda: count_call(app.state.store)
                app.state.llm = model
            except Exception as e:  # missing credentials or SDK config
                raise HTTPException(503, f"model not configured: {e}")
        return app.state.llm

    def tools_for(lid: str):
        from .tools import Tools
        return Tools(app.state.store, llm(), lid, "web")

    def goal_tools(lid: str):
        from .tools import Tools  # setting a goal needs no model, so it works without credentials
        return Tools(app.state.store, None, lid, "web")

    def tutor_for(lid: str):
        """The learner's chat, loaded from the store so any server instance can continue it."""
        from .loop import Tutor
        return Tutor.restore(llm(), app.state.store, lid)

    @app.get("/api/health")
    def health():
        return {"ok": True}

    @app.post(TASK_PATH)
    def pool_top_up(body: TopUpIn, authorization: str | None = Header(None)):
        """Write one pooled case. Only the task queue may call this; a failure answers 5xx so it retries."""
        if queue is None:
            raise HTTPException(404, "not found")
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(401, "not allowed")
        try:
            queue.verify(authorization[7:].strip())
        except Exception:
            raise HTTPException(401, "not allowed")
        if body.kind not in POOLED_KINDS or body.difficulty not in DIFFICULTIES:
            raise HTTPException(422, "unknown case type or difficulty")
        count = app.state.store.pool_count(body.kind, body.difficulty)
        if count > body.have or count >= CAP:  # already topped up, for instance by an earlier try
            return {"added": False}
        if total_state(app.state.store) != "ok":  # near the shared limit nothing new is written; a 200 stops retries
            return {"added": False}
        try:
            added = write_one(tools_for(FILLER), llm(), body.kind, body.difficulty)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)
        return {"added": bool(added)}

    @app.get("/api/learners/{lid}/skills", dependencies=[Depends(guard)])
    def skills(lid: str):
        return {"skills": skill_rows(app.state.store.get_learner(lid))}

    @app.get("/api/learners/{lid}/today", dependencies=[Depends(guard)])
    def today(lid: str):
        learner = app.state.store.get_learner(lid)
        rows = skill_rows(learner)
        has_goal = wants_interview(learner.get("goal"))
        pool = [r for r in rows if has_goal or not r["interview_only"]]
        pick = min(pool, key=lambda r: r["mastery"])
        return {"pick": pick, "due": [r for r in rows if r["due"]], "has_goal": has_goal,
                "budget": total_state(app.state.store)}

    @app.post("/api/learners/{lid}/chat", dependencies=[Depends(guard)])
    def chat(lid: str, body: ChatIn):
        require_new(app.state.store, "The tutor is paused until midnight UTC.")
        try:
            spend(app.state.store, lid, "chat")
        except LimitError as e:
            raise HTTPException(e.status, e.message)
        return {"reply": tutor_for(lid).turn(body.text)}

    @app.post("/api/learners/{lid}/tutor", dependencies=[Depends(guard)])
    def tutor_ask(lid: str, body: TutorIn):
        """Ask the tutor: one model call picks the next step. Shares the daily chat limit."""
        try:
            messages = clean_messages(body.messages)
            model = llm()
            require_new(app.state.store, "The tutor is paused until midnight UTC.")
            spend(app.state.store, lid, "chat")
        except (TutorError, LimitError) as e:
            raise HTTPException(e.status, e.message)
        learner = app.state.store.get_learner(lid)
        rows = skill_rows(learner)
        if not wants_interview(learner.get("goal")):
            rows = [r for r in rows if not r["interview_only"]]
        unfinished = [w["slot"] for w in work.listing(app.state.store, lid)]
        return ask_tutor(model, messages, rows, learner.get("goal"), unfinished)

    @app.get("/api/learners/{lid}/coach", dependencies=[Depends(guard)])
    def coach_get(lid: str, sid: str | None = None):
        try:
            return coach_thread(app.state.store, lid, sid)
        except CoachError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/coach", dependencies=[Depends(guard)])
    def coach_post(lid: str, body: CoachIn):
        require_new(app.state.store, "The coach is paused until midnight UTC.")
        try:
            return ask_coach(app.state.store, llm(), lid, body.text, body.sid, body.draft, body.plan)
        except CoachError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/case", dependencies=[Depends(guard)])
    def practice_case(lid: str, kind: str = "prioritization", personal: bool = False, ready: bool = False):
        try:
            return new_case(tools_for(lid), llm(), kind, queue, personal, ready)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/sample", dependencies=[Depends(guard)])
    def practice_sample(lid: str, body: AnswerIn):
        require_any(app.state.store, "Grading is paused until midnight UTC. Your answer is saved.")
        try:
            return submit_sample(tools_for(lid), app.state.store, lid, body.answer)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/{sid}/ask", dependencies=[Depends(guard)])
    def practice_ask(lid: str, sid: str, body: QuestionIn):
        require_any(app.state.store, "The customer interview is paused until midnight UTC. Your questions so far are saved.")
        try:
            return ask(tools_for(lid), app.state.store, lid, sid, body.question)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/{sid}/submit", dependencies=[Depends(guard)])
    def practice_submit(lid: str, sid: str, body: AnswerIn):
        require_any(app.state.store, "Grading is paused until midnight UTC. Your answer is saved.")
        try:
            return submit(tools_for(lid), app.state.store, lid, sid, body.answer)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/retake/{gid}", dependencies=[Depends(guard)])
    def practice_retake(lid: str, gid: str):
        try:
            return retake(tools_for(lid), app.state.store, lid, gid)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/practice/{sid}/revise", dependencies=[Depends(guard)])
    def practice_revise(lid: str, sid: str):
        try:
            return revise(tools_for(lid), app.state.store, lid, sid)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/grades/{gid}/model-answer", dependencies=[Depends(guard)])
    def model_answer(lid: str, gid: str):
        try:
            return compare(app.state.store, llm, lid, gid)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    def graded_sessions(lid: str, limit: int = 400) -> list[dict]:
        """Graded cases and interviews that still hold full detail, newest first, with title, scores and feedback."""
        out = []
        for gid, g in app.state.store.list_grades(lid, limit):
            sc = app.state.store.get_scenario(g.get("scenario_id")) or {}
            pub = sc.get("public", {})
            kind = sc.get("type", "")
            title = pub.get("title") or (f"Mock interview: {pub.get('kind', '').replace('_', ' ')}" if kind == "mock_interview" else "Practice session")
            out.append({"id": gid, "root": sc.get("root_scenario_id") or g.get("scenario_id"), "at": _iso(g.get("created_at")), "type": kind, "title": title, "mock_kind": pub.get("kind") if kind == "mock_interview" else None,
                        "feedback": g.get("feedback", ""), "coach_asks": sc.get("coach_asks", 0), "compared": "comparison" in g,
                        "scores": [{"skill": x["skill"], "name": _cap(SKILLS[x["skill"]].split(": ", 1)[1]),
                                    "score": x["score"], "quote": x.get("quote", ""), "reason": x.get("reason", "")}
                                   for x in g.get("scores", []) if x["skill"] in SKILLS]})
        out.sort(key=lambda r: r["at"] or "", reverse=True)
        return out

    def cases(lid: str, rows: list[dict]) -> list[dict]:
        """One entry per case. A retaken case lists every attempt (its scores) and keeps the detail of the first
        attempt and the latest few; the top-level fields are those of the newest attempt."""
        groups: dict[str, list[dict]] = {}
        for r in rows:  # newest first
            groups.setdefault(r["root"], []).append(r)
        out = []
        for root, rs in groups.items():
            latest, oldest = rs[0], rs[-1]
            att = (app.state.store.get_scenario(root) or {}).get("attempts") or [
                {"no": 1, "grade_id": oldest["id"], "at": oldest["at"], "detail": True,
                 "scores": {s["skill"]: s["score"] for s in oldest["scores"]},
                 "avg": round(sum(s["score"] for s in oldest["scores"]) / max(len(oldest["scores"]), 1), 2)}]
            no_of = {a["grade_id"]: a["no"] for a in att}
            kept = {a["grade_id"] for a in att if a.get("detail", True)}  # a pruned attempt may linger until its delete succeeds
            out.append({**latest, "attempt_no": no_of.get(latest["id"], len(att)),
                        "attempts": [{"no": a["no"], "id": a["grade_id"], "at": a.get("at"), "avg": a["avg"],
                                      "scores": a["scores"], "detail": a.get("detail", True),
                                      "revision": a.get("revision", False)} for a in att],
                        "full": [{**r, "no": no_of[r["id"]]} for r in reversed(rs) if r["id"] in kept],
                        "first_avg": att[0]["avg"], "can_retake": latest["type"] in KINDS and len(att) < MAX_ATTEMPTS,
                        "max_attempts": MAX_ATTEMPTS})
        out.sort(key=lambda r: r["at"] or "", reverse=True)
        return out

    @app.get("/api/learners/{lid}/history", dependencies=[Depends(guard)])
    def history(lid: str):
        return {"sessions": cases(lid, graded_sessions(lid))[:50]}

    @app.get("/api/learners/{lid}/activity", dependencies=[Depends(guard)])
    def activity(lid: str):
        """Every graded attempt as its date, case type and scores, for the weekly and monthly review. Unlike /history
        it is not cut to 50 cases, and it carries no answers or feedback."""
        return {"attempts": [{"at": a["at"], "type": c["type"], "first": a["no"] == 1, "scores": a["scores"]}
                             for c in cases(lid, graded_sessions(lid)) for a in c["attempts"] if a["at"]]}

    @app.get("/api/learners/{lid}/progress", dependencies=[Depends(guard)])
    def progress(lid: str):
        rows = skill_rows(app.state.store.get_learner(lid))
        now_ = datetime.now(timezone.utc)
        graded = graded_sessions(lid)
        at = [datetime.fromisoformat(r["at"]) for r in graded if r["at"]]
        practised = [r for r in rows if r["evidence"] > 0]
        mocks: dict[str, int] = {}
        first: dict[str, list] = {}
        latest: dict[str, list] = {}
        for c in cases(lid, graded):  # skills the learner has improved on cases they retook
            tries = [a for a in c["attempts"] if not a["revision"]]  # an edited answer is not a gain
            if len(tries) > 1:
                for sk, v in tries[0]["scores"].items():
                    first.setdefault(sk, []).append(v)
                for sk, v in tries[-1]["scores"].items():
                    latest.setdefault(sk, []).append(v)
        gains = sorted(({"skill": sk, "name": _cap(SKILLS[sk].split(": ", 1)[1]), "cases": len(v),
                         "first": round(sum(v) / len(v), 1), "latest": round(sum(latest[sk]) / len(latest[sk]), 1),
                         "delta": round(sum(latest[sk]) / len(latest[sk]) - sum(v) / len(v), 1)}
                        for sk, v in first.items() if sk in SKILLS and sk in latest), key=lambda g: -g["delta"])  # type: ignore[operator]
        for r in graded:
            if r["mock_kind"]:
                mocks[r["mock_kind"]] = mocks.get(r["mock_kind"], 0) + 1
        return {"skills": rows, "mocks": mocks,
                "sessions_week": sum(1 for t in at if now_ - t <= timedelta(days=7)),
                "sessions_30d": sum(1 for t in at if now_ - t <= timedelta(days=30)),
                "gains": gains,
                "due": [r for r in rows if r["due"]],
                "strongest": max(practised, key=lambda r: r["mastery"]) if practised else None}

    @app.get("/api/learners/{lid}/goal", dependencies=[Depends(guard)])
    def get_goal(lid: str):
        learner = app.state.store.get_learner(lid)
        goal = learner.get("goal")
        days = None
        if goal and goal.get("interview_date"):
            days = (date.fromisoformat(goal["interview_date"]) - datetime.now(timezone.utc).date()).days
        return {"goal": goal, "days_left": days, "crunch_days": CRUNCH_DAYS}

    @app.put("/api/learners/{lid}/goal", dependencies=[Depends(guard)])
    def put_goal(lid: str, body: GoalIn):
        job = {"job": body.job} if "job" in body.model_fields_set else {}
        try:
            goal_tools(lid)._t_set_goal(body.role, body.interview_date, body.level, body.company_style,
                                        focus=body.focus, days=body.days, minutes=body.minutes, **job)
        except ToolError as e:
            raise HTTPException(422, str(e))
        return get_goal(lid)

    @app.post("/api/learners/{lid}/goal/job-ad", dependencies=[Depends(guard)])
    def job_ad(lid: str, body: JobAdIn):
        """Read a pasted ad and return a summary to check. Saving it is a separate goal update."""
        try:
            return read_ad(llm(), app.state.store, lid, body.text)
        except JobAdError as e:
            raise HTTPException(e.status, e.message)

    @app.delete("/api/learners/{lid}/goal", dependencies=[Depends(guard)])
    def delete_goal(lid: str):
        goal_tools(lid)._t_set_goal(clear=True)
        return get_goal(lid)

    @app.post("/api/learners/{lid}/mock", dependencies=[Depends(guard)])
    def mock_start(lid: str, kind: str = "behavioral"):
        try:
            return new_mock(tools_for(lid), llm(), kind)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/mock/{sid}/answer", dependencies=[Depends(guard)])
    def mock_reply(lid: str, sid: str, body: ReplyIn):
        require_any(app.state.store, "The interviewer is paused until midnight UTC. Your answers so far are saved.")
        try:
            return mock_answer(tools_for(lid), app.state.store, lid, sid, body.answer, body.turn)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/mock/{sid}/finish", dependencies=[Depends(guard)])
    def mock_end(lid: str, sid: str):
        require_any(app.state.store, "Grading is paused until midnight UTC. Your answers are saved.")
        try:
            return mock_finish(tools_for(lid), app.state.store, lid, sid)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/pushback", dependencies=[Depends(guard)])
    def pushback_start(lid: str, personal: bool = False):
        try:
            return new_pushback(tools_for(lid), llm(), personal)
        except PracticeError as e:
            raise HTTPException(e.status, e.message)

    @app.get("/api/learners/{lid}/work", dependencies=[Depends(guard)])
    def work_list(lid: str):
        return {"items": work.listing(app.state.store, lid)}

    @app.put("/api/learners/{lid}/work/{slot}", dependencies=[Depends(guard)])
    def work_save(lid: str, slot: str, body: DraftIn):
        if slot not in SLOTS:
            raise HTTPException(404, "no such kind of work")
        try:
            return {"version": work.save(app.state.store, lid, slot, body.sid, body.base, body.draft,
                                         body.writer, body.meta)}
        except ValueError as e:
            raise HTTPException(422, str(e))
        except work.Conflict as e:
            return JSONResponse({"detail": str(e), "work": e.work}, status_code=409)

    @app.delete("/api/learners/{lid}/work/{slot}", dependencies=[Depends(guard)])
    def work_discard(lid: str, slot: str, sid: str):
        if slot not in SLOTS:
            raise HTTPException(404, "no such kind of work")
        work.clear(app.state.store, lid, sid, slot)
        return {"ok": True}

    @app.post("/api/learners/{lid}/reports", dependencies=[Depends(guard)])
    def report_add(lid: str, body: ReportIn):
        """Report a case, feedback or model answer. No model call, so it works when the daily limit is reached."""
        try:
            return report(app.state.store, lid, body.target, body.reason, body.note, body.scenario_id,
                          body.grade_id, body.include_answer)
        except ReportError as e:
            raise HTTPException(e.status, e.message)

    @app.get("/api/learners/{lid}/reports", dependencies=[Depends(guard)])
    def report_state(lid: str, scenario_id: str = "", grade_id: str = ""):
        try:
            return {"reported": reported(app.state.store, lid, scenario_id, grade_id)}
        except ReportError as e:
            raise HTTPException(e.status, e.message)

    @app.post("/api/learners/{lid}/delete-account")
    def delete_account(lid: str, body: DeleteAccountIn, authorization: str | None = Header(None)):
        """Delete everything about this learner, then their sign-in. Not behind guard(), so that a deletion
        that stopped part-way can be finished."""
        if verifier is None:
            raise HTTPException(404, "not found")
        claims = signed_in(lid, authorization)
        if time.time() - claims.get("auth_time", 0) > RECENT_SIGN_IN:
            raise HTTPException(403, "Sign in again to confirm it is you.")
        if body.confirm != "delete":
            raise HTTPException(422, "Type delete to confirm.")
        h = erase.key(lid)
        rec = app.state.store.deletion_get(h)
        if not rec or rec["status"] == "done":  # if this write fails, nothing has been deleted
            rec = {"lid": lid, "status": "deleting", "requested_at": now()}
            app.state.store.deletion_set(h, rec)
        failed = erase.run(app.state.store, delete_auth, lid)
        if erase.blocking(failed):
            raise HTTPException(500, "Deleting did not finish.", headers={GONE_HEADER: "deleting"})
        app.state.store.deletion_set(h, {**rec, "status": "erased"})
        return {"deleted": True}

    @app.post("/api/learners/{lid}/end", dependencies=[Depends(guard)])
    def end(lid: str):
        if app.state.store.load_chat(lid):
            tutor_for(lid).end(summarise=total_state(app.state.store) != "paused")
        return {"ok": True}

    # Cloud Run serves the built web app from the same container. Mounted last so /api wins.
    web = os.environ.get("PM_TUTOR_WEB_DIR")
    if web and os.path.isdir(web):
        from fastapi.staticfiles import StaticFiles
        app.mount("/", StaticFiles(directory=web, html=True), name="web")

    return app


app = create_app()
