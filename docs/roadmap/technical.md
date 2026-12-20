# Technical roadmap

What keeps it safe, correct and affordable. Ranks are the same as in the [overall list](README.md).

## Upcoming

### T1 · Try the new work with the real model and a real sign-in (rank 1, Not started)
Run one of each new case type (strategy, PRD, spot the flaw, pushback), the sample case after a real Google sign-in, and a chat reload against Firestore. Read what comes back and tune the case-writing, verification and grading prompts. Everything else is built on prompts nobody has read with the real model yet. Nothing here has been run live except the two original case types and the mock interviews.

### T2 · Billing budget alert; leave the free Gemini key (rank 2, Not started)
Set a billing budget alert on the Google Cloud project. Free-tier inputs may be used by Google to improve its products, and the key can run out with no warning (it did once, as a 402). Move to a billed key before real learners rely on it. Check consumption in AI Studio.

### T3 · Run the web tests in CI (rank 6, Not started)
`.github/workflows/ci.yml` runs the backend tests and `npm run build`, but not `npm test`. The 71 web tests only run by hand. One line to add.

### T4 · Test the Firestore chat save and restore (rank 8, Not started)
`save_chat`, `load_chat` and `delete_chat` are tested for the memory and Redis stores only. Firestore has no fake and has not been run. Use the Firestore emulator or a fake client.

### T5 · Stop two instances overwriting the same learner's chat (rank 11, Not started)
Cloud Run now allows 3 instances and chat state lives in the store. Two requests for the same learner at the same moment can each load the same state and the later save wins. Add a version check or a transaction on save. Low risk while there is one learner per session, which is the case today.

### T6 · Let the chat tutor run the newer case types (rank 13, Not started)
The chat tutor only picks prioritization, discovery and interview skills, because the newer types have their own screens and the tutor has no tool to run them. Either add tools for them or leave chat as it is. Do this only if the chat becomes a main way to practise.

### Also worth knowing
- The Redis store (used on Vercel) does read-modify-write, which suits one learner at a time. Use Firestore for concurrent writers.
- `deploy.sh` allows 3 instances; set `MAX_INSTANCES` to change it.
- gcloud sign-in on the working machine should be revoked when a deploy is finished (`gcloud auth revoke --all`).

## Done

| Area | Notes |
| --- | --- |
| Sign-in, stores, deployment | Firebase Google sign-in; Firestore and Redis stores; Cloud Run (main home) and Vercel (demo) on the latest code |
| Chat state kept in the store | Any instance can continue a conversation; failed turns save nothing; long chats trimmed safely |
| Readable model errors | Quota and credit failures show a plain message instead of a bare 500; the web app shows the server's own text |
| Tests | 76 backend, 71 web (Vitest and Testing Library) |
