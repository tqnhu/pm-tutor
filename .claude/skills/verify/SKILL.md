---
name: verify
description: Run PM Tutor locally with a stubbed model on the Firestore emulator and drive it in a browser.
---
# Verify PM Tutor

No model key or cloud data needed.

1. `cd web && npm install && npm run build`
2. Python venv with `backend/requirements.txt`.
3. Emulator (needs Java 25+: `apt-get install openjdk-25-jre-headless`, `gcloud components install cloud-firestore-emulator`):
   `PATH=/usr/lib/jvm/java-25-openjdk-amd64/bin:$PATH gcloud emulators firestore start --host-port=127.0.0.1:8799 &`
4. Env: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8799 GOOGLE_CLOUD_PROJECT=demo-verify PM_TUTOR_STORE=firestore PM_TUTOR_WEB_DIR=<repo>/web/dist`
5. A short script: `uvicorn.run(create_app(make_store(), lambda: Stub()), port=8765)`. Seed cases with `store.pool_add(...)`.
   `Stub.create(system=, messages=)` returns `{"content": [{"type": "text", "text": ...}]}`.
6. Drive with Playwright at 390x844 and 1280x860. Without login the learner id is `me`; dismiss the goal screen first.

Gotchas
- Verifier prompts start "You check"; match that before the case-writing prompts, which share words with them.
- Account deletion needs `verifier=lambda t: {"sub": t, "auth_time": time.time()}` and `delete_auth=lambda uid: None`.
- Daily caps apply locally too (`REPORT_DAILY_CAP=100` for long runs).
- Owner tools run against the emulator: `cd backend && python -m pm_tutor.reports`.
