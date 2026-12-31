# Roadmap

PM Tutor, as of 28 December 2026. The same 61 items, grouped two ways: by what a learner can do, and by technical area. Upcoming items have a rank; rank 1 is next. There are no dates, because none were agreed.

> **Why this order.** The real-model trial comes first, because every new case type is tested only against a scripted model and nothing after it is worth building on prompts nobody has read.

## At a glance

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨🟨🟨🟨⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜

🟩 **Built** 41  ·  🟨 **Next** 5  ·  ⬜ **Later** 15  ·  each square is one item

## Upcoming, in priority order

| Rank | | Item | What it is |
| ---: | --- | --- | --- |
| 1 | 🟨 | **Try the new work with the real model** | Run each new case type, the coach and a real sign-in; read the output; tune prompts |
| 2 | 🟨 | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out |
| 3 | 🟨 | **Challenge this score** | Disagree and the tutor re-grades with your argument |
| 4 | 🟨 | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today |
| 5 | 🟨 | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer |
| 6 | ⬜ | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history |
| 7 | ⬜ | **Private notes and hints** | A notes box on cases, and hints that cost points |
| 8 | ⬜ | **Objective grading** | Discounts lucky guesses |
| 9 | ⬜ | **Vertex AI evaluation** | Test the grader and verifier prompts |
| 10 | ⬜ | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map |
| 11 | ⬜ | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material |
| 12 | ⬜ | **Cloud Tasks or Pub/Sub** | Slow work off the request |
| 13 | ⬜ | **API Gateway and Cloud Armor** | Rate limits and abuse protection |
| 14 | ⬜ | **Looker Studio dashboard** | On the BigQuery events |
| 15 | ⬜ | **First-run placement test** | A few short questions at the start set opening mastery levels, so the plan is useful on day one |
| 16 | ⬜ | **Cost and latency metrics** | Time, tokens and failures per model call, on a dashboard |
| 17 | ⬜ | **Prompt versions and A/B testing** | Record which prompt made each case and grade, and compare versions |
| 18 | ⬜ | **Streamed responses** | Show chat and coach replies as they are written |
| 19 | ⬜ | **Installable offline app** | Add to the home screen and keep drafting without a connection |
| 20 | ⬜ | **Model answers for conversations** | Compare with a model answer for customer interviews, mocks and pushback |

## By functionality

What the learner does, sees and keeps.

### Practice and cases

*What the learner does*

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩⬜⬜  **11 of 13 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Prioritization cases** | Written, verified, then graded |  |
| 🟩 **BUILT** | **Customer interviews** | A simulated customer, up to ten questions |  |
| 🟩 **BUILT** | **Strategy cases** | One recommendation, with assumptions and what you would not do |  |
| 🟩 **BUILT** | **Write a PRD** | Four boxes: problem, goal, non-goals, solution |  |
| 🟩 **BUILT** | **Spot the flaw** | Find what is wrong in flawed material, say why, and fix it |  |
| 🟩 **BUILT** | **Stakeholder pushback** | A four-reply chat with someone who disagrees |  |
| 🟩 **BUILT** | **Case-type switch and pausable timer** | Eight types, each with its own draft. The timer shows a suggested time, pauses itself when you are away, stops at 30 minutes and can be turned off |  |
| 🟩 **BUILT** | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong |  |
| 🟩 **BUILT** | **Read an experiment** | Decide whether to ship from a table of results. Code sets the numbers and the right decision |  |
| 🟩 **BUILT** | **Ask the tutor** | Say what you want on Today; the model picks one step (ask, explain, show weak skills or suggest up to three exercises) and code carries it out |  |
| 🟩 **BUILT** | **Drawn-on case text** | A case's own words, once and in order, with a person beside the sentence where someone acts and small drawings for percentages, short durations and counts. The drawings can be hidden |  |
| ⬜ **LATER** | **Private notes and hints** | A notes box on cases, and hints that cost points | 7 |
| ⬜ **LATER** | **First-run placement test** | A few short questions at the start set opening mastery levels, so the plan is useful on day one | 15 |

