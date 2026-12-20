# PM tutor

An adaptive tutor for adult learners who want to get better at product management: practice cases, feedback scored against a rubric, a skill map that schedules reviews, and interview preparation with mock interviews.

- `backend/`: Python agent loop (nine tools, a learner model, quote-validated grading) and a FastAPI app. Storage is in memory or Firestore. The model is Gemini (free API key), or Claude via Vertex AI or the Anthropic API.
- `web/`: mobile-first React app in the Butter Hatch style.
- `design/tokens.json`: the one place theme values live. See `DESIGN.md`.

## Run it

```bash
# API
cd backend && python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
pytest                                   # 76 tests, no model calls
uvicorn pm_tutor.api:app --reload        # http://localhost:8000

# Web (second terminal)
cd web && npm install && npm run dev     # http://localhost:5173, proxies /api to :8000
cd web && npm test                       # 71 tests
```

The skill map, progress, history and goal work without a model. Writing and grading cases calls the tutor and needs `LLM_BACKEND=gemini` with `GEMINI_API_KEY`, Vertex AI credentials (`GOOGLE_CLOUD_PROJECT`) or `ANTHROPIC_API_KEY`; without them the API answers 503 and the app says so.

## Status

| Area | State |
| --- | --- |
| Agent loop, tools, learner model, quote-validated grading | Built, tested with a fake model |
| Sign-in (Firebase Google), Firestore and Redis stores, chat state kept in the store so Cloud Run can run 3 instances | Built; Firestore chat save/restore not yet run against a real Firestore |
| Practice: prioritization, customer interview | Built and used live, with a pause/resume timer and drafts saved on the device |
| Practice: strategy, write a PRD (four boxes), spot the flaw, stakeholder pushback | Built and tested with a fake model; not yet tried with the real model |
| Interview prep: goal, adaptive countdown plan, four kinds of mock interview, readiness | Built; mock interviews used live |
| Progress (mastery, due reviews), History (scores with the quoted words), sample case on the sign-in page | Built |
| Web tests (Vitest) and backend tests | 71 and 76, all passing |
| Deployed | Cloud Run (main home) and Vercel (demo), both on the latest code |
| Streak, level and points | Designed, not stored |

## Roadmap

The upcoming work lives in [`docs/roadmap/`](docs/roadmap/README.md), one priority order across two lists:
[functional](docs/roadmap/functional.md) (what a learner can do) and [technical](docs/roadmap/technical.md) (verification, cost, data, tests, delivery).
Next up: try the new case types with the real model (T1), set a billing budget alert (T2), then "challenge this score" (F1).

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
