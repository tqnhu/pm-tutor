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
  identitytoolkit.googleapis.com secretmanager.googleapis.com logging.googleapis.com cloudtrace.googleapis.com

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
gcloud secrets create gemini-api-key --replication-policy=automatic 2>/dev/null || echo "secret exists"
echo "Gemini key: create a free key in Google AI Studio, then add it as a version of the secret (not in chat or git):"
echo "  Console > Security > Secret Manager > gemini-api-key > New version, or: printf %s \"\$KEY\" | gcloud secrets versions add gemini-api-key --data-file=-"
echo "Google sign-in (one-time, in the console): Firebase console > Add project (pick this one) > Authentication > Get started >"
echo "  Sign-in method > Google > Enable. Then Project settings > Your apps > add a Web app and copy its apiKey."
echo "  After the first deploy, add the Cloud Run URL (and the Vercel domain, if used) under Authentication > Settings > Authorized domains."
echo "Done. Set a budget alert in Billing > Budgets (LLM calls and Cloud Run are the costs to watch)."
echo "Then run ./deploy/deploy.sh"
