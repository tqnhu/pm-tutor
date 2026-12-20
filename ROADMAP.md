# Roadmap

PM Tutor, as of 20 December 2026. The same 33 items, grouped two ways: by what a learner can do, and by technical area. Upcoming items have a rank; rank 1 is next. There are no dates, because none were agreed.

> **Why this order.** The real-model trial comes first, because every new case type is tested only against a scripted model and nothing after it is worth building on prompts nobody has read.

## At a glance

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨🟨🟨🟨⬜⬜⬜⬜⬜⬜⬜⬜⬜

🟩 **Built** 19  ·  🟨 **Next** 5  ·  ⬜ **Later** 9  ·  each square is one item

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

## By functionality

What the learner does, sees and keeps.

### Practice and cases

🟩🟩🟩🟩🟩🟩🟩🟨⬜⬜  **7 of 10 built**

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

### Interview prep

🟩🟩⬜⬜  **2 of 4 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why |  |
| 🟩 **BUILT** | **Mock interviews** | Four kinds, five questions with follow-ups |  |
| ⬜ **LATER** | **Company-style mocks** | The goal stores a style; mocks only use role and level | 7 |
| ⬜ **LATER** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 12 |

### Feedback and grading

🟩🟩🟨🟨🟨⬜⬜  **2 of 7 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Quote-backed grading** | Every score quotes the learner's own words |  |
| 🟩 **BUILT** | **Automated tests** | 76 backend and 71 web, run against a scripted model |  |
| 🟨 **NEXT** | **Try the new work with the real model** | Run each new case type and a real sign-in; read the output; tune prompts | 1 |
| 🟨 **NEXT** | **Challenge this score** | Disagree and the tutor re-grades with your argument | 3 |
| 🟨 **NEXT** | **Before and after answers** | Rewrite an answer and see the score change | 4 |
| ⬜ **LATER** | **Run the web tests in CI** | CI runs the backend tests and the web build, not `npm test` | 6 |
| ⬜ **LATER** | **Test Firestore chat save and restore** | Tested on memory and Redis only | 8 |

### Progress and motivation

🟩🟩🟩⬜⬜  **3 of 5 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 24 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| ⬜ **LATER** | **Weekly review** | What improved, what slipped, what is due | 9 |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 14 |

### Platform and experience

🟩🟩🟩🟩🟩🟨⬜  **5 of 7 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is the demo |  |
| 🟩 **BUILT** | **Readable model errors** | Quota and credit failures say so in plain words |  |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 2 |
| ⬜ **LATER** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 11 |

## By technical area

What it runs on and how it is checked.

### Agent and model

🟩🟩🟩🟩🟩🟩🟩🟩🟩🟨🟨🟨⬜⬜⬜  **9 of 15 built**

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

### Web app

🟩🟩🟩🟩🟨⬜  **4 of 6 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Case-type switch and pausable timer** | Six types, each with its own draft and clock |  |
| 🟩 **BUILT** | **Goal and adaptive countdown plan** | Due skills first, strong skills drop out, each day says why |  |
| 🟩 **BUILT** | **Progress and History** | Mastery, due reviews, past answers with scores |  |
| 🟩 **BUILT** | **Sample case on the sign-in page** | Written before sign-in, graded after |  |
| 🟨 **NEXT** | **Before and after answers** | Rewrite an answer and see the score change | 4 |
| ⬜ **LATER** | **Weekly review** | What improved, what slipped, what is due | 9 |

### Data and storage

🟩🟩🟩⬜⬜  **3 of 5 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Mastery and review dates** | 24 skills, a fixed rule in code |  |
| 🟩 **BUILT** | **Event copy to BigQuery** | Learner ids hashed |  |
| 🟩 **BUILT** | **Chat state kept in the store** | Any Cloud Run instance can continue a chat |  |
| ⬜ **LATER** | **Stop chat overwrites between instances** | A version check on save; two simultaneous saves can clash today | 11 |
| ⬜ **LATER** | **Answer bank and timed mock** | Save your best answers; an optional time limit per answer | 12 |

### Cloud and delivery

🟩🟩🟨⬜  **2 of 4 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Google sign-in** | Firebase token checked by the API |  |
| 🟩 **BUILT** | **Cloud Run and Vercel** | Cloud Run is the main home (up to 3 instances); Vercel is the demo |  |
| 🟨 **NEXT** | **Billing budget alert, and a billed key** | Free-tier inputs may be used by Google, and the key can run out | 2 |
| ⬜ **LATER** | **Reminders, streaks, then export** | A nudge when a review is due; streak, level and points; download history | 14 |

### Quality and testing

🟩⬜⬜  **1 of 3 built**

| Status | Item | Detail | Rank |
| --- | --- | --- | ---: |
| 🟩 **BUILT** | **Automated tests** | 76 backend and 71 web, run against a scripted model |  |
| ⬜ **LATER** | **Run the web tests in CI** | CI runs the backend tests and the web build, not `npm test` | 6 |
| ⬜ **LATER** | **Test Firestore chat save and restore** | Tested on memory and Redis only | 8 |

---

When an item ships, change its status to Built, clear its rank and renumber the ranks that remain. Status words: **Built** is done and deployed. **Next** is the top five. **Later** is everything after.
