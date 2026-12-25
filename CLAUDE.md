# Working on PM Tutor

## Procedure for each new feature

Use this for every new piece of functionality in the existing app. Extend the current screens and code; do not start a new app. Small bug fixes and wording changes do not need it unless asked.

If the request is missing the problem or the expected behaviour, ask for it first.

### 1. Design (no app code)
- Check what the app already does and design only for the gap.
- Evaluate the logic: user flow, states (empty, loading, error, resume on another device), data and API changes, edge cases, conflicts with current behaviour. Recommend one approach and name its weak point.
- Make a clickable mockup of the changed screens, phone and desktop, following `design/DESIGN.md` and `design/tokens.json`. Publish it as an artifact and give the link.
- Stop until the user replies "approved".

### 2. Build
- Build what was approved and add tests. Run the backend tests, web tests and web build.
- Update `docs/ROADMAP.md` when the feature ships.
- Create a PR and watch it. Fix CI failures and review comments.
- If it conflicts with `main`, merge `main` into the branch, resolve and retest.

### 3. Before merge
- Redeploy the PR's latest commit and give the URL to test. Vercel previews call the live Cloud Run backend (`vercel.json`), so deploy backend changes to Cloud Run as a tagged revision with no traffic. That revision still uses the real Firestore data.
- To test on Vercel, push the PR's latest commit to the `staging` branch and deploy its backend to the Cloud Run tag `test`. https://pm-tutor-git-staging-ziu4.vercel.app sends `/api` to that tag (`vercel.json`). There is one test address, so test one feature at a time. Point the `test` tag at the live revision when the backend did not change. If Vercel does not build `staging` (it can skip a commit it already built on another branch), create the deployment for `staging` through the Vercel API.
- If access or a key is missing, say what is missing and do not call it deployed.
- Do not merge until the user replies "merge". If the branch changes after their test, redeploy first.
