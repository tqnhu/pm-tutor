#!/usr/bin/env bash
# Build the image and deploy to Cloud Run:  PROJECT=my-project REGION=europe-west1 ./deploy/deploy.sh
set -euo pipefail
: "${PROJECT:?set PROJECT}"; REGION="${REGION:-europe-west1}"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/pm-tutor/app:$(git rev-parse --short HEAD 2>/dev/null || date +%s)"
# Google sign-in: Firebase web config from Console > Project settings > Your apps (public values).
FIREBASE_PROJECT="${FIREBASE_PROJECT:-$PROJECT}"  # the Firebase project that owns the API key (may differ from PROJECT)
: "${FIREBASE_API_KEY:?set FIREBASE_API_KEY (web api key of the Firebase web app)}"
gcloud builds submit --project "$PROJECT" --config deploy/cloudbuild.yaml \
  --substitutions "_IMAGE=${IMAGE},_FB_KEY=${FIREBASE_API_KEY},_FB_DOMAIN=${FIREBASE_PROJECT}.firebaseapp.com,_FB_PROJECT=${FIREBASE_PROJECT}" .
# LLM_BACKEND=gemini uses the API key secret; LLM_BACKEND=gemini-vertex uses the service account (no key).
[ "${LLM_BACKEND:-gemini}" = gemini ] && SECRETS_ARG="--set-secrets GEMINI_API_KEY=gemini-api-key:latest" || SECRETS_ARG=""
SA="pm-tutor-run@${PROJECT}.iam.gserviceaccount.com"
NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
SERVICE_URL="https://pm-tutor-${NUMBER}.${REGION}.run.app"
TASK_ENV="PM_TUTOR_TASKS_QUEUE=projects/${PROJECT}/locations/${REGION}/queues/pm-tutor-pool,PM_TUTOR_TASKS_URL=${SERVICE_URL},PM_TUTOR_TASKS_SA=${SA}"
ENV_VARS="GOOGLE_CLOUD_PROJECT=${PROJECT},LLM_BACKEND=${LLM_BACKEND:-gemini},VERTEX_LOCATION=${VERTEX_LOCATION:-global},TUTOR_MODEL=${TUTOR_MODEL:-gemini-3.5-flash},PM_TUTOR_STORE=firestore,FIREBASE_PROJECT_ID=${FIREBASE_PROJECT},PM_TUTOR_BQ_TABLE=${PROJECT}.pm_tutor.events,TOTAL_DAILY_CAP=${TOTAL_DAILY_CAP:-500}"
gcloud run deploy pm-tutor --project "$PROJECT" --region "$REGION" --image "$IMAGE" \
  --service-account "$SA" \
  --set-env-vars "${ENV_VARS},${TASK_ENV}" \
  ${SECRETS_ARG} \
  --max-instances "${MAX_INSTANCES:-3}" --memory 512Mi --allow-unauthenticated
# Fill the case pool once a day: a Cloud Run job on the same image, started by Cloud Scheduler.
gcloud run jobs deploy pm-tutor-pool --project "$PROJECT" --region "$REGION" --image "$IMAGE" \
  --service-account "$SA" --set-env-vars "$ENV_VARS" ${SECRETS_ARG} \
  --command python --args=-m,pm_tutor.pool,--target,10,--pause,4.5 \
  --task-timeout 3600 --max-retries 0 --memory 512Mi
gcloud run jobs add-iam-policy-binding pm-tutor-pool --project "$PROJECT" --region "$REGION" \
  --member="serviceAccount:$SA" --role=roles/run.invoker >/dev/null
SCHEDULE_ARGS=(--project "$PROJECT" --location "$REGION" --schedule "${POOL_SCHEDULE:-17 3 * * *}" --http-method POST
  --uri "https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/jobs/pm-tutor-pool:run"
  --oauth-service-account-email "$SA")
gcloud scheduler jobs describe pm-tutor-pool --project "$PROJECT" --location "$REGION" >/dev/null 2>&1 \
  && gcloud scheduler jobs update http pm-tutor-pool "${SCHEDULE_ARGS[@]}" \
  || gcloud scheduler jobs create http pm-tutor-pool "${SCHEDULE_ARGS[@]}"
# The Gemini key lives in Secret Manager (secret gemini-api-key); Firestore and BigQuery use the service account's identity.
# --max-instances caps cost. Chats, cases and interviews are all kept in Firestore, so any instance can serve any request.
# Two requests for the same learner at the same instant can overwrite each other's chat save; fine for one person at a time.
# --allow-unauthenticated is for a demo. Add Identity Platform / IAP before real learners use it.
