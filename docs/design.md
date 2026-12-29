# Adaptive PM tutor: design and starter loop

Dec 19, 2026 · updated Dec 23, 2026 · @Nhu

## Scope

The tutor teaches product management through scenario practice that adapts to each learner. Eight kinds of practice exist today: prioritization, customer interview, strategy, PRD, spot-the-flaw (critique), metrics and success cases, reading an experiment, and stakeholder pushback, plus mock job interviews for learners with an interview goal.

Each learner message starts one pass of an agent loop: the model reads the learner’s state, picks an activity, generates or grades a scenario, updates the learner model, then replies. A verifier re-solves every generated scenario before the learner sees it.

- **Built:** the seven practice kinds and mock interviews, a command-line interface, a React web app (phone and desktop layouts) and HTTP API, Google sign-in, retakes of past cases, a shared case pool, Firestore as the main store (an in-memory store serves local runs), sync of unfinished work between devices, Gemini for model calls (API key by default, Vertex AI optional).
- **Not built:** connectors to real company data, course uploads.
- **Proposed success test:** after 20 sessions, you judge the feedback useful on real work, and the automated grader lands within 1 point (on a 5-point scale) of your own scores on a set of 20 answers.

## Skill map

The learner model tracks 27 sub-skills in eight areas, each small enough to practice in one scenario. All eight are active; the ids and labels live in `backend/pm_tutor/skills.py`.

| Skill area | Sub-skills (ids used in the code) | Practiced in |
| --- | --- | --- |
| Prioritization | `prio.tradeoffs`, `prio.evidence_weighting`, `prio.effort_estimation`, `prio.saying_no` | Prioritization case |
| Customer discovery | `disc.open_questions`, `disc.avoid_leading`, `disc.follow_up`, `disc.problem_vs_solution` | Customer interview |
| Interview preparation | `int.story_structure`, `int.specifics`, `int.product_sense`, `int.holding_under_pushback` | Mock interview, only with an interview goal |
| Strategy | `str.recommendation`, `str.assumptions`, `str.what_not` | Strategy case |
| PRD writing | `prd.problem_first`, `prd.non_goals`, `prd.success_measure` | PRD case |
| Critique | `crit.finds_flaws`, `crit.explains_impact`, `crit.proposes_fix` | Spot-the-flaw case |
| Stakeholders | `stk.listens_first`, `stk.holds_with_evidence`, `stk.explicit_tradeoff` | Stakeholder pushback |
| Metrics and success | `met.primary_metric`, `met.guardrail`, `met.proof_wrong` | Metrics case |
| Reading experiments | `exp.decision`, `exp.certainty`, `exp.headline` | Experiment case |

Each sub-skill holds a mastery estimate between 0 and 1, updated by a fixed rule (see Firestore schema), not by the model’s judgment. The model supplies evidence, the code computes the number.

## Rubrics

The grader scores each criterion from 1 to 5 and must quote the learner’s own words as evidence for every score; a score without a quote is rejected by the code and regraded. A 3 means the idea appears but is shallow or incomplete.

### Prioritization scenario

The learner receives a backlog of 6 to 8 items with conflicting evidence (ticket counts, a loud customer, an executive request, effort notes) and must rank the top three and justify the ranking.

| Criterion | Sub-skill | Score 5 | Score 1 |
| --- | --- | --- | --- |
| Trade-offs | `prio.tradeoffs` | Names what is left out and what that costs | Ranks with no mention of what is dropped |
| Evidence weighting | `prio.evidence_weighting` | Separates volume, source quality and segment; flags weak or anecdotal evidence | Follows the loudest request |
| Effort and risk | `prio.effort_estimation` | Accounts for effort and uncertainty; proposes a cheaper test where unsure | Ignores effort and risk |
| Saying no | `prio.saying_no` | Gives the affected stakeholder a reasoned no with an alternative | No plan for who is disappointed |

### Customer interview scenario

The learner interviews a simulated customer persona over up to 10 turns, then writes a two-sentence summary of the customer’s underlying problem.