### Interview prep

*Interview goal and mock interviews*

🟩🟩🟩🟩🟩🟩🟨  **6 of 7 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Voice answers and read-aloud** | Dictate answers in mock interviews and pushback, edit the text before sending, and have questions read aloud. Uses the browser's speech, so no new server or key |  |
| 🟩 **BUILT** | **Retakes and improvement view** | Retake a graded case without changing mastery or review dates. History groups attempts per case with chips, bars and a per-skill trend; Progress lists your biggest gains. Full detail is kept for the first attempt and the latest three, older ones keep their scores; capped at 25 attempts. Written cases and customer interviews only, not mock interviews or pushback yet |  |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why; tap a day to start a mock for it |  |
| 🟩 **BUILT** | **Mock interviews** | Four kinds, five questions with follow-ups |  |
| 🟩 **BUILT** | **Company-style mocks** | Big tech, startup, B2B enterprise or consumer; mocks use it with role and level |  |
| 🟩 **BUILT** | **Practice from a job ad** | Paste an ad and check the skills and topics found in it. The plan adds cases for those skills, mocks are written around the topics, and a case can be written for the job or taken ready-made |  |
| 🟨 **NEXT** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 5 |

### Feedback and grading

*Scores, comments and answer keys*

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨⬜⬜⬜⬜  **9 of 15 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Coach dock** | A collapsible coach beside cases, feedback and the interview plan: a nudge, then an explanation; locked until graded conversations are scored; 20 messages a day |  |
| 🟩 **BUILT** | **Quote-backed grading** | Every score quotes the learner's own words |  |
| 🟩 **BUILT** | **Automated tests** | 240 backend and 221 web, run against a scripted model; plus an evaluation set for the grader and verifier (not yet run on the real model) |  |
| 🟩 **BUILT** | **Newest-first grade reads** | Grades are listed newest first with a limit, so History and Progress stay fast as practice history grows |  |
| 🟩 **BUILT** | **Web tests in CI** | CI now runs the backend tests, the web tests and the web build on every push |  |
| 🟩 **BUILT** | **Test Firestore chat save and restore** | Passes on the Firestore emulator, with the other store tests |  |
| 🟩 **BUILT** | **Revise this answer** | From feedback, reopen your answer, edit it and see each score change; written cases only, never counts toward mastery, the skill summary or biggest gains |  |
| 🟩 **BUILT** | **Compare with a model answer** | After grading a written case, a strong answer beside yours with up to three things it did that yours did not; 10 a day |  |
| 🟩 **BUILT** | **Report a problem** | Flag a case, its feedback or a model answer with a reason. A broken or offensive report takes the case out of the shared pool; the owner reads reports with `python -m pm_tutor.reports` |  |
| 🟨 **NEXT** | **Try the new work with the real model** | Run each new case type, the coach and a real sign-in; read the output; tune prompts | 1 |
| 🟨 **NEXT** | **Challenge this score** | Disagree and the tutor re-grades with your argument | 3 |
| ⬜ **LATER** | **Objective grading** | Discounts lucky guesses | 8 |
| ⬜ **LATER** | **Vertex AI evaluation** | Test the grader and verifier prompts | 9 |
| ⬜ **LATER** | **Prompt versions and A/B testing** | Record which prompt made each case and grade, and compare versions | 17 |
| ⬜ **LATER** | **Model answers for conversations** | Compare with a model answer for customer interviews, mocks and pushback | 20 |

### Progress and motivation

*Mastery, reviews and returning*

🟩🟩🟩🟩⬜⬜  **4 of 6 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 30 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| 🟩 **BUILT** | **Weekly and monthly review** | What improved, what slipped, what is due, and a month view with streaks and case types |  |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 6 |
| ⬜ **LATER** | **Looker Studio dashboard** | On the BigQuery events | 14 |

### Learning content

*What the tutor can teach from*

