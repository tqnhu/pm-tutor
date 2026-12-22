# Roadmap

PM Tutor, as of 22 December 2026. The same 49 items, grouped two ways: by what a learner can do, and by technical area. Upcoming items have a rank; rank 1 is next. There are no dates, because none were agreed.

> **Why this order.** Deploying the sync comes first, because it is built and learners do not have it yet. The real-model trial follows, because every new case type is tested only against a scripted model and nothing after it is worth building on prompts nobody has read.

## At a glance

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨🟨🟨🟨⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜

🟩 **Built** 26  ·  🟨 **Next** 5  ·  ⬜ **Later** 18  ·  each square is one item

## Upcoming, in priority order

| Rank | | Item | What it is |
| ---: | --- | --- | --- |
| 1 | 🟨 | **Deploy device sync and one database** | Redeploy Cloud Run, then merge, so both addresses use Firestore and unfinished work follows the learner |
| 2 | 🟨 | **Try the new work with the real model** | Run each new case type, the coach and a real sign-in; read the output; tune prompts |
| 3 | 🟨 | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out |
| 4 | 🟨 | **Challenge this score** | Disagree and the tutor re-grades with your argument |
| 5 | 🟨 | **Before and after answers** | Rewrite an answer and see the score change |
| 6 | ⬜ | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong |
| 7 | ⬜ | **Company-style mocks** | The goal stores a style; mocks only use role and level |
| 8 | ⬜ | **Weekly review** | What improved, what slipped, what is due |
| 9 | ⬜ | **Experiment and data reading** | Decide whether to ship from a small data table; needs fixed data sets |
| 10 | ⬜ | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today |
| 11 | ⬜ | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer |
| 12 | ⬜ | **Chat tutor runs the newer case types** | It only picks prioritization, discovery and interview skills |
| 13 | ⬜ | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history |
| 14 | ⬜ | **Desktop layout** | A sidebar for wide screens; six mock-ups done |
| 15 | ⬜ | **Private notes and hints** | A notes box on cases, and hints that cost points |
| 16 | ⬜ | **Objective grading** | Discounts lucky guesses |
| 17 | ⬜ | **Vertex AI evaluation** | Test the grader and verifier prompts |
| 18 | ⬜ | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map |
| 19 | ⬜ | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material |
| 20 | ⬜ | **Cloud Tasks or Pub/Sub** | Slow work off the request |
| 21 | ⬜ | **API Gateway and Cloud Armor** | Rate limits and abuse protection |
| 22 | ⬜ | **Looker Studio dashboard** | On the BigQuery events |
| 23 | ⬜ | **Move the old Vercel history to Firestore** | Grades and skill scores written to Redis before the switch |

## By functionality

What the learner does, sees and keeps.

### Practice and cases

*What the learner does*

🟩🟩🟩🟩🟩🟩🟩⬜⬜⬜⬜  **7 of 11 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Prioritization cases** | Written, verified, then graded |  |
| 🟩 **BUILT** | **Customer interviews** | A simulated customer, up to ten questions |  |
| 🟩 **BUILT** | **Strategy cases** | One recommendation, with assumptions and what you would not do |  |
| 🟩 **BUILT** | **Write a PRD** | Four boxes: problem, goal, non-goals, solution |  |
| 🟩 **BUILT** | **Spot the flaw** | Find what is wrong in flawed material, say why, and fix it |  |
| 🟩 **BUILT** | **Stakeholder pushback** | A four-reply chat with someone who disagrees |  |
| 🟩 **BUILT** | **Case-type switch and pausable timer** | Six types, each with its own draft. The timer shows a suggested time, pauses itself when you are away, stops at 30 minutes and can be turned off |  |
| ⬜ **LATER** | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong | 6 |
| ⬜ **LATER** | **Experiment and data reading** | Decide whether to ship from a small data table; needs fixed data sets | 9 |
| ⬜ **LATER** | **Chat tutor runs the newer case types** | It only picks prioritization, discovery and interview skills | 12 |
| ⬜ **LATER** | **Private notes and hints** | A notes box on cases, and hints that cost points | 15 |

### Interview prep

*Interview goal and mock interviews*