| Criterion | Sub-skill | Score 5 | Score 1 |
| --- | --- | --- | --- |
| Open questions | `disc.open_questions` | Mostly questions that invite stories about past behavior | Mostly yes/no questions |
| Avoids leading | `disc.avoid_leading` | No question suggests the answer or pitches a solution | Several questions embed the learner’s own hypothesis |
| Follow-up | `disc.follow_up` | Digs into specific events, asks “what happened next” | Moves on after each first answer |
| Problem vs solution | `disc.problem_vs_solution` | Summary states the underlying problem, backed by what the persona said | Summary restates the feature the customer asked for |

### Metrics and success scenario

The learner gets a product, a few current numbers and a change that is about to ship, then fills three boxes: primary metric, guardrail, and what would prove them wrong.

| Criterion | Sub-skill | Score 5 | Score 1 |
| --- | --- | --- | --- |
| Metric that matters | `met.primary_metric` | One metric for the behaviour the change should move: what is counted, for whom, over what time | Several metrics with none first, or a vanity count such as clicks |
| Guardrail | `met.guardrail` | Something the change could plausibly make worse, and the level at which to act | No guardrail, or one the change could not affect |
| Proof you are wrong | `met.proof_wrong` | A result and a date, stated in advance, that would count as failure, and what happens then | Describes only success |

### Experiment scenario

The learner gets the results of an A/B test and what was agreed before it ran, picks **Ship it**, **Do not ship** or **Cannot tell yet**, then says why and what they would do next.

Code draws the numbers and works out the right decision (`experiment.py`); the model only writes the story and never sees the result. The decision is drawn first, so each comes up about a third of the time. The rule, in order:

1. The two groups are not the same size, beyond chance: cannot tell yet.
2. The whole likely range of a limit metric is past its limit: do not ship.
3. The smaller group is under 95% of the planned size: cannot tell yet.
4. The best end of the main metric's range is below what was worth shipping: do not ship.
5. The low end is below what was worth shipping, or a limit metric could still be past its limit: cannot tell yet.
6. Otherwise: ship it.

The likely range is the 95% interval for a difference between two shares. A data set is only used if the decision is the same at 90, 95 and 99%. If the learner's decision is not the one the data supports, code caps that score at 2 whatever the model says.

| Criterion | Sub-skill | Score 5 | Score 1 |
| --- | --- | --- | --- |
| A decision that fits the data | `exp.decision` | The supported decision, tied to what was agreed before the test, with a fitting next step | A decision the data does not support, or no reason |
| Size and certainty | `exp.certainty` | Says how big the difference is and how sure it is | Quotes a difference as fact, or mentions no figure |
| Looking past the headline | `exp.headline` | Checks the limits, group sizes, run time or an unplanned split | Looks only at the main metric |

### Mock interview scenario

For a learner who has set an interview goal (a target role and, optionally, a date), the tutor writes a mock job interview of one kind: behavioral, product sense, metrics or strategy. The goal can name a company style (big tech, startup, B2B enterprise or consumer); the writer, the checker and the follow-ups then use it, with an invented company. An interviewer tool asks the opening question, then a follow-up after each answer that probes the weakest part. The learner gives five answers in all, and the interviewer closes without feedback. The grader scores all four criteria from the learner’s own answers, so every quote must come from what the learner wrote, never from the interviewer.

| Criterion | Sub-skill | Score 5 | Score 1 |
| --- | --- | --- | --- |
| Answer structure | `int.story_structure` | Clear situation, own action and result; stays on the question and finishes | No structure; the answer wanders or never reaches an outcome |
| Concrete specifics | `int.specifics` | Concrete details: numbers, named trade-offs, what the learner personally did | Generalities, and “we” with no account of their own part |
| Product sense | `int.product_sense` | Frames the user and problem before solutions, compares options, picks one with a reason | Jumps to a feature with no user or problem |
| Handling follow-ups | `int.holding_under_pushback` | Answers each follow-up directly; updates the view with a reason or defends it with evidence | Ignores the follow-up, repeats the first answer, or drops the position with no reason |