🟩⬜⬜  **1 of 3 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Lessons and glossary** | 21 short hand-written lessons covering all 30 skills, linked from scores of 3 or less, and an A–Z of frameworks. Fixed text: no model calls, and no case or answer key goes into it |  |
| ⬜ **LATER** | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map | 10 |
| ⬜ **LATER** | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material | 11 |

### Platform and experience

*Accounts, deploy and screens*

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨⬜⬜⬜⬜⬜  **10 of 17 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is a second address |  |
| 🟩 **BUILT** | **Readable model errors** | Quota and credit failures say so in plain words |  |
| 🟩 **BUILT** | **Shared daily limit** | A cap on model calls across all learners; nothing new starts from 80%, grading stops at 100% |  |
| 🟩 **BUILT** | **Secret Manager for the Gemini key** | The key is never in the code or the image |  |
| 🟩 **BUILT** | **Sync between devices** | Unfinished cases, drafts and timer follow the learner, with Firestore as the one database behind both addresses |  |
| 🟩 **BUILT** | **Desktop layout** | From 900px wide: a sidebar, two-column screens and its own styles, kept apart from the phone design |  |
| 🟩 **BUILT** | **Delete account and data** | A learner removes their data and Google sign-in from the account menu, at once; a daily job finishes anything left over |  |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 2 |
| 🟨 **NEXT** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 4 |
| ⬜ **LATER** | **Cloud Tasks or Pub/Sub** | Slow work off the request | 12 |
| ⬜ **LATER** | **API Gateway and Cloud Armor** | Rate limits and abuse protection | 13 |
| ⬜ **LATER** | **Cost and latency metrics** | Time, tokens and failures per model call, on a dashboard | 16 |
| ⬜ **LATER** | **Streamed responses** | Show chat and coach replies as they are written | 18 |
| ⬜ **LATER** | **Installable offline app** | Add to the home screen and keep drafting without a connection | 19 |

## By technical area

What it runs on and how it is checked.

### Agent and model

*Loop, tools, models, prompts*

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨⬜⬜⬜⬜  **15 of 21 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Prioritization cases** | Written, verified, then graded |  |
| 🟩 **BUILT** | **Customer interviews** | A simulated customer, up to ten questions |  |
| 🟩 **BUILT** | **Strategy cases** | One recommendation, with assumptions and what you would not do |  |
| 🟩 **BUILT** | **Write a PRD** | Four boxes: problem, goal, non-goals, solution |  |
| 🟩 **BUILT** | **Spot the flaw** | Find what is wrong in flawed material, say why, and fix it |  |
| 🟩 **BUILT** | **Stakeholder pushback** | A four-reply chat with someone who disagrees |  |
| 🟩 **BUILT** | **Mock interviews** | Four kinds, five questions with follow-ups |  |
| 🟩 **BUILT** | **Quote-backed grading** | Every score quotes the learner's own words |  |
| 🟩 **BUILT** | **Readable model errors** | Quota and credit failures say so in plain words |  |
| 🟩 **BUILT** | **Shared daily limit** | A cap on model calls across all learners; nothing new starts from 80%, grading stops at 100% |  |
| 🟩 **BUILT** | **Company-style mocks** | Big tech, startup, B2B enterprise or consumer; mocks use it with role and level |  |
| 🟩 **BUILT** | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong |  |
| 🟩 **BUILT** | **Read an experiment** | Decide whether to ship from a table of results. Code sets the numbers and the right decision |  |
| 🟩 **BUILT** | **Compare with a model answer** | After grading a written case, a strong answer beside yours with up to three things it did that yours did not; 10 a day |  |
| 🟨 **NEXT** | **Try the new work with the real model** | Run each new case type, the coach and a real sign-in; read the output; tune prompts | 1 |
| 🟨 **NEXT** | **Challenge this score** | Disagree and the tutor re-grades with your argument | 3 |
| 🟩 **BUILT** | **Ask the tutor** | Say what you want on Today; the model picks one step (ask, explain, show weak skills or suggest up to three exercises) and code carries it out |  |
| ⬜ **LATER** | **Objective grading** | Discounts lucky guesses | 8 |
| ⬜ **LATER** | **Prompt versions and A/B testing** | Record which prompt made each case and grade, and compare versions | 17 |
| ⬜ **LATER** | **Streamed responses** | Show chat and coach replies as they are written | 18 |
| ⬜ **LATER** | **Model answers for conversations** | Compare with a model answer for customer interviews, mocks and pushback | 20 |

