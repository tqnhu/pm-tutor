#!/usr/bin/env bash
# One-time Google Cloud setup. Run it yourself after `gcloud auth login`:
#   PROJECT=my-project REGION=europe-west1 ./deploy/setup.sh
# Creates: Firestore, a BigQuery table for learning analytics, a runtime service account
# with only the roles the app needs, an Artifact Registry repo, and a budget reminder.
set -euo pipefail
: "${PROJECT:?set PROJECT}"; REGION="${REGION:-europe-west1}"
SA="pm-tutor-run@${PROJECT}.iam.gserviceaccount.com"
gcloud config set project "$PROJECT"

gcloud services enable run.googleapis.com firestore.googleapis.com aiplatform.googleapis.com \
  bigquery.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  identitytoolkit.googleapis.com secretmanager.googleapis.com logging.googleapis.com cloudtrace.googleapis.com \
  cloudtasks.googleapis.com cloudscheduler.googleapis.com

gcloud firestore databases create --location="$REGION" 2>/dev/null || echo "Firestore already exists"
# The case pool is read with equality filters on type, difficulty and retired plus an order on rand.
gcloud firestore indexes composite create --collection-group=case_pool --query-scope=collection \
  --field-config=field-path=type,order=ascending --field-config=field-path=difficulty,order=ascending \
  --field-config=field-path=retired,order=ascending --field-config=field-path=rand,order=ascending \
  2>/dev/null || echo "case_pool index exists"
bq --location="$REGION" mk -d "${PROJECT}:pm_tutor" 2>/dev/null || echo "dataset exists"
bq mk -t --schema deploy/bq_schema.json --time_partitioning_field ts "${PROJECT}:pm_tutor.events" 2>/dev/null || echo "table exists"
gcloud artifacts repositories create pm-tutor --repository-format=docker --location="$REGION" 2>/dev/null || echo "repo exists"

gcloud iam service-accounts create pm-tutor-run --display-name="PM tutor runtime" 2>/dev/null || echo "service account exists"
for role in roles/datastore.user roles/aiplatform.user roles/bigquery.dataEditor roles/bigquery.jobUser \
            roles/secretmanager.secretAccessor roles/logging.logWriter roles/cloudtrace.agent; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$role" --condition=None >/dev/null
done
# Pool top-ups: one at a time and about three a minute, to stay inside the model quota.
QUEUE_ARGS=(--location="$REGION" --max-concurrent-dispatches=1 --max-dispatches-per-second=0.05 --max-attempts=3 --min-backoff=60s)
gcloud tasks queues create pm-tutor-pool "${QUEUE_ARGS[@]}" 2>/dev/null || gcloud tasks queues update pm-tutor-pool "${QUEUE_ARGS[@]}"
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role=roles/cloudtasks.enqueuer --condition=None >/dev/null
# The app signs each task as its own service account, so it needs permission to act as itself.
gcloud iam service-accounts add-iam-policy-binding "$SA" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountUser >/dev/null
# Account deletion removes the learner's Google sign-in. The app gets that one permission and no other, on the
# project that holds Firebase Authentication (set FIREBASE_PROJECT if it is not PROJECT).
FIREBASE_PROJECT="${FIREBASE_PROJECT:-$PROJECT}"
gcloud services enable identitytoolkit.googleapis.com --project "$FIREBASE_PROJECT"
gcloud iam roles create pmTutorDeleteUser --project "$FIREBASE_PROJECT" --title="PM tutor: delete a sign-in" \
  --permissions=firebaseauth.users.delete 2>/dev/null || echo "delete-user role exists"
gcloud projects add-iam-policy-binding "$FIREBASE_PROJECT" --member="serviceAccount:$SA" \
  --role="projects/${FIREBASE_PROJECT}/roles/pmTutorDeleteUser" --condition=None >/dev/null
gcloud secrets create gemini-api-key --replication-policy=automatic 2>/dev/null || echo "secret exists"
echo "Gemini key: create a free key in Google AI Studio, then add it as a version of the secret (not in chat or git):"
echo "  Console > Security > Secret Manager > gemini-api-key > New version, or: printf %s \"\$KEY\" | gcloud secrets versions add gemini-api-key --data-file=-"
echo "Google sign-in (one-time, in the console): Firebase console > Add project (pick this one) > Authentication > Get started >"
echo "  Sign-in method > Google > Enable. Then Project settings > Your apps > add a Web app and copy its apiKey."
echo "  After the first deploy, add the Cloud Run URL (and the Vercel domain, if used) under Authentication > Settings > Authorized domains."
echo "Done. Set a budget alert in Billing > Budgets (LLM calls and Cloud Run are the costs to watch)."
echo "Then run ./deploy/deploy.sh"
