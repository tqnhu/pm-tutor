# PM tutor

An adaptive tutor for adult learners who want to get better at product management: practice cases, feedback scored against a rubric, a skill map that schedules reviews, and interview preparation with mock interviews.

- `backend/`: Python agent loop (nine tools, a learner model, quote-validated grading) and a FastAPI app. Firestore is the main store; an in-memory store serves local runs. The model is Gemini, through a free API key or Vertex AI.
- `web/`: React app in the Butter Hatch style, with separate phone and desktop layouts.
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

## Run it

```bash
# API
cd backend && python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
pytest                                   # 185 tests, no model calls
pip install ruff mypy && ruff check . && mypy pm_tutor evals   # linters, as in CI
# With the store tests on Firestore too, with the emulator running: firebase emulators:start --only firestore --project demo-test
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
| HTTP API: skills, today, chat, practice case/ask/submit, history, activity, progress, goal, ask the tutor, mock interview (start, answer, finish), end | Built and tested |
| Web (phone and desktop, Butter Hatch): Today, Practice with pause/resume timer, Feedback, customer discovery, Interview prep, Mock interview, Progress, History, weekly and monthly review, goal setup, revising a written answer from its feedback, comparing with a model answer | Built |
| Sync between devices: unfinished cases, drafts, timer, mock interviews | Live; storage tests run on the Firestore emulator |
| Automated tests | 185 backend (more with the Firestore emulator), 198 web; CI runs without the emulator |
| Sign-in: Google through Firebase Authentication; the API checks the token and serves only that learner | Built; on only when `FIREBASE_PROJECT_ID` is set |
| Model backends: Gemini API key, Gemini on Vertex AI | Built; default `gemini-3.5-flash` |
| Google Cloud: Cloud Run, Firestore, BigQuery event copy | Deployed; the one backend and database |
| Vercel | Deployed: web app only, `/api` forwarded to Cloud Run |
| Streak, level and points | Not stored |
| Desktop browser layout: from 900px wide, a sidebar and two-column screens | Built |

Quality of the cases, interviewer follow-ups and grading against a real model has not been measured: the tests use a scripted fake model.

## Next

The full ranked list is in [`docs/ROADMAP.md`](docs/ROADMAP.md).

1. Judge real-model output: run a set of cases, read the cases, replies and scores, and tune the prompts and rubrics.
2. Set a billing budget alert and use a billed key.
3. "Challenge this score": disagree, and the tutor re-grades with your argument.
4. Stop chat overwrites between instances: check the version when saving.
5. Answer bank and timed mock: save your best answers, with an optional time limit per answer.

## Reports from learners

A learner can report a case, its feedback or a model answer. A report that says a case is broken or offensive takes it out of the shared pool. Read and decide on reports with your own Google Cloud login:

```bash
cd backend
export GOOGLE_CLOUD_PROJECT=your-project
python -m pm_tutor.reports              # open reports (--all for every one)
python -m pm_tutor.reports show ID      # the case, answer key, note and answer
python -m pm_tutor.reports keep ID      # fine: back in the pool, and reports will not pull it again
python -m pm_tutor.reports remove ID    # bad: out of the pool for good
```

Each report writes a log line containing `content_report`, which a log-based alert in Cloud Logging can email you about. `REPORT_DAILY_CAP` (5 per learner) and `PULL_DAILY_CAP` (10 cases pulled per day in all) limit abuse.

## Deleting an account

A signed-in learner can delete their account from the account menu. It removes their Firestore data (cases, grades, drafts, chats and reports), their BigQuery rows and their Firebase sign-in, at once. Made-up cases in the shared pool stay. Server logs that hold the account id age out on their own.

The API first writes `deletions/{hashed id}` and refuses that account from then on. The daily pool job finishes anything left over (a failed step, a late write, BigQuery rows too new to delete) and forgets the record 30 days later. To run that by hand:

```bash
cd backend
PM_TUTOR_STORE=firestore GOOGLE_CLOUD_PROJECT=... FIREBASE_PROJECT_ID=... PM_TUTOR_BQ_TABLE=... python -m pm_tutor.erase
```

The runtime service account needs `firebaseauth.users.delete` on the Firebase project; `setup.sh` grants it. A Cloud Run revision without this feature does not refuse deleted accounts, so remove old revision tags when you deploy it.

## Deploying to Google Cloud (Cloud Run)

Services used: Cloud Run (API and web app in one container), Firestore (learner state), Gemini API (free tier key in Secret Manager),
BigQuery (`pm_tutor.events`, learner ids hashed), Cloud Logging and Trace (automatic on Cloud Run).
No API keys: the runtime service account has only `datastore.user`, `aiplatform.user`, `bigquery.dataEditor`/`jobUser`, and on the Firebase project the right to delete a sign-in.

```bash
gcloud auth login
PROJECT=my-project REGION=europe-west1 ./deploy/setup.sh        # once
FIREBASE_API_KEY=<web api key> PROJECT=my-project ./deploy/deploy.sh   # TUTOR_MODEL defaults to gemini-3.5-flash; set it to keep another model
```

**Check the page after deploying:** `cd web && npm install && npx playwright install chromium && npm run test:page -- <site url>` fails on a blank page or a wrong Firebase key. The build also refuses a wrong key.

**End-to-end test:** `cd web && npm run test:e2e` answers a written case, interviews a customer, and carries a draft to a second device, on desktop and phone sizes, with the real server, a scripted model and no login (needs the backend's Python packages; CI runs it).

**Case pool.** `deploy.sh` also sets up a daily fill (a Cloud Run job started by Cloud Scheduler; change the time with `POOL_SCHEDULE`, in UTC) and points the app at the Cloud Tasks queue that writes one more case when a learner runs short. Re-run `setup.sh` once before this first deploy: it enables both services and creates the queue. The app queues nothing unless `PM_TUTOR_TASKS_QUEUE`, `PM_TUTOR_TASKS_URL` and `PM_TUTOR_TASKS_SA` are set. Both use model quota.

Set `LLM_BACKEND=gemini-vertex` to call Gemini on Vertex AI with the service account instead of a key. It needs a paid (not free-trial) billing account; with a trial account Vertex answers 403.
Free-tier Gemini inputs may be used by Google to improve its products, so use a billed key before real learners rely on it. Set a billing budget alert.
Login: Google sign-in through Firebase Authentication. Set `FIREBASE_API_KEY` (and `FIREBASE_PROJECT` if the Firebase project differs from `PROJECT`) when running `deploy.sh` (steps printed by `setup.sh`);
the API then requires a valid token and only serves the learner whose uid is in it. Locally, with no `FIREBASE_PROJECT_ID`, there is no login.
Not done yet: course uploads (Cloud Storage + Vertex AI Search), the isolated code-run service
(not needed for PM cases), Secret Manager (only needed if you use an API key instead of Vertex).
`--allow-unauthenticated` stays: the app itself rejects calls without a token.

### Daily limits

Each learner has daily caps: `CASE_DAILY_CAP` (10 newly written cases, mock and pushback starts included), `CHAT_DAILY_CAP` (60), `COACH_DAILY_CAP` (20), `COMPARE_DAILY_CAP` (10 model answers) and `JOBAD_DAILY_CAP` (5 job ad reads). A case written for a learner's job ad counts as a new case.
`TOTAL_DAILY_CAP` (500) bounds model calls by all learners together. From 80% of it nothing new starts; grading and conversations in progress continue until 100%.
It resets at midnight UTC and counts calls, not money, so keep the billing budget alert. The daily pool fill job is not counted. `deploy.sh` passes `TOTAL_DAILY_CAP` through.
For an email when a threshold is reached, add a log-based alert in Cloud Logging on the text `model_limit level=`.

## Vercel (second address)

`vercel.json` builds the web app as static files and forwards `/api/*` to the Cloud Run service. Vercel runs no backend and holds no data.
It needs only the three `VITE_FIREBASE_*` variables, for the same Firebase project as Cloud Run. The Vercel domain must be listed under
Firebase > Authentication > Settings > Authorized domains. Preview deployments forward to the same production backend and data.
If the Cloud Run URL changes, change it in `vercel.json`.

**Order matters:** redeploy Cloud Run before merging web changes to `main`. Vercel publishes on push, and a new web app may call endpoints an old backend does not have.