Without a goal, interview skills are never offered. With a goal they compete with the other skills by weakness; within 14 days of the interview date, only interview skills are offered. A learner can also ask for interview practice directly.

## Firestore schema

Firestore is the reference copy: learner state, grades, scenarios, chats, the shared case pool and unfinished work. No deployment keeps data anywhere else.

| Path | Fields | Notes |
| --- | --- | --- |
| `learners/{learner_id}` | `skills` (map of sub-skill id to `{mastery, evidence_count, last_practiced, next_review}`), `misconceptions` (list of `{skill, note, seen_count, last_seen}`), `summary` (text), `goal` (`{role, level, company_style, interview_date}` or null), `created_at` | Starts with every in-scope sub-skill at mastery 0.3 and no goal; a learner saved by an earlier version gets the missing sub-skills and a null goal when read |
| `learners/{learner_id}/sessions/{session_id}` | `started_at`, `ended_at`, `scenario_id`, `turn_count` | One per practice session |
| `learners/{learner_id}/sessions/{session_id}/events/{n}` | `ts`, `kind` (`learner`, `assistant`, `tool_call`, `tool_result`), `content` | Full trace for debugging and evals; `n` is a zero-padded counter |
| `learners/{learner_id}/grades/{grade_id}` | `scenario_id`, `scores` (list of `{skill, score, quote, reason}`), `feedback`, `applied`, `counts_for_mastery`, `root_scenario_id`, `created_at` | Written by `grade_answer`; `applied` flips to true once when `update_learner_state` uses it. A retake grade is written with `applied=true` and `counts_for_mastery=false`, so it never moves mastery |
| `scenarios/{scenario_id}` | `type` (`prioritization`, `interview`, `strategy`, `prd`, `critique`, `pushback` or `mock_interview`), `skills`, `public` (what the learner sees), `private` (answer key, persona facts or interviewer notes), `verified`, `verifier_notes`, `transcript` (interview questions and answers; for a mock interview, each interviewer question with the learner’s answer), `pending_question` (mock interviews: the question the learner answers next), `answer`, `graded`, `coach_asks`, `pool_id` (set when copied from the pool), `root_scenario_id` and `retake_of` (retakes), `attempts` (on the root scenario, see Retakes), `learner_id`, `created_at` | `private` is never shown to the learner before grading |
| `learners/{learner_id}/work/{slot}` | `data` (JSON: `sid`, `version`, `writer`, `meta`, `draft`), `updated_at` | The unfinished case of each type; written in a transaction (see Sync between devices) |
| `case_pool/{fingerprint}` | `type`, `difficulty`, `public`, `private`, `skills`, `retired`, `rand`, `served`, `version` | Verified cases shared by all learners (see Case pool) |
| `learners/{learner_id}/seen/{fingerprint}` | `at` | Pool cases this learner has already had |

### Mastery update rule

For a graded criterion with score *s* from 1 to 5, the normalized score is *x = (s − 1) / 4*. The new mastery is *m + a(x − m)*, where *a = 0.5* for a sub-skill’s first three evidence points and *0.25* afterwards. The next review is scheduled *1 + round(13 × m)* days out, so a weak skill returns the next day and a strong one in about two weeks. Both constants are v1 choices to be tuned against real sessions.

### Rules

- The model never writes mastery directly; it submits graded criterion scores and the code applies the rule.
- Every score must carry a quote from the learner’s text; the tool rejects scores without one.
- Scenario documents are written once and then only updated for the transcript (interviews) and for `verified` and `verifier_notes`.

## Case pool

Everything about the pool is in this section: how it works, what it holds, how to fill it, where it stands and what has been checked.

### How it works

Writing and verifying a case costs three or more model calls. `new_case` first asks the store for a verified case this learner has not had (`pool_take`: least served first) and copies it into a scenario the learner owns, with no model call. If the pool has nothing it writes a case as before and shares it (`pool_add`), so the pool also fills from live use. A case served from the pool does not count against the learner's daily limit for new cases (`limits.py`); a case the model writes does.