### Web app

*The React app and its screens*

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩⬜⬜⬜  **14 of 17 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Drawn-on case text** | A case's own words, once and in order, with a person beside the sentence where someone acts and small drawings for percentages, short durations and counts. The drawings can be hidden |  |
| 🟩 **BUILT** | **Coach dock** | A collapsible coach beside cases, feedback and the interview plan: a nudge, then an explanation; locked until graded conversations are scored; 20 messages a day |  |
| 🟩 **BUILT** | **Voice answers and read-aloud** | Dictate answers in mock interviews and pushback, edit the text before sending, and have questions read aloud. Uses the browser's speech, so no new server or key |  |
| 🟩 **BUILT** | **Retakes and improvement view** | Retake a graded case without changing mastery or review dates. History groups attempts per case with chips, bars and a per-skill trend; Progress lists your biggest gains. Full detail is kept for the first attempt and the latest three, older ones keep their scores; capped at 25 attempts. Written cases and customer interviews only, not mock interviews or pushback yet |  |
| 🟩 **BUILT** | **Case-type switch and pausable timer** | Eight types, each with its own draft. The timer shows a suggested time, pauses itself when you are away, stops at 30 minutes and can be turned off |  |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why; tap a day to start a mock for it |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟩 **BUILT** | **Desktop layout** | From 900px wide: a sidebar, two-column screens and its own styles, kept apart from the phone design |  |
| 🟩 **BUILT** | **Revise this answer** | From feedback, reopen your answer, edit it and see each score change; written cases only, never counts toward mastery, the skill summary or biggest gains |  |
| 🟩 **BUILT** | **Weekly and monthly review** | What improved, what slipped, what is due, and a month view with streaks and case types |  |
| 🟩 **BUILT** | **Practice from a job ad** | Paste an ad and check the skills and topics found in it. The plan adds cases for those skills, mocks are written around the topics, and a case can be written for the job or taken ready-made |  |
| 🟩 **BUILT** | **Report a problem** | A quiet link under the main action on case, feedback, model answer, History, mock and pushback screens |  |
| 🟩 **BUILT** | **Lessons screen** | From the foot of Practice on a phone and the sidebar on desktop; a lesson opened from feedback sits over it |  |
| ⬜ **LATER** | **Private notes and hints** | A notes box on cases, and hints that cost points | 7 |
| ⬜ **LATER** | **First-run placement test** | A few short questions at the start set opening mastery levels, so the plan is useful on day one | 15 |
| ⬜ **LATER** | **Installable offline app** | Add to the home screen and keep drafting without a connection | 19 |

### Data and storage

*Learner state and events*

🟩🟩🟩🟩🟩🟩🟨🟨⬜⬜⬜  **6 of 11 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 30 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| 🟩 **BUILT** | **Newest-first grade reads** | Grades are listed newest first with a limit, so History and Progress stay fast as practice history grows |  |
| 🟩 **BUILT** | **Sync between devices** | Unfinished cases, drafts and timer follow the learner, with Firestore as the one database behind both addresses |  |
| 🟩 **BUILT** | **Delete account and data** | A learner removes their data and Google sign-in from the account menu, at once; a daily job finishes anything left over |  |
| 🟨 **NEXT** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 4 |
| 🟨 **NEXT** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 5 |
| ⬜ **LATER** | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map | 10 |
| ⬜ **LATER** | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material | 11 |
| ⬜ **LATER** | **Looker Studio dashboard** | On the BigQuery events | 14 |

### Cloud and delivery

