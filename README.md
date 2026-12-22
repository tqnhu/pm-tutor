# PM tutor

An adaptive tutor for adult learners who want to get better at product management: practice cases, feedback scored against a rubric, a skill map that schedules reviews, and interview preparation with mock interviews.

- `backend/`: Python agent loop (nine tools, a learner model, quote-validated grading) and a FastAPI app. Firestore is the main store; an in-memory store serves local runs. The model is Gemini, through a free API key or Vertex AI.
- `web/`: mobile-first React app in the Butter Hatch style.
- [Architecture](#architecture): one backend on Cloud Run, one database in Firestore.
- `design/tokens.json`: the one place theme values live. See `design/DESIGN.md`. The roadmap is in `docs/ROADMAP.md`.

## Architecture

```
Phone or laptop browser
  |- Cloud Run URL ------------------> web app + FastAPI --> Firestore   (learner data, the reference copy)
  |- Vercel URL: web app                     ^           --> Gemini
  |             /api/* (forwarded) ----------+           --> BigQuery    (event copy, ids hashed)
```

- **Firestore is the reference copy** of everything about a learner: skills, goal, grades, cases, chats, the case pool and unfinished work. The browser's local storage is only an offline cache of the case in progress.
- **One backend.** Cloud Run runs the API. Vercel serves the same web app and forwards `/api` to Cloud Run (`vercel.json`), so both addresses show the same data. Sign-in uses one Firebase project, so an account is the same learner on both.
- **Sync between devices.** An unfinished case, its draft and timer, and a half-typed interview reply follow the learner. Each save names the version it was made on, so a device that fell behind cannot overwrite newer work. Details: [`docs/design.md`](docs/design.md).
- The Redis store (`PM_TUTOR_STORE=redis`) is still in the code and tested, but no deployment uses it.

## Run it

```bash
# API
cd backend && python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
pytest                                   # 143 tests, no model calls
# The same tests on Firestore too (171), with the emulator running: firebase emulators:start --only firestore --project demo-test
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 pytest
uvicorn pm_tutor.api:app --reload        # http://localhost:8000

# Web (second terminal)
cd web && npm install && npm run dev     # http://localhost:5173, proxies /api to :8000
```

The skill map and today's pick work without a model. "Start practice" calls the tutor and needs `LLM_BACKEND=gemini` with `GEMINI_API_KEY`, or `LLM_BACKEND=gemini-vertex` with Vertex AI credentials (`GOOGLE_CLOUD_PROJECT`); without them the API answers 503 and the app says so.

## Status

| Area | State |
| --- | --- |
| Agent loop, tools, learner model, interview prep | Built; tested with a fake model |
| HTTP API: skills, today, chat, practice case/ask/submit, history, progress, goal, mock interview (start, answer, finish), end | Built and tested |
| Web (phone-width, Butter Hatch): Practice with pause/resume timer, Feedback, customer discovery, Interview prep, Mock interview, Progress, History, goal setup | Built |
| Sync between devices: unfinished cases, drafts, timer, mock interviews | Built and tested (two browsers on Redis; storage tests on the Firestore emulator); **not deployed yet** |
| Automated tests | 143 backend (171 with the Firestore emulator), 139 web; CI runs without the emulator |
| Sign-in: Google through Firebase Authentication; the API checks the token and serves only that learner | Built; on only when `FIREBASE_PROJECT_ID` is set |
| Model backends: Gemini API key, Gemini on Vertex AI | Built; default `gemini-3.5-flash` |
| Google Cloud: Cloud Run, Firestore, BigQuery event copy | Deployed and the main home; runs the version before sync until redeployed |
| Vercel | Web app only, `/api` forwarded to Cloud Run; takes effect when this reaches `main`. The live site still has its own Redis data until then |
| Streak, level and points | Not stored |
| Desktop browser layout | Mockups only |

Quality of the cases, interviewer follow-ups and grading against a real model has not been measured: the tests use a scripted fake model.

## Next

The full ranked list is in [`docs/ROADMAP.md`](docs/ROADMAP.md).

1. Deploy device sync and the one-database setup: redeploy Cloud Run, then merge to `main`.
2. Judge real-model output: run a set of cases, read the cases, replies and scores, and tune the prompts and rubrics.
3. Set a billing budget alert and use a billed key.
4. "Challenge this score": disagree, and the tutor re-grades with your argument.
5. Before and after answers: rewrite an answer and see the score change.

## Deploying to Google Cloud (Cloud Run)

Services used: Cloud Run (API and web app in one container), Firestore (learner state), Gemini API (free tier key in Secret Manager),
BigQuery (`pm_tutor.events`, learner ids hashed), Cloud Logging and Trace (automatic on Cloud Run).
No API keys: the runtime service account has only `datastore.user`, `aiplatform.user`, `bigquery.dataEditor`/`jobUser`.

```bash
gcloud auth login
PROJECT=my-project REGION=europe-west1 ./deploy/setup.sh        # once
FIREBASE_API_KEY=<web api key> PROJECT=my-project ./deploy/deploy.sh   # TUTOR_MODEL defaults to gemini-3.5-flash; set it to keep another model
```

Set `LLM_BACKEND=gemini-vertex` to call Gemini on Vertex AI with the service account instead of a key. It needs a paid (not free-trial) billing account; with a trial account Vertex answers 403.
Free-tier Gemini inputs may be used by Google to improve its products, so use a billed key before real learners rely on it. Set a billing budget alert.
Login: Google sign-in through Firebase Authentication. Set `FIREBASE_API_KEY` (and `FIREBASE_PROJECT` if the Firebase project differs from `PROJECT`) when running `deploy.sh` (steps printed by `setup.sh`);
the API then requires a valid token and only serves the learner whose uid is in it. Locally, with no `FIREBASE_PROJECT_ID`, there is no login.
Not done yet: course uploads (Cloud Storage + Vertex AI Search), the isolated code-run service
(not needed for PM cases), Secret Manager (only needed if you use an API key instead of Vertex).
`--allow-unauthenticated` stays: the app itself rejects calls without a token.

## Vercel (second address)

`vercel.json` builds the web app as static files and forwards `/api/*` to the Cloud Run service. Vercel runs no backend and holds no data.
It needs only the three `VITE_FIREBASE_*` variables, for the same Firebase project as Cloud Run. The Vercel domain must be listed under
Firebase > Authentication > Settings > Authorized domains. Preview deployments forward to the same production backend and data.
If the Cloud Run URL changes, change it in `vercel.json`.

**Order matters:** redeploy Cloud Run before merging web changes to `main`. Vercel publishes on push, and a new web app may call endpoints an old backend does not have.

Learner data written by the earlier Vercel backend is still in its Upstash Redis store. It is not copied to Firestore, so it does not appear in History or Progress.