A second limit is shared by all learners (`TOTAL_DAILY_CAP`): every model call made by the web app adds one to `usage/{YYYY-MM-DD}`, and the API checks that count before an action. From 80% only finishing work is allowed (grading, the next turn of a mock or interview, ready-made cases); at 100% every model-backed action is refused with a 429. The queued pool top-up is skipped from 80%; the daily pool fill job is not counted.

Pooled kinds (`POOLED_KINDS` in `practice.py`): prioritization, customer interview, strategy, PRD, spot-the-flaw, metrics and experiment, each at easy, medium and hard. Mock interviews and stakeholder pushback are written per learner and never pooled.

### Storage

Firestore `case_pool/{fingerprint}` plus `learners/{lid}/seen/{fingerprint}`, which needs the composite index on `case_pool` (type, difficulty, retired, rand). A pool failure never blocks practice: the code logs it and writes a case instead. Bump `POOL_VERSION` when the case prompt changes. Cases are kept varied in `variety.py`: each write is given a situation (what kind of PM problem it is about, about ten per type) and three plausible settings (a business model and a sector it occurs in), both chosen in code as the least covered so far and weighted toward typical work; the writer picks the best fitting setting and reports which. It also gets the latest 30 titles already pooled to avoid, each pooled case stores a `seed` (situation, business model, sector), `pool --coverage` prints coverage, `pool --preview N` shows new cases without pooling them, and `add_to_pool` refuses a title that is already pooled for the kind (compared without case, punctuation or a leading "the"). A pool check on Dec 28, 2026 found 13 of 30 PRD cases and 14 of 30 spot-the-flaw cases were repeats before this. `POOL_VERSION` is 4.

### Filling it ahead of time

`python -m pm_tutor.pool --target 10` fills every kind and difficulty, or `--kind prd --kind critique` fills some. `fill_all` returns what it added per kind and difficulty. A fill carries on when the model service errors (a 429 or 503): it prints a waiting line and sleeps at least 30 seconds before trying again. On the Gemini free tier use `--pause 14`: the limit is 15 requests a minute and each case takes about three calls. A fill uses the same Gemini key and quota as the live app, so run it when nobody is practising. Until a kind is filled, the first learners to ask for it wait for a written case.

### Status on Dec 24, 2026

The `case_pool` index is live (READY) and Firestore holds 95 verified cases, counted by a query:

| Kind | Easy | Medium | Hard |
| --- | --- | --- | --- |
| Prioritization | 10 | 10 | 10 |
| Customer interview | 10 | 10 | 10 |
| PRD | 9 | 5 | 1 |
| Strategy | 10 | 6 | 2 |
| Spot-the-flaw | 1 | 0 | 0 |
| Metrics | 1 | 0 | 0 |
| Experiment | 0 | 0 | 0 |

Prioritization and customer interview are full. The other five kinds are partly filled or nearly empty, and about 115 cases (roughly 350 model calls) are still needed to reach 10 per difficulty.

### Checked and not checked

Checked: the index is READY and the fill has written 95 cases to real Firestore (a count query); the pool, its fill and the seen-tracking with the backend tests against the in-memory store and a scripted fake model.

Not yet checked: serving a pooled non-prioritization case to a signed-in learner on the live site.

## Retakes

A learner can redo any graded case from History. The rules:

- A retake never counts toward mastery. The grade is written with `counts_for_mastery=false`, and mastery, evidence counts and review dates stay as they were.
- `retake()` in `practice.py` clones a verified, graded case with no model call. It works for the written kinds (prioritization, strategy, PRD, spot-the-flaw, metrics) and customer interviews; mock interviews and pushback cannot be retaken (422).
- The root scenario keeps an `attempts` list: `{no, grade_id, scenario_id, at, scores, avg, detail, purged}`. Legacy graded cases without a list get attempt 1 backfilled at the first retake.
- Retention: attempt 1 and the latest three are kept in full. Older attempts keep only their scores: the grade and cloned scenario are deleted and the entry is marked `purged`. The prune is idempotent and retried on the next retake if a delete fails.
- Cap of 25 attempts per case (409, "Try a new case"). The app suggests a new case when the last three scores are within 0.5 after at least four attempts.
- History groups attempts by case and shows first and latest scores; Progress shows "Your biggest gains" (first to latest per skill from retaken cases).
- `list_grades(lid, limit=None)` returns newest first on every store.

