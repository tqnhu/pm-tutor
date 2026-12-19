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
  identitytoolkit.googleapis.com logging.googleapis.com cloudtrace.googleapis.com

gcloud firestore databases create --location="$REGION" 2>/dev/null || echo "Firestore already exists"
bq --location="$REGION" mk -d "${PROJECT}:pm_tutor" 2>/dev/null || echo "dataset exists"
bq mk -t --schema deploy/bq_schema.json --time_partitioning_field ts "${PROJECT}:pm_tutor.events" 2>/dev/null || echo "table exists"
gcloud artifacts repositories create pm-tutor --repository-format=docker --location="$REGION" 2>/dev/null || echo "repo exists"

gcloud iam service-accounts create pm-tutor-run --display-name="PM tutor runtime" 2>/dev/null || echo "service account exists"
for role in roles/datastore.user roles/aiplatform.user roles/bigquery.dataEditor roles/bigquery.jobUser \
            roles/logging.logWriter roles/cloudtrace.agent; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$role" --condition=None >/dev/null
done
echo "Google sign-in (one-time, in the console): Firebase console > Add project (pick this one) > Authentication > Get started >"
echo "  Sign-in method > Google > Enable. Then Project settings > Your apps > add a Web app and copy its apiKey."
echo "  After the first deploy, add the Cloud Run URL under Authentication > Settings > Authorized domains."
echo "Done. Set a budget alert in Billing > Budgets (LLM calls and Cloud Run are the costs to watch)."
echo "Claude on Vertex AI must be enabled once in Model Garden for the project; then run ./deploy/deploy.sh"