🟩🟩🟩🟩⬜⬜  **4 of 6 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Voice answers and read-aloud** | Dictate answers in mock interviews and pushback, edit the text before sending, and have questions read aloud. Uses the browser's speech, so no new server or key |  |
| 🟩 **BUILT** | **Retakes and improvement view** | Retake a graded case without changing mastery or review dates. History groups attempts per case with chips, bars and a per-skill trend; Progress lists your biggest gains. Full detail is kept for the first attempt and the latest three, older ones keep their scores; capped at 25 attempts. Written cases and customer interviews only, not mock interviews or pushback yet |  |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why |  |
| 🟩 **BUILT** | **Mock interviews** | Four kinds, five questions with follow-ups |  |
| ⬜ **LATER** | **Company-style mocks** | The goal stores a style; mocks only use role and level | 7 |
| ⬜ **LATER** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 11 |

### Feedback and grading

*Scores, comments and answer keys*

🟩🟩🟩🟩🟩🟩🟨🟨🟨⬜⬜  **6 of 11 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Coach dock** | A collapsible coach beside cases, feedback and the interview plan: a nudge, then an explanation; locked until graded conversations are scored; 20 messages a day |  |
| 🟩 **BUILT** | **Quote-backed grading** | Every score quotes the learner's own words |  |
| 🟩 **BUILT** | **Automated tests** | 143 backend (171 with the Firestore emulator) and 139 web, run against a scripted model; plus an evaluation set for the grader and verifier (not yet run on the real model) |  |
| 🟩 **BUILT** | **Newest-first grade reads** | Grades are listed newest first with a limit, and Redis uses a sorted index instead of scanning every key, so History and Progress stay fast as practice history grows |  |
| 🟩 **BUILT** | **Web tests in CI** | CI now runs the backend tests, the web tests and the web build on every push |  |
| 🟨 **NEXT** | **Try the new work with the real model** | Run each new case type, the coach and a real sign-in; read the output; tune prompts | 2 |
| 🟨 **NEXT** | **Challenge this score** | Disagree and the tutor re-grades with your argument | 4 |
| 🟨 **NEXT** | **Before and after answers** | Rewrite an answer and see the score change | 5 |
| 🟩 **BUILT** | **Test Firestore chat save and restore** | Passes on the Firestore emulator, with the other store tests |  |
| ⬜ **LATER** | **Objective grading** | Discounts lucky guesses | 16 |
| ⬜ **LATER** | **Vertex AI evaluation** | Test the grader and verifier prompts | 17 |

### Progress and motivation

*Mastery, reviews and returning*

🟩🟩🟩⬜⬜⬜⬜  **3 of 7 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 24 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| ⬜ **LATER** | **Weekly review** | What improved, what slipped, what is due | 8 |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 13 |
| ⬜ **LATER** | **Looker Studio dashboard** | On the BigQuery events | 22 |
| ⬜ **LATER** | **Move the old Vercel history to Firestore** | Grades and skill scores written to Redis before the switch | 23 |

### Learning content

*What the tutor can teach from*

⬜⬜  **0 of 2 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| ⬜ **LATER** | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map | 18 |
| ⬜ **LATER** | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material | 19 |

### Platform and experience

*Accounts, deploy and screens*

🟩🟩🟩🟩🟩🟩🟨🟨⬜⬜⬜⬜  **6 of 12 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is a second address |  |
| 🟩 **BUILT** | **Readable model errors** | Quota and credit failures say so in plain words |  |
| 🟩 **BUILT** | **Secret Manager for the Gemini key** | The key is never in the code or the image |  |
| 🟨 **NEXT** | **Sync between devices** | Built, not deployed: unfinished cases, drafts and timer follow the learner, with Firestore as the one database behind both addresses | 1 |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 3 |
| ⬜ **LATER** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 10 |
| ⬜ **LATER** | **Desktop layout** | A sidebar for wide screens; six mock-ups done | 14 |
| ⬜ **LATER** | **Cloud Tasks or Pub/Sub** | Slow work off the request | 20 |
| ⬜ **LATER** | **API Gateway and Cloud Armor** | Rate limits and abuse protection | 21 |

## By technical area

What it runs on and how it is checked.

### Agent and model

