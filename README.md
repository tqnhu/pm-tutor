# PM tutor

An adaptive tutor for adult learners who want to get better at product management: practice cases, feedback scored against a rubric, a skill map that schedules reviews, and interview preparation with mock interviews.

- `backend/`: Python agent loop (nine tools, a learner model, quote-validated grading) and a FastAPI app. Storage is in memory or Firestore. The model is Claude via Vertex AI or the Anthropic API.
- `web/`: mobile-first React app in the Butter Hatch style.
- `design/tokens.json`: the one place theme values live. See `DESIGN.md`.

## Run it

```bash
# API
cd backend && python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
pytest                                   # 25 tests, no model calls
uvicorn pm_tutor.api:app --reload        # http://localhost:8000

# Web (second terminal)
cd web && npm install && npm run dev     # http://localhost:5173, proxies /api to :8000
```

The skill map and today's pick work without a model. "Start practice" calls the tutor and needs Vertex AI credentials (`GOOGLE_CLOUD_PROJECT`) or `ANTHROPIC_API_KEY`; without them the API answers 503 and the app says so.

## Status

| Area | State |
| --- | --- |
| Agent loop, tools, learner model, interview prep | Built and tested (fake model) |
| HTTP API: health, skills, today, chat, end | Built and tested |
| Web: Today, Skills, tab bar, theme tokens | Built |
| Web: Practice, Feedback, Path, Interview week, Mock interview, Set a goal | Designed, not built |
| Streak, level and points | Designed, not stored yet |
| Cloud Run + Firestore + Vertex AI deploy | Planned |

## Next

1. Practice screen: case, notes, ask a question, timer, save draft, submit (needs structured case and grade endpoints).
2. Feedback screen from a grade.
3. Store streak, level and points, then show them on Today.
4. Goal setup, then Interview week and Mock interview.
5. Deploy to Cloud Run.