## Tool definitions

The tutor has nine tools; five are plain code with no model call, and four (verify, persona, interviewer, grade) make their own separate model call, so verifying, simulating and grading never share a prompt with the tutor.

| Tool | Input | Output | Kind |
| --- | --- | --- | --- |
| `get_learner_state` | none | Skills with mastery and next review, misconceptions, rolling summary | Code |
| `pick_next_activity` | `focus_type` (optional, only when the learner asks for that kind of practice) | `{skill, type, difficulty}` chosen from due or weakest sub-skills; interview skills are skipped without a goal, and within 14 days of the interview date only interview skills are offered | Code |
| `set_goal` | `role`, optional `interview_date`, `level`, `company_style`; or `clear` | The saved goal and the days left to the interview | Code |
| `create_scenario` | `type`, `skills`, `public`, `private` | `scenario_id`, `public` | Code (the main model writes the content) |
| `verify_scenario` | `scenario_id` | `{verified, notes}` | Model call: solves the public part blind, then compares with the private key (interview scenarios get a consistency check against the persona facts instead; mock interviews are checked for a realistic opening question, concrete interviewer notes and follow-ups that probe rather than repeat) |
| `persona_reply` | `scenario_id`, `question` | The simulated customer’s answer, in character, using only the private persona facts | Model call |
| `interviewer_reply` | `scenario_id`, `answer` | The interviewer’s next follow-up, or `done` after the fifth answer | Model call using the private interviewer notes; records each answer on the scenario, and the closing line costs no call |
| `grade_answer` | `scenario_id`, `learner_answer` (optional for mock interviews, whose answers are already recorded) | `grade_id`, per-criterion scores with quotes, short feedback | Model call with rubric; the code rejects any quote not found in the learner’s text and regrades once |
| `update_learner_state` | `grade_id`, `misconceptions` | New mastery per sub-skill | Code (applies the update rule) |

### Harness rules

- A turn is capped at 12 model steps and the loop ends with a fallback reply if the cap is hit.
- `persona_reply` and `grade_answer` refuse a scenario that is not verified.
- `interviewer_reply` also refuses an unverified scenario, and stops after 5 learner answers.
- Interview preparation is offered only when the learner has a goal or asks for it; within 14 days of the interview date the picker offers only interview skills.
- If the model tries to give a final reply while a scenario created in this turn is still unverified, the harness sends it back to call `verify_scenario` first.
- Tool errors return as structured results, so the model can recover instead of the loop crashing.
- Interview transcripts are kept on the scenario document and read by `grade_answer`.

## The loop and how to run it

The loop is about 100 lines in `loop.py`: it sends the conversation and tool schemas to the model, runs any tools the model asks for, feeds the results back, and stops when the model replies in text.

1. The learner’s message is appended and logged as an event.
2. The model is called; if it returns tool calls, each one runs through `Tools.call`, and its result goes back as a tool result (errors are flagged, not raised).
3. If the model tries to reply while a scenario created this turn is unverified, the harness sends it back to verify (twice at most).
4. A turn ends with the model’s text, or with a fallback message after 12 steps.
5. On `/quit`, one more model call summarizes the session into the learner’s rolling summary (last 1,500 characters kept).

### Run it

```
pip install -r requirements.txt
python -m pytest -q                      # 138 backend tests, scripted fake model, no cloud
export GOOGLE_CLOUD_PROJECT=your-project VERTEX_REGION=us-east5
export TUTOR_MODEL=<model id from Model Garden>
python -m pm_tutor.main --learner me --store firestore
```

The web app has its own tests (`cd web && npm test`, 175 tests) and a type check (`npx tsc --noEmit`). `TUTOR_MODEL` is required because Vertex model ids vary by project and region. Without `--store firestore` the learner model lives in memory only. To host it, wrap `Tutor.turn` in an HTTP handler; api.py already does this (see Web app and API).

