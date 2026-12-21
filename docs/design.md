# Adaptive PM tutor: design and starter loop

Dec 19, 2026 · @Nhu

## Scope

Version 1 teaches three product management skill areas, prioritization, customer discovery and interview preparation, through scenario practice with a tutor that adapts to each learner.

Each learner message starts one pass of an agent loop: the model reads the learner’s state, picks an activity, generates or grades a scenario, updates the learner model, then replies. A verifier re-solves every generated scenario before the learner sees it.

- **In v1:** three skill areas (the third, interview preparation, is offered only to learners with an interview goal), a command-line interface, Firestore storage (with an in-memory fallback for local runs), Vertex AI for model calls.
- **Out of v1:** strategy and execution skills, connectors to real company data, multiple users, a web UI.
- **Proposed success test:** after 20 sessions, you judge the feedback useful on real work, and the automated grader lands within 1 point (on a 5-point scale) of your own scores on a set of 20 answers.

## Skill map

The learner model tracks seven skill areas, each split into sub-skills small enough to practice in one scenario; prioritization, customer discovery and interview preparation are active in v1.

| Skill area | Sub-skills (ids used in the code) | In v1 |
| --- | --- | --- |
| Prioritization | `prio.tradeoffs`, `prio.evidence_weighting`, `prio.effort_estimation`, `prio.saying_no` | Yes |
| Customer discovery | `disc.open_questions`, `disc.avoid_leading`, `disc.follow_up`, `disc.problem_vs_solution` | Yes |
| Interview preparation | `int.story_structure`, `int.specifics`, `int.product_sense`, `int.holding_under_pushback` | Yes, only with an interview goal |
| Metrics | `met.define_success`, `met.diagnose_drop`, `met.experiment_design` | No |
| Strategy | `str.positioning`, `str.market_choice`, `str.sequencing` | No |
| Execution | `exe.scoping`, `exe.prd_writing`, `exe.risk_management` | No |
| Communication | `com.stakeholder_updates`, `com.pushback`, `com.narrative` | No |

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

### Mock interview scenario

For a learner who has set an interview goal (a target role and, optionally, a date), the tutor writes a mock job interview of one kind: behavioral, product sense, metrics or strategy. An interviewer tool asks the opening question, then a follow-up after each answer that probes the weakest part. The learner gives five answers in all, and the interviewer closes without feedback. The grader scores all four criteria from the learner’s own answers, so every quote must come from what the learner wrote, never from the interviewer.

| Criterion | Sub-skill | Score 5 | Score 1 |
| --- | --- | --- | --- |
| Answer structure | `int.story_structure` | Clear situation, own action and result; stays on the question and finishes | No structure; the answer wanders or never reaches an outcome |
| Concrete specifics | `int.specifics` | Concrete details: numbers, named trade-offs, what the learner personally did | Generalities, and “we” with no account of their own part |
| Product sense | `int.product_sense` | Frames the user and problem before solutions, compares options, picks one with a reason | Jumps to a feature with no user or problem |
| Handling follow-ups | `int.holding_under_pushback` | Answers each follow-up directly; updates the view with a reason or defends it with evidence | Ignores the follow-up, repeats the first answer, or drops the position with no reason |

Without a goal, interview skills are never offered. With a goal they compete with the other skills by weakness; within 14 days of the interview date, only interview skills are offered. A learner can also ask for interview practice directly.

## Firestore schema

Three collections hold everything: one learner document with the skill state, an events log per session, and a scenarios collection that keeps each generated scenario together with its private answer key.

