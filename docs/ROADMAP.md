# Roadmap

PM Tutor, as of 20 December 2026. The same 43 items, grouped two ways: by what a learner can do, and by technical area. Upcoming items have a rank; rank 1 is next. There are no dates, because none were agreed.

> **Why this order.** The real-model trial comes first, because every new case type is tested only against a scripted model and nothing after it is worth building on prompts nobody has read.

## At a glance

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨🟨🟨🟨⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜⬜

🟩 **Built** 20  ·  🟨 **Next** 5  ·  ⬜ **Later** 18  ·  each square is one item

## Upcoming, in priority order

| Rank | | Item | What it is |
| ---: | --- | --- | --- |
| 1 | 🟨 | **Try the new work with the real model** | Run each new case type and a real sign-in; read the output; tune prompts |
| 2 | 🟨 | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out |
| 3 | 🟨 | **Challenge this score** | Disagree and the tutor re-grades with your argument |
| 4 | 🟨 | **Before and after answers** | Rewrite an answer and see the score change |
| 5 | 🟨 | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong |
| 6 | ⬜ | **Run the web tests in CI** | CI runs the backend tests and the web build, not `npm test` |
| 7 | ⬜ | **Company-style mocks** | The goal stores a style; mocks only use role and level |
| 8 | ⬜ | **Test Firestore chat save and restore** | Tested on memory and Redis only |
| 9 | ⬜ | **Weekly review** | What improved, what slipped, what is due |
| 10 | ⬜ | **Experiment and data reading** | Decide whether to ship from a small data table; needs fixed data sets |
| 11 | ⬜ | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today |
| 12 | ⬜ | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer |
| 13 | ⬜ | **Chat tutor runs the newer case types** | It only picks prioritization, discovery and interview skills |
| 14 | ⬜ | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history |
| 15 | ⬜ | **Desktop layout** | A sidebar for wide screens; six mock-ups done |
| 16 | ⬜ | **Private notes and hints** | A notes box on cases, and hints that cost points |
| 17 | ⬜ | **Objective grading** | Discounts lucky guesses |
| 18 | ⬜ | **Vertex AI evaluation** | Test the grader and verifier prompts |
| 19 | ⬜ | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map |
| 20 | ⬜ | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material |
| 21 | ⬜ | **Cloud Tasks or Pub/Sub** | Slow work off the request |
| 22 | ⬜ | **API Gateway and Cloud Armor** | Rate limits and abuse protection |
| 23 | ⬜ | **Looker Studio dashboard** | On the BigQuery events |

## By functionality

What the learner does, sees and keeps.

### Practice and cases

*What the learner does*

🟩🟩🟩🟩🟩🟩🟩🟨⬜⬜⬜  **7 of 11 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Prioritization cases** | Written, verified, then graded |  |
| 🟩 **BUILT** | **Customer interviews** | A simulated customer, up to ten questions |  |
| 🟩 **BUILT** | **Strategy cases** | One recommendation, with assumptions and what you would not do |  |
| 🟩 **BUILT** | **Write a PRD** | Four boxes: problem, goal, non-goals, solution |  |
| 🟩 **BUILT** | **Spot the flaw** | Find what is wrong in flawed material, say why, and fix it |  |
| 🟩 **BUILT** | **Stakeholder pushback** | A four-reply chat with someone who disagrees |  |
| 🟩 **BUILT** | **Case-type switch and pausable timer** | Six types, each with its own draft and clock |  |
| 🟨 **NEXT** | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong | 5 |
| ⬜ **LATER** | **Experiment and data reading** | Decide whether to ship from a small data table; needs fixed data sets | 10 |
| ⬜ **LATER** | **Chat tutor runs the newer case types** | It only picks prioritization, discovery and interview skills | 13 |
| ⬜ **LATER** | **Private notes and hints** | A notes box on cases, and hints that cost points | 16 |

### Interview prep

*Interview goal and mock interviews*

🟩🟩⬜⬜  **2 of 4 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why |  |
| 🟩 **BUILT** | **Mock interviews** | Four kinds, five questions with follow-ups |  |
| ⬜ **LATER** | **Company-style mocks** | The goal stores a style; mocks only use role and level | 7 |
| ⬜ **LATER** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 12 |

### Feedback and grading

*Scores, comments and answer keys*

🟩🟩🟨🟨🟨⬜⬜⬜⬜  **2 of 9 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Quote-backed grading** | Every score quotes the learner's own words |  |
| 🟩 **BUILT** | **Automated tests** | 76 backend and 71 web, run against a scripted model |  |
| 🟨 **NEXT** | **Try the new work with the real model** | Run each new case type and a real sign-in; read the output; tune prompts | 1 |
| 🟨 **NEXT** | **Challenge this score** | Disagree and the tutor re-grades with your argument | 3 |
| 🟨 **NEXT** | **Before and after answers** | Rewrite an answer and see the score change | 4 |
| ⬜ **LATER** | **Run the web tests in CI** | CI runs the backend tests and the web build, not `npm test` | 6 |
| ⬜ **LATER** | **Test Firestore chat save and restore** | Tested on memory and Redis only | 8 |
| ⬜ **LATER** | **Objective grading** | Discounts lucky guesses | 17 |
| ⬜ **LATER** | **Vertex AI evaluation** | Test the grader and verifier prompts | 18 |