### What has and has not been tested

The 138 backend tests exercise the HTTP API and the in-memory store, and with `FIRESTORE_EMULATOR_HOST` set more run the store, retake and sync tests on the Firestore emulator. They cover the pool and its fill (see Case pool), retakes and pruning, the BigQuery event copy and the real loop, tools, mastery rule, quote validation, verification guard, step cap and every practice flow against a scripted fake model. The 178 web tests cover the screens.

Checked against real services: the Gemini backend, the Cloud Run deploy and Cloud Run logs after each deploy. The Firestore pool has its own status under Case pool. On Dec 22, 2026 the owner confirmed that sync works between their two devices.

Not yet tested: the evaluation harness on the real model (`backend/evals`, prompts are untuned), grading fairness against human scores, the Firestore newest-first grade read in production (it passes on the emulator, which does not enforce indexes), a retake end to end on the live site, and voice with a real microphone. Expect to edit the prompts after your first five sessions.

## Weekly and monthly review

Opened from the "This week" card on Today. No model call; the rules are in `web/src/review.ts`.

- Weeks run Monday to Sunday and months by the calendar, in the learner's local time.
- A skill improved or slipped when its average in the period differs by 0.5 or more from its last three scores before the period. Only first attempts count, never retakes.
- Planned days are the goal's practice days; without a goal the review shows the number of days practised.
- The streak is consecutive days with a graded attempt. Any missed day breaks it, days off included.
- The week lists skills due now or within 7 days; the month shows a calendar and the number of cases of each type.
- It reads the newest 400 grades.

## Web app and API

The web app and an HTTP API are built. The web screens call the tools in a fixed order that code controls; only the chat endpoint lets the model pick the next tool.

| Endpoint | What it does |
| --- | --- |
| `GET /api/health` | Liveness check |
| `GET /api/learners/{id}/skills`, `/today`, `/progress`, `/history`, `/activity` | Skill map with due flags, today’s pick, progress (with `gains` from retakes) and past cases grouped by case, with attempts; every graded attempt (date, type, scores) for the weekly and monthly review |
| `GET, PUT, DELETE /api/learners/{id}/goal` | Role, level, interview date, company style and the job ad summary |
| `POST /api/learners/{id}/goal/job-ad` | Read a pasted job ad into skill areas and topics; nothing is saved |
| `POST /api/learners/{id}/chat` | Open conversation through the agent loop |
| `POST /api/learners/{id}/practice/case?kind=` | A new verified case (from the pool when possible), for `prioritization`, `interview`, `strategy`, `prd`, `critique` or `pushback` |
| `POST /api/learners/{id}/practice/retake/{gid}` | Clone a graded case for another try; never counts toward mastery |
| `POST /api/learners/{id}/practice/{case}/ask` | One question to the simulated customer |
| `POST /api/learners/{id}/practice/{case}/submit` | Grade the answer, update mastery, return feedback and the answer key |
| `POST /api/learners/{id}/mock`, `/mock/{id}/answer`, `/mock/{id}/finish` | Mock interview: start, answer each question, finish with scores |
| `GET /api/learners/{id}/work`, `PUT, DELETE /work/{slot}` | Unfinished cases and drafts, shared between devices |
| `POST /api/learners/{id}/end` | Close the session |
| `POST /api/learners/{id}/delete-account` | Delete the learner's data and sign-in; needs a sign-in under 5 minutes old. Afterwards every learner route answers 410 |
| `POST /api/tasks/pool` | Write one pooled case; only the Cloud Tasks queue may call it |

**Sync between devices.** The server keeps one unfinished item per slot (each practice case type, stakeholder pushback, the mock interview), registered when the case is created. It holds a pointer to the scenario and the draft: picks, text, timer, unsent reply. The case and conversation are always read from the scenario. Every draft save names the version it was made on top of, and an older one is refused (409), so a device that fell behind cannot overwrite newer work. If both devices changed the text, the server's copy wins; if the other changed only the timer, the local text is kept. The web app keeps a localStorage copy for offline use, saves about a second after a change, and reloads when it comes back into view. A mock reply also says how many turns the device had seen. Storage: Firestore `learners/{lid}/work/{slot}`, written in a transaction.