*Loop, tools, models, prompts*

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨⬜⬜⬜⬜⬜  **9 of 16 built**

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
| 🟨 **NEXT** | **Try the new work with the real model** | Run each new case type, the coach and a real sign-in; read the output; tune prompts | 2 |
| 🟨 **NEXT** | **Challenge this score** | Disagree and the tutor re-grades with your argument | 4 |
| ⬜ **LATER** | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong | 6 |
| ⬜ **LATER** | **Company-style mocks** | The goal stores a style; mocks only use role and level | 7 |
| ⬜ **LATER** | **Experiment and data reading** | Decide whether to ship from a small data table; needs fixed data sets | 9 |
| ⬜ **LATER** | **Chat tutor runs the newer case types** | It only picks prioritization, discovery and interview skills | 12 |
| ⬜ **LATER** | **Objective grading** | Discounts lucky guesses | 16 |

### Web app

*The React app and its screens*

🟩🟩🟩🟩🟩🟩🟩🟨⬜⬜⬜  **7 of 11 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Coach dock** | A collapsible coach beside cases, feedback and the interview plan: a nudge, then an explanation; locked until graded conversations are scored; 20 messages a day |  |
| 🟩 **BUILT** | **Voice answers and read-aloud** | Dictate answers in mock interviews and pushback, edit the text before sending, and have questions read aloud. Uses the browser's speech, so no new server or key |  |
| 🟩 **BUILT** | **Retakes and improvement view** | Retake a graded case without changing mastery or review dates. History groups attempts per case with chips, bars and a per-skill trend; Progress lists your biggest gains. Full detail is kept for the first attempt and the latest three, older ones keep their scores; capped at 25 attempts. Written cases and customer interviews only, not mock interviews or pushback yet |  |
| 🟩 **BUILT** | **Case-type switch and pausable timer** | Six types, each with its own draft. The timer shows a suggested time, pauses itself when you are away, stops at 30 minutes and can be turned off |  |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟨 **NEXT** | **Before and after answers** | Rewrite an answer and see the score change | 5 |
| ⬜ **LATER** | **Weekly review** | What improved, what slipped, what is due | 8 |
| ⬜ **LATER** | **Desktop layout** | A sidebar for wide screens; six mock-ups done | 14 |
| ⬜ **LATER** | **Private notes and hints** | A notes box on cases, and hints that cost points | 15 |

### Data and storage

*Learner state and events*

🟩🟩🟩🟩🟨⬜⬜⬜⬜⬜⬜  **4 of 11 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 24 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| 🟩 **BUILT** | **Newest-first grade reads** | Grades are listed newest first with a limit, and Redis uses a sorted index instead of scanning every key, so History and Progress stay fast as practice history grows |  |
| 🟨 **NEXT** | **Sync between devices** | Built, not deployed: unfinished cases, drafts and timer follow the learner, with Firestore as the one database behind both addresses | 1 |
| ⬜ **LATER** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 10 |
| ⬜ **LATER** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 11 |
| ⬜ **LATER** | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map | 18 |
| ⬜ **LATER** | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material | 19 |
| ⬜ **LATER** | **Looker Studio dashboard** | On the BigQuery events | 22 |
| ⬜ **LATER** | **Move the old Vercel history to Firestore** | Grades and skill scores written to Redis before the switch | 23 |

### Cloud and delivery

*Where it runs*

🟩🟩🟩🟨⬜⬜⬜  **3 of 7 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is a second address |  |
| 🟩 **BUILT** | **Secret Manager for the Gemini key** | The key is never in the code or the image |  |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 3 |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 13 |
| ⬜ **LATER** | **Cloud Tasks or Pub/Sub** | Slow work off the request | 20 |
| ⬜ **LATER** | **API Gateway and Cloud Armor** | Rate limits and abuse protection | 21 |

### Quality and testing

*Tests and checks*

🟩🟩🟩⬜  **3 of 4 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Automated tests** | 143 backend (171 with the Firestore emulator) and 139 web, run against a scripted model; plus an evaluation set for the grader and verifier (not yet run on the real model) |  |
| 🟩 **BUILT** | **Web tests in CI** | CI now runs the backend tests, the web tests and the web build on every push |  |
| 🟩 **BUILT** | **Test Firestore chat save and restore** | Passes on the Firestore emulator, with the other store tests |  |
| ⬜ **LATER** | **Vertex AI evaluation** | Test the grader and verifier prompts | 17 |

---

When an item ships, change its status to Built, clear its rank and renumber the ranks that remain. Status words: **Built** is done and deployed. **Next** is the top five. **Later** is everything after.