### Progress and motivation

*Mastery, reviews and returning*

🟩🟩🟩⬜⬜⬜  **3 of 6 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 24 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| ⬜ **LATER** | **Weekly review** | What improved, what slipped, what is due | 9 |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 14 |
| ⬜ **LATER** | **Looker Studio dashboard** | On the BigQuery events | 23 |

### Learning content

*What the tutor can teach from*

⬜⬜  **0 of 2 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| ⬜ **LATER** | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map | 19 |
| ⬜ **LATER** | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material | 20 |

### Platform and experience

*Accounts, deploy and screens*

🟩🟩🟩🟩🟩🟩🟨⬜⬜⬜⬜  **6 of 11 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is the demo |  |
| 🟩 **BUILT** | **Readable model errors** | Quota and credit failures say so in plain words |  |
| 🟩 **BUILT** | **Secret Manager for the Gemini key** | The key is never in the code or the image |  |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 2 |
| ⬜ **LATER** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 11 |
| ⬜ **LATER** | **Desktop layout** | A sidebar for wide screens; six mock-ups done | 15 |
| ⬜ **LATER** | **Cloud Tasks or Pub/Sub** | Slow work off the request | 21 |
| ⬜ **LATER** | **API Gateway and Cloud Armor** | Rate limits and abuse protection | 22 |

## By technical area

What it runs on and how it is checked.

### Agent and model

*Loop, tools, models, prompts*

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨🟨⬜⬜⬜⬜  **9 of 16 built**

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
| 🟨 **NEXT** | **Try the new work with the real model** | Run each new case type and a real sign-in; read the output; tune prompts | 1 |
| 🟨 **NEXT** | **Challenge this score** | Disagree and the tutor re-grades with your argument | 3 |
| 🟨 **NEXT** | **Metrics and success cases** | Pick a metric, a guardrail and what would prove you wrong | 5 |
| ⬜ **LATER** | **Company-style mocks** | The goal stores a style; mocks only use role and level | 7 |
| ⬜ **LATER** | **Experiment and data reading** | Decide whether to ship from a small data table; needs fixed data sets | 10 |
| ⬜ **LATER** | **Chat tutor runs the newer case types** | It only picks prioritization, discovery and interview skills | 13 |
| ⬜ **LATER** | **Objective grading** | Discounts lucky guesses | 17 |

### Web app

*The React app and its screens*

🟩🟩🟩🟩🟨⬜⬜⬜  **4 of 8 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Case-type switch and pausable timer** | Six types, each with its own draft and clock |  |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟨 **NEXT** | **Before and after answers** | Rewrite an answer and see the score change | 4 |
| ⬜ **LATER** | **Weekly review** | What improved, what slipped, what is due | 9 |
| ⬜ **LATER** | **Desktop layout** | A sidebar for wide screens; six mock-ups done | 15 |
| ⬜ **LATER** | **Private notes and hints** | A notes box on cases, and hints that cost points | 16 |

### Data and storage

*Learner state and events*

🟩🟩🟩⬜⬜⬜⬜⬜  **3 of 8 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 24 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| ⬜ **LATER** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 11 |
| ⬜ **LATER** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 12 |
| ⬜ **LATER** | **Question bank and exam mode** | Timed sessions, a syllabus-based skill map | 19 |
| ⬜ **LATER** | **Course uploads** | Cloud Storage and Vertex AI Search, so the tutor can teach from your own material | 20 |
| ⬜ **LATER** | **Looker Studio dashboard** | On the BigQuery events | 23 |

### Cloud and delivery

*Where it runs*

🟩🟩🟩🟨⬜⬜⬜  **3 of 7 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is the demo |  |
| 🟩 **BUILT** | **Secret Manager for the Gemini key** | The key is never in the code or the image |  |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 2 |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 14 |
| ⬜ **LATER** | **Cloud Tasks or Pub/Sub** | Slow work off the request | 21 |
| ⬜ **LATER** | **API Gateway and Cloud Armor** | Rate limits and abuse protection | 22 |

### Quality and testing

*Tests and checks*

🟩⬜⬜⬜  **1 of 4 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Automated tests** | 76 backend and 71 web, run against a scripted model |  |
| ⬜ **LATER** | **Run the web tests in CI** | CI runs the backend tests and the web build, not `npm test` | 6 |
| ⬜ **LATER** | **Test Firestore chat save and restore** | Tested on memory and Redis only | 8 |
| ⬜ **LATER** | **Vertex AI evaluation** | Test the grader and verifier prompts | 18 |

---

When an item ships, change its status to Built, clear its rank and renumber the ranks that remain. Status words: **Built** is done and deployed. **Next** is the top five. **Later** is everything after.