The web app is React 18, TypeScript and Vite, in the Butter Hatch style, with two layouts that switch at 900px: on a phone, one column with a tab bar; on a desktop, a sidebar and two-column screens (details in `design/DESIGN.md`). Tabs: Today, Practice (with a timer that can pause and resume, a coach dock for hints, and voice input in mocks and pushback through the browser), Interview prep (with the mock interview), Progress and History (grouped by case, with retake and attempt trend). Today also opens the weekly and monthly review. A goal form asks for role, level, company style and interview date. Sign-in is Google through Firebase Authentication; the API then accepts only a valid token and serves only that learner. Theme values live in one file, `design/tokens.json`.

A practice case runs in this order: the model writes the case, a verify step checks it, the learner answers (or interviews the customer first), the grader scores each skill with an exact quote from the learner’s own words, and a fixed rule updates mastery. Up to 10 questions can be asked in a discovery case. The model is Gemini only (API key or Vertex AI service account); the deployed default is `gemini-3.5-flash-lite`.

## Hosting

There is one backend and one database. Cloud Run serves `https://pm-tutor-71030894987.europe-west1.run.app` (up to 3 instances, none kept warm, so a cold start adds about 5 seconds). Vercel builds `main` as production at `https://pm-tutor-gamma.vercel.app`: the same web app, with `/api` forwarded to Cloud Run. Redeploy Cloud Run before merging web changes to `main`.

| Target | What it uses |
| --- | --- |
| Vercel | The web app as static files only. `vercel.json` forwards `/api/*` to Cloud Run, so Vercel holds no data and no model key. A push to `main` redeploys. |
| Google Cloud | `Dockerfile` (web app and API in one image), `deploy/setup.sh` and `deploy/deploy.sh`. Cloud Run hosts it, Firestore holds learner state, BigQuery receives tutor events with learner ids hashed, Firebase Authentication handles sign-in, and Gemini is the model. A service account with only the roles it needs replaces keys, except that the Gemini API-key option keeps its key in Secret Manager. Deployed in project `project-2d119a4f-ef43-463b-969`, region `europe-west1`; the case-pool composite index is created. |

Not built: course uploads (Cloud Storage with Vertex AI Search), and a code sandbox, which PM cases do not need. Free-tier Gemini inputs may be used by Google to improve its products, so use a billed key before real learners rely on it. Set a billing budget alert.

## Roadmap

The tutor’s quality on a real model is still the open question: the tests use a scripted fake model, so case quality, interviewer follow-ups and grading fairness are unmeasured. The full list lives in `docs/ROADMAP.md`; this is the summary.

| Phase | Item | State |
| --- | --- | --- |
| Built | Mastery tracking, spaced review dates | Tested with a fake model |
| Built | Seven practice kinds, mock interviews, quote-backed grading | Tested with a fake model |
| Built | Goal and countdown plan, coach dock, timer, voice in mocks and pushback | On screen |
| Built | Retakes with first-and-latest-three retention, gains on Progress | Live on Cloud Run |
| Built | Case pool for seven kinds | Index live; two kinds full, five partly filled (see Case pool) |
| Built | HTTP API, web app, Google sign-in, Cloud Run, Vercel, BigQuery event copy | Deployed |
| Built | Sync between devices, one Firestore backend | Live |
| Built | Desktop layout with a sidebar, kept apart from the phone design | Merged; live on Vercel |
| Built | Weekly and monthly review | Tested locally; not yet deployed |
| Next, 1 | Run the evaluation harness on the real model, then tune prompts and rubrics | Not started |
| Next, 2 | Keep one Cloud Run instance warm | Not started |
| Next, 3 | Retakes for mock interviews and pushback | Not started |
| Later | Streak and level, private notes, course uploads, certificates | Not started |
