# Cloud Run image: builds the web app, then serves it and the API from one FastAPI process.
FROM node:22-slim AS web
WORKDIR /w
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
COPY design/ /design/
# Public Firebase web config for Google sign-in (not secrets). Empty means no login.
ARG VITE_FIREBASE_API_KEY=
ARG VITE_FIREBASE_AUTH_DOMAIN=
ARG VITE_FIREBASE_PROJECT_ID=
RUN npm run build

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PM_TUTOR_WEB_DIR=/app/web PM_TUTOR_STORE=firestore
WORKDIR /app
COPY backend/requirements.txt ./
RUN grep -v '^pytest' requirements.txt | pip install --no-cache-dir -r /dev/stdin
COPY backend/pm_tutor ./pm_tutor
COPY --from=web /w/dist ./web
RUN useradd -r app && chown -R app /app
USER app
CMD exec uvicorn pm_tutor.api:app --host 0.0.0.0 --port ${PORT:-8080}
