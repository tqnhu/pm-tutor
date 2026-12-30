---
name: verify
description: Run PM Tutor locally (real API and web app on the Firestore emulator) to check a change by using it.
---

# Running PM Tutor to verify a change

No Google account or model key is needed. Never point this at the live Firestore.

1. Emulator (needs Java 25+: `apt-get install openjdk-25-jre-headless`, then put it first on PATH;
   `gcloud components install cloud-firestore-emulator`):
   `gcloud emulators firestore start --host-port=127.0.0.1:8799`
2. Web build: `cd web && npm run tokens && npx vite build --config <temp config>` with `outDir` outside the repo and a
   Vite plugin whose `load()` replaces `src/auth.ts` with a stand-in that keeps the session in localStorage.
3. API, from a small script outside the repo:
   `create_app(verifier=..., delete_auth=..., llm_factory=...)` under uvicorn, with `FIRESTORE_EMULATOR_HOST`,
   `PM_TUTOR_STORE=firestore`, `GOOGLE_CLOUD_PROJECT=demo-test`, `PM_TUTOR_WEB_DIR=<dist>`, `PYTHONPATH=backend`.
   The verifier returns `{"sub": token, "auth_time": ...}`.
4. Drive with Playwright, one browser context per device.

Without a model: seed `FirestoreStore("demo-test").pool_add(...)` for each difficulty; a learner can then open a case,
save a draft and report it through the UI. Grading does not work.

On a phone-sized screen the account button and tab bar are hidden while a case is open: reload to get to Today.

## With a stub model (grading, model answers, pushback)

Pass `llm_factory=lambda: Stub()`, where `Stub.create(system=, messages=)` returns
`{"content": [{"type": "text", "text": ...}]}`. Pick the reply from the system prompt:

- Grading (the prompt asks for `"scores"`): one score per skill listed in the rubric, each with a quote copied from the
  learner's answer.
- Model answer (the prompt mentions a "strong answer"): `{"model_answer": ..., "differences": []}`.
- Quality checks start "You check": reply `{"verified": true}`. Match these before the case-writing prompts, which
  share words with them.

Daily caps apply locally too; set `REPORT_DAILY_CAP=100` for a long run. The owner tool for reports runs against the
emulator: `cd backend && python -m pm_tutor.reports`.
