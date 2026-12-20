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

## Roadmap (upcoming, in priority order)

Each item says why it sits where it does.

1. **Try the new work with real learners and the real model.** Run one of each new case type, the sample case after a real Google sign-in, and a chat reload against Firestore. Tune the case-writing and grading prompts from what comes back. Nothing below is worth building on prompts nobody has read.
2. **Billing budget alert, and move off the free Gemini key before real learners rely on it.** Free-tier inputs may be used by Google, and the key can run out without warning.
3. **Challenge this score.** Disagree with a score and the tutor re-grades with your argument. Small to build, and it builds trust in every score.
4. **Before/after answers.** Rewrite an answer and see the score change. This is where the learning loop shows.
5. **Metrics and success cases.** The biggest gap in case types. Strategy cases exist, metrics only as a mock interview kind.
6. **Company-style mocks.** The goal already stores a company style; mocks only use role and level.
7. **Weekly review.** A short summary of what improved and what is due.
8. **Experiment and data reading.** Needs fixed data sets so grading stays consistent, so it is larger.
9. **Answer bank and timed mock.** Save your best answers per question type; optional time limit per mock answer.
10. **Reminders and streaks, then export history.** Reminders need email or push, so they come late.

Known limits worth fixing when they matter: two instances saving the same learner's chat at the same moment can overwrite each other, and the chat tutor only picks prioritization, discovery and interview skills (the newer case types have their own screens).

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