| Path | Fields | Notes |
| --- | --- | --- |
| `learners/{learner_id}` | `skills` (map of sub-skill id to `{mastery, evidence_count, last_practiced, next_review}`), `misconceptions` (list of `{skill, note, seen_count, last_seen}`), `summary` (text), `goal` (`{role, level, company_style, interview_date}` or null), `created_at` | Starts with every in-scope sub-skill at mastery 0.3 and no goal; a learner saved by an earlier version gets the missing sub-skills and a null goal when read |
| `learners/{learner_id}/sessions/{session_id}` | `started_at`, `ended_at`, `scenario_id`, `turn_count` | One per practice session |
| `learners/{learner_id}/sessions/{session_id}/events/{n}` | `ts`, `kind` (`learner`, `assistant`, `tool_call`, `tool_result`), `content` | Full trace for debugging and evals; `n` is a zero-padded counter |
| `learners/{learner_id}/grades/{grade_id}` | `scenario_id`, `scores` (list of `{skill, score, quote, reason}`), `feedback`, `applied`, `created_at` | Written by `grade_answer`; `applied` flips to true once when `update_learner_state` uses it |
| `scenarios/{scenario_id}` | `type` (`prioritization`, `interview` or `mock_interview`), `skills`, `public` (what the learner sees), `private` (answer key, persona facts or interviewer notes), `verified`, `verifier_notes`, `transcript` (interview questions and answers; for a mock interview, each interviewer question with the learner’s answer), `pending_question` (mock interviews: the question the learner answers next), `learner_id`, `created_at` | `private` is never shown to the learner before grading |

### Mastery update rule

For a graded criterion with score *s* from 1 to 5, the normalized score is *x = (s − 1) / 4*. The new mastery is *m + a(x − m)*, where *a = 0.5* for a sub-skill’s first three evidence points and *0.25* afterwards. The next review is scheduled *1 + round(13 × m)* days out, so a weak skill returns the next day and a strong one in about two weeks. Both constants are v1 choices to be tuned against real sessions.

### Rules

- The model never writes mastery directly; it submits graded criterion scores and the code applies the rule.
- Every score must carry a quote from the learner’s text; the tool rejects scores without one.
- Scenario documents are written once and then only updated for the transcript (interviews) and for `verified` and `verifier_notes`.

## Case pool (prioritization)

Starting a prioritization practice used to write and verify a new case with the model (three or more calls). Now `new_case` first asks the store for a verified case this learner has not had (`pool_take`: least served first) and copies it into a scenario the learner owns, with no model call. If the pool has nothing, it writes a case as before and shares it (`pool_add`), so the pool also fills from live use. `python -m pm_tutor.pool --target 10` fills every difficulty ahead of time; add `--pause 4.5` on the Gemini free tier.

