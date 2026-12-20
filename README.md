# PM tutor

An adaptive tutor for adult learners who want to get better at product management: practice cases, feedback scored against a rubric, a skill map that schedules reviews, and interview preparation with mock interviews.

- `backend/`: Python agent loop (nine tools, a learner model, quote-validated grading) and a FastAPI app. Storage is in memory or Firestore. The model is Gemini (free API key), or Claude via Vertex AI or the Anthropic API.
- `web/`: mobile-first React app in the Butter Hatch style.
- `design/tokens.json`: the one place theme values live. See `design/DESIGN.md`. The roadmap is in `docs/ROADMAP.md`.

## Run it

```bash
# API
cd backend && python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
pytest                                   # 49 tests, no model calls
uvicorn pm_tutor.api:app --reload        # http://localhost:8000

# Web (second terminal)
cd web && npm install && npm run dev     # http://localhost:5173, proxies /api to :8000
```

The skill map and today's pick work without a model. "Start practice" calls the tutor and needs `LLM_BACKEND=gemini` with `GEMINI_API_KEY`, Vertex AI credentials (`GOOGLE_CLOUD_PROJECT`) or `ANTHROPIC_API_KEY`; without them the API answers 503 and the app says so.

## Status

| Area | State |
| --- | --- |
| Agent loop, tools, learner model, interview prep | Built; tested with a fake model (58 backend tests) |
| HTTP API: skills, today, chat, practice case/ask/submit, history, progress, goal, mock interview (start, answer, finish), end | Built and tested |
| Web (phone-width, Butter Hatch): Practice with pause/resume timer, Feedback, customer discovery, Interview prep, Mock interview, Progress, History, goal setup | Built |
| Sign-in: Google through Firebase Authentication; the API checks the token and serves only that learner | Built; on only when `FIREBASE_PROJECT_ID` is set |
| Model backends: Gemini API key, Gemini on Vertex AI, Claude on Vertex AI, Anthropic API | Built; default `gemini-3.5-flash` |
| Google Cloud: Dockerfile, `deploy/setup.sh`, `deploy/deploy.sh` (Cloud Run, Firestore, BigQuery event copy) | Written and fixed in later commits after a real deploy attempt; not re-checked in this README pass |
| Vercel demo | Static web app plus the API as one function; shared storage needs the Redis step below |
| Streak, level and points | Not stored |
| Desktop browser layout | Mockups only |

Quality of the cases, interviewer follow-ups and grading against a real model has not been measured: the tests use a scripted fake model.

## Next

1. Judge real-model output: run a set of cases, read the cases, replies and scores, and tune the prompts and rubrics.
2. Desktop browser layout with a sidebar.
3. Store streak, level and points.
4. A private-notes box on cases, and a "hint" that costs points.
5. Course uploads (Cloud Storage with Vertex AI Search) if the tutor should teach from the learner's own material.

## Deploying to Vercel (demo)

`vercel.json` builds the web app as static files and serves the FastAPI app as one Python function under `/api`.
Set these project environment variables for the tutor to talk to a model: `LLM_BACKEND=anthropic`, `ANTHROPIC_API_KEY`, `TUTOR_MODEL`.
Storage: serverless instances do not share memory, so use the Redis store. In the Vercel project, add the **Upstash Redis**
integration from the Marketplace (Storage tab). It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`; then set `PM_TUTOR_STORE=redis`
and redeploy. Without it the app falls back to the in-memory store and a case can be lost between requests.
Writes are read-modify-write, which suits one learner at a time. Use Firestore if you need concurrent writers.

## Deploying to Google Cloud (Cloud Run)

Services used: Cloud Run (API and web app in one container), Firestore (learner state), Gemini API (free tier key in Secret Manager; Claude on Vertex AI is still supported with `LLM_BACKEND=vertex`),
BigQuery (`pm_tutor.events`, learner ids hashed), Cloud Logging and Trace (automatic on Cloud Run).
No API keys: the runtime service account has only `datastore.user`, `aiplatform.user`, `bigquery.dataEditor`/`jobUser`.

```bash
gcloud auth login
PROJECT=my-project REGION=europe-west1 ./deploy/setup.sh        # once
FIREBASE_API_KEY=<web api key> PROJECT=my-project ./deploy/deploy.sh   # TUTOR_MODEL defaults to gemini-3.5-flash
```

Set `LLM_BACKEND=gemini-vertex` to call Gemini on Vertex AI with the service account instead of a key. It needs a paid (not free-trial) billing account; with a trial account Vertex answers 403.
Free-tier Gemini inputs may be used by Google to improve its products, so use a billed key before real learners rely on it. Set a billing budget alert.
Login: Google sign-in through Firebase Authentication. Set `FIREBASE_API_KEY` (and `FIREBASE_PROJECT` if the Firebase project differs from `PROJECT`) when running `deploy.sh` (steps printed by `setup.sh`);
the API then requires a valid token and only serves the learner whose uid is in it. Locally, with no `FIREBASE_PROJECT_ID`, there is no login.
Not done yet: course uploads (Cloud Storage + Vertex AI Search), the isolated code-run service
(not needed for PM cases), Secret Manager (only needed if you use an API key instead of Vertex).
`--allow-unauthenticated` stays: the app itself rejects calls without a token.