*Where it runs*

🟩🟩🟩🟨⬜⬜⬜⬜  **3 of 8 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is a second address |  |
| 🟩 **BUILT** | **Secret Manager for the Gemini key** | The key is never in the code or the image |  |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 2 |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 6 |
| ⬜ **LATER** | **Cloud Tasks or Pub/Sub** | Slow work off the request | 12 |
| ⬜ **LATER** | **API Gateway and Cloud Armor** | Rate limits and abuse protection | 13 |
| ⬜ **LATER** | **Cost and latency metrics** | Time, tokens and failures per model call, on a dashboard | 16 |

### Quality and testing

*Tests and checks*

🟩🟩🟩⬜  **3 of 4 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Automated tests** | 240 backend and 221 web, run against a scripted model; plus an evaluation set for the grader and verifier (not yet run on the real model) |  |
| 🟩 **BUILT** | **Web tests in CI** | CI now runs the backend tests, the web tests and the web build on every push |  |
| 🟩 **BUILT** | **Test Firestore chat save and restore** | Passes on the Firestore emulator, with the other store tests |  |
| ⬜ **LATER** | **Vertex AI evaluation** | Test the grader and verifier prompts | 9 |

## Plans for upcoming items

### Cloud Tasks or Pub/Sub (rank 12)

Code written and tested locally, not deployed. The job moved off the request is writing new cases for the pool. A learner takes a pooled case when one is free; otherwise the case is written and verified while they wait.

1. **Daily fill:** `deploy.sh` sets up a Cloud Run job that runs `python -m pm_tutor.pool`, started by Cloud Scheduler.
2. **Top-up on demand:** after a case is handed out, if the bucket holds fewer than 10 cases or this learner has had all of them, a Cloud Tasks task asks `POST /api/tasks/pool` to write one more, up to 30. The endpoint accepts only the queue's identity token. The queue runs one task at a time, about three a minute.

To ship: run `setup.sh`, then `deploy.sh`. Then count `pool miss` lines in the logs to see how often a learner still waits.

**Varied cases.** A pool check on Dec 28, 2026 found many repeats: 13 of 30 PRD cases were a PDF export or a dark mode toggle, and 14 of 30 spot-the-flaw cases were one pricing memo. Cases are now written with a random setting (industry and product area) picked in code, plus the titles already pooled to avoid, and a case whose title is already in the pool is refused. `POOL_VERSION` is 3. Deployed on Dec 28, 2026. The 210 cases already pooled are unchanged; retiring the surplus repeats is a separate step.

**Balanced scenarios.** A second check showed the prompts themselves steered the writer: spot-the-flaw listed "a pricing analysis" first, strategy named "freemium", interviews kept choosing reports, prioritization titles said "squeeze" and "Q3". Now code chooses, for each new case, a situation (about ten per type, such as a compliance deadline, a competitor launch or a notification change), the least used one among tagged cases. It also offers three plausible settings (business model plus a sector it really occurs in, about 70 pairs, weighted toward typical work such as B2B SaaS, consumer apps and marketplaces). The writer picks the best fit and says which. Spot-the-flaw also gets a material type and two flaw families that fit that material (leading questions only in surveys and research summaries). The reviewers now reject an implausible business and situation pairing. Each pooled case stores a `seed`. `python -m pm_tutor.pool --coverage` prints coverage (read-only), and `--preview N` writes N cases per type to a throwaway store so they can be read before they go live. `POOL_VERSION` is 4. Old cases carry no seed, so balance builds up over about a month of daily fills.

**Why Cloud Tasks, not Pub/Sub:** one job with one consumer, and a built-in rate limit. A background thread is not enough, because Cloud Run can throttle the CPU once the response is sent.

**Not moving:** grading, because the learner is waiting for the result anyway; and the BigQuery event copy, until measuring shows it is slow.

---

When an item ships, change its status to Built, clear its rank and renumber the ranks that remain. Status words: **Built** is done and deployed. **Next** is the top five. **Later** is everything after.
