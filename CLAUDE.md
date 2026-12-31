# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

PM Tutor is a product-management practice app: a FastAPI backend (`backend/`) with Gemini as the model and Firestore as the store, and a React/Vite web app (`web/`).

## Commands

Backend, from `backend/`:

```bash
python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt ruff==0.17.8 mypy==2.5.0
ruff check . && mypy pm_tutor evals
pytest                                     # scripted model, no keys
pytest tests/test_retake.py -k revision    # one file, tests matching a name
uvicorn pm_tutor.api:app --reload          # :8000, in-memory store, no login
```

Web, from `web/`:

```bash
npm install
npm run dev                                # :5173, proxies /api to :8000
npm run lint && npm test && npm run build  # the build includes the type check
npx vitest run src/__tests__/Sync.test.tsx -t "part of a test name"
npm run test:e2e                           # real server, scripted model; needs the backend packages and `npx playwright install chromium`
```

Keep the pinned linter versions in step with `.github/workflows/ci.yml`.

- Firestore store tests run only with `FIRESTORE_EMULATOR_HOST` set, and CI does not set it. Run them after changing `store.py`.
- To try a change by using it, follow `.claude/skills/verify/SKILL.md`.
- Real-model checks cost quota: `python -m evals.run` from `backend/` (see `docs/TRIAL.md`).

## Architecture

**One backend, two front doors.** The `Dockerfile` puts the built web app and the API in one Cloud Run service. Vercel serves the same web app as static files and forwards `/api` to that service (`vercel.json`). Firestore is the reference copy of all learner data; BigQuery gets an event copy with hashed ids. Merging to `main` publishes the web app on Vercel at once but does not deploy Cloud Run, so the live backend must already have any endpoint the new web app calls.

**The model writes, code decides.** `tools.py` holds the tutor's tools: code picks the activity and updates mastery, while separate model calls verify cases, role-play and grade. A case must pass verification before it is shown, and every score must quote the learner's own words. The answer key stays private until the learner submits. Rubrics, skills and the mastery rule are in `skills.py`.

**Several ways into the same tools:**
- `practice.py`: the web Practice and mock screens, in a fixed order with no agent loop.
- `loop.py`: the chat agent loop (also the CLI, `python -m pm_tutor.main`).
- `coach.py`, `tutor.py`, `compare.py`, `jobad.py`: one-call helpers, each built so the answer key cannot reach the learner too early.

`llm.py` returns responses in the Messages API shape, so tests swap in `tests/fake_llm.py`, a list of scripted replies that fails when a test makes more model calls than scripted. A new or removed model call usually means updating scripts.

**Store.** `store.py` has `MemoryStore` and `FirestoreStore` with the same methods; change both. Up to three Cloud Run instances serve one learner, so anything that must happen once or stay under a cap goes through a store claim, transaction or counter, not process memory (`test_concurrency.py`).

**Cost limits.** New model-backed endpoints need the per-learner and shared daily checks in `limits.py`. Cases from the shared pool (`pool.py`, topped up by `tasks.py`, varied by `variety.py`) cost no model call.

**Account deletion.** New learner data must be removed by `erase.py` too.

**Web.** Screen data and state live once in `web/src/screens/`; only the arrangement differs, in `layout/phone/` and `layout/desktop/`, switching at 900px. Phone and desktop CSS stay in their own files, and `base.css` has no width queries (a test checks this). Theme values come from `design/tokens.json`; `src/theme.css` is generated from it, so do not edit it. Unfinished work syncs between devices through versioned saves: localStorage is what screens read and write (`sync.ts`), and the server refuses a save made on an old version (`work.py`).

**Lessons** are static data in `web/src/lessons/lessons.json`. Backend tests require exactly one lesson per skill in `skills.py`, with matching names.

`README.md` covers deployment, environment variables, daily limits, learner reports and account deletion. `docs/design.md` is a snapshot that can be out of date; trust the code.

## Procedure for each new feature

Use this for every new piece of functionality in the existing app. Extend the current screens and code; do not start a new app. Small bug fixes and wording changes do not need it unless asked.

If the request is missing the problem or the expected behaviour, ask for it first.

### 1. Design (no app code)
- Check what the app already does and design only for the gap.
- Evaluate the logic: user flow, states (empty, loading, error, resume on another device), data and API changes, edge cases, conflicts with current behaviour. Recommend one approach and name its weak point.
- Make a clickable mockup of the changed screens, phone and desktop, following `design/DESIGN.md` and `design/tokens.json`. Publish it as an artifact and give the link.
- Stop until the user replies "approved".

### 2. Build
- Build what was approved and add tests. Run the linters, backend tests, web tests and web build.
- Update `docs/ROADMAP.md` when the feature ships.
- Create a PR and watch it. Fix CI failures and review comments.
- If it conflicts with `main`, merge `main` into the branch, resolve and retest.

### 3. Before merge
- Redeploy the PR's latest commit and give the URL to test. Vercel previews call the live Cloud Run backend (`vercel.json`), so deploy backend changes to Cloud Run as a tagged revision with no traffic. That revision still uses the real Firestore data.
- To test on Vercel, push the PR's latest commit to the `staging` branch and deploy its backend to the Cloud Run tag `test`. https://pm-tutor-git-staging-ziu4.vercel.app sends `/api` to that tag (`vercel.json`). There is one test address, so test one feature at a time. Point the `test` tag at the live revision when the backend did not change. If Vercel does not build `staging` (it can skip a commit it already built on another branch), create the deployment for `staging` through the Vercel API.
- If access or a key is missing, say what is missing and do not call it deployed.
- Do not merge until the user replies "merge". If the branch changes after their test, redeploy first.
- After "merge", if the web app needs backend changes, promote the backend to live on Cloud Run first, then merge.
