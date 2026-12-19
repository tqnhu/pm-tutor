#!/usr/bin/env bash
# Build the image and deploy to Cloud Run:  PROJECT=my-project REGION=europe-west1 ./deploy/deploy.sh
set -euo pipefail
: "${PROJECT:?set PROJECT}"; REGION="${REGION:-europe-west1}"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/pm-tutor/app:$(git rev-parse --short HEAD 2>/dev/null || date +%s)"
# Google sign-in: Firebase web config from Console > Project settings > Your apps (public values).
: "${FIREBASE_API_KEY:?set FIREBASE_API_KEY (web api key of the Firebase web app)}"
gcloud builds submit --project "$PROJECT" --config deploy/cloudbuild.yaml \
  --substitutions "_IMAGE=${IMAGE},_FB_KEY=${FIREBASE_API_KEY},_FB_DOMAIN=${PROJECT}.firebaseapp.com,_FB_PROJECT=${PROJECT}" .
gcloud run deploy pm-tutor --project "$PROJECT" --region "$REGION" --image "$IMAGE" \
  --service-account "pm-tutor-run@${PROJECT}.iam.gserviceaccount.com" \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT},LLM_BACKEND=vertex,VERTEX_REGION=${VERTEX_REGION:-us-east5},TUTOR_MODEL=${TUTOR_MODEL:?set TUTOR_MODEL to a Claude model enabled on Vertex},PM_TUTOR_STORE=firestore,FIREBASE_PROJECT_ID=${PROJECT},PM_TUTOR_BQ_TABLE=${PROJECT}.pm_tutor.events" \
  --max-instances 1 --memory 512Mi --allow-unauthenticated
# No API keys are stored: the service account's identity is used for Vertex AI, Firestore and BigQuery.
# --max-instances 1: chat conversations are held in instance memory, so keep one instance until they move to the store.
# --allow-unauthenticated is for a demo. Add Identity Platform / IAP before real learners use it.