Storage: Firestore `case_pool/{fingerprint}` plus `learners/{lid}/seen/{fingerprint}` (needs the composite index that `deploy/setup.sh` creates); Redis `pool_case:{id}`, a sorted set `pool:{type}:{difficulty}` scored by times served, `pool_fp` and `seen:{lid}`. A pool failure never blocks practice: the code logs it and writes a case instead. Other case types are not pooled yet (`POOLED_KINDS` in `practice.py`). Bump `POOL_VERSION` when the case prompt changes.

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
python -m pytest -q                      # 58 tests, scripted fake model, no cloud
export GOOGLE_CLOUD_PROJECT=your-project VERTEX_REGION=us-east5
export TUTOR_MODEL=<model id from Model Garden>
python -m pm_tutor.main --learner me --store firestore
```

`TUTOR_MODEL` is required because Vertex model ids vary by project and region. Without `--store firestore` the learner model lives in memory only. To host it, wrap `Tutor.turn` in an HTTP handler; api.py already does this (see Web app and API).

### What has and has not been tested

The 58 tests exercise the HTTP API, the memory and Redis stores (against a fake Redis), the BigQuery event copy and the real loop, tools, mastery rule, quote validation, verification guard, step cap and the prioritization, interview and mock interview flows against a scripted fake model. Not yet tested: calls to a real model (prompts are untuned), the interviewer’s follow-ups and the mock interview rubric against human scores, the Firestore and Redis stores against real databases, the Cloud Run image, and the live app clicked through in a browser. Expect to edit the system prompt and grader prompt after your first five sessions.

## Web app and API

The web app and an HTTP API are built. The web screens call the tools in a fixed order that code controls; only the chat endpoint lets the model pick the next tool.

| Endpoint | What it does |
| --- | --- |
| `GET /api/health` | Liveness check |
| `GET /api/learners/{id}/skills`, `/today`, `/progress`, `/history` | Skill map with due flags, today’s pick, progress and past sessions |
| `GET, PUT, DELETE /api/learners/{id}/goal` | Role, level, interview date and company style |
| `POST /api/learners/{id}/chat` | Open conversation through the agent loop |
| `POST /api/learners/{id}/practice/case?kind=` | A new verified case, for `prioritization` or `interview` |
| `POST /api/learners/{id}/practice/{case}/ask` | One question to the simulated customer |
| `POST /api/learners/{id}/practice/{case}/submit` | Grade the answer, update mastery, return feedback and the answer key |
| `POST /api/learners/{id}/mock`, `/mock/{id}/answer`, `/mock/{id}/finish` | Mock interview: start, answer each question, finish with scores |
| `POST /api/learners/{id}/end` | Close the session |

The web app is React 18, TypeScript and Vite, in a phone-width column in the Butter Hatch style. Tabs: Practice (with a timer that can pause and resume), Interview prep (with the mock interview), Progress and History. A goal form asks for role, level and interview date. Sign-in is Google through Firebase Authentication; the API then accepts only a valid token and serves only that learner. Theme values live in one file, `design/tokens.json`. A desktop layout with a sidebar exists as six mockups only.

A practice case runs in this order: the model writes the case, a verify step checks it, the learner answers (or interviews the customer first), the grader scores each skill with an exact quote from the learner’s own words, and a fixed rule updates mastery. Up to 10 questions can be asked in a discovery case. The model can be Gemini (API key or Vertex AI service account, default `gemini-3.5-flash`).

## Hosting

Two hosting targets exist in the repo. The text here comes from the repo’s README and commit history; I have not checked a live Google Cloud project.

| Target | What it uses |
| --- | --- |
| Vercel demo | The web app as static files, plus the same FastAPI app as one Python function under `/api`. A push to `main` redeploys. Serverless instances do not share memory, so shared storage needs the Upstash Redis integration and `PM_TUTOR_STORE=redis`. |
| Google Cloud | `Dockerfile` (web app and API in one image), `deploy/setup.sh` and `deploy/deploy.sh`. Cloud Run hosts it, Firestore holds learner state, BigQuery receives tutor events with learner ids hashed, Firebase Authentication handles sign-in, and Gemini is the model. A service account with only the roles it needs replaces keys, except that the Gemini API-key option keeps its key in Secret Manager. Later commits fixed Cloud Run problems found on a real deploy. |

Not built: course uploads (Cloud Storage with Vertex AI Search), background jobs (Cloud Tasks or Pub/Sub), and a code sandbox, which PM cases do not need. Free-tier Gemini inputs may be used by Google to improve its products, so use a billed key before real learners rely on it. Set a billing budget alert.

## Roadmap

The tutor’s quality on a real model is the open question: the tests use a scripted fake model, so case quality, interviewer follow-ups and grading fairness are unmeasured. That comes before more features.

| Phase | Item | State |
| --- | --- | --- |
| Built | Mastery tracking: 12 skills, spaced review dates | Tested with a fake model |
| Built | Prioritization cases, customer interviews, quote-backed grading | Tested with a fake model |
| Built | Goal setup, interview prep, mock interview | On screen; tested with a fake model |
| Built | HTTP API, phone-width web app, progress and history, Google sign-in | Built |
| Built | Cloud Run image and deploy scripts, Firestore, BigQuery event copy, Vercel demo | In the repo |
| Next, 1 | Judge real-model output: run a set of cases, read them, tune prompts and rubrics | Not started |
| Next, 2 | Desktop web layout with a sidebar | Six mockups done |
| Next, 3 | Streak, level and points stored | Designed |
| Next, 4 | Private notes box and hints on cases | Not started |
| Later | Course uploads so the tutor can teach from the learner’s own material | Not started |
| Later | Certificates: question bank, timed exams, objective grading, syllabus-based skill map | Not started |
