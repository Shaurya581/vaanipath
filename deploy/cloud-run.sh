#!/usr/bin/env bash
# Publishes VaaniPath (app and API together) to Google Cloud Run with live Gemini answers.
# Usage: deploy/cloud-run.sh PROJECT_ID [REGION]
# The Gemini key goes from backend/.env straight into Secret Manager. It is never printed.
set -euo pipefail

PROJECT="${1:?Usage: deploy/cloud-run.sh PROJECT_ID [REGION]}"
REGION="${2:-us-central1}"
SERVICE=vaanipath
SECRET=vaanipath-gemini
RUNTIME="vaanipath-run@${PROJECT}.iam.gserviceaccount.com"
cd "$(dirname "$0")/.."

g() { gcloud --project "$PROJECT" --quiet "$@"; }
gemini_key() {
  node --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { parseEnv } from "node:util";
    const key = parseEnv(readFileSync("backend/.env", "utf8")).GEMINI_API_KEY?.trim();
    if (!key) { console.error("backend/.env has no GEMINI_API_KEY"); process.exit(1); }
    process.stdout.write(key);'
}

echo "1/5 Turning on the Google services the app needs"
g services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com secretmanager.googleapis.com

echo "2/5 Creating a service account that can read one secret and nothing else"
g iam service-accounts describe "$RUNTIME" >/dev/null 2>&1 ||
  g iam service-accounts create vaanipath-run --display-name "VaaniPath on Cloud Run"

echo "3/5 Storing the Gemini key in Secret Manager"
g secrets describe "$SECRET" >/dev/null 2>&1 ||
  g secrets create "$SECRET" --replication-policy automatic
if ! cmp -s <(gemini_key) <(g secrets versions access latest --secret "$SECRET" 2>/dev/null); then
  gemini_key | g secrets versions add "$SECRET" --data-file=- >/dev/null
fi
VERSION="$(g secrets versions list "$SECRET" --filter state=ENABLED --sort-by ~createTime \
  --limit 1 --format 'value(name.basename())')"
for attempt in 1 2 3 4 5 6; do
  # A new service account can take a few seconds to become visible.
  g secrets add-iam-policy-binding "$SECRET" --member "serviceAccount:$RUNTIME" \
    --role roles/secretmanager.secretAccessor >/dev/null && break
  [ "$attempt" = 6 ] && exit 1
  sleep 5
done

NUMBER="$(g projects describe "$PROJECT" --format 'value(projectNumber)')"
g projects add-iam-policy-binding "$PROJECT" --condition None --role roles/run.builder \
  --member "serviceAccount:${NUMBER}-compute@developer.gserviceaccount.com" >/dev/null

echo "4/5 Building and publishing (a few minutes)"
URL="https://${SERVICE}-${NUMBER}.${REGION}.run.app"
# Guest sessions live in memory, so exactly one instance may run.
g run deploy "$SERVICE" --source . --region "$REGION" --allow-unauthenticated \
  --service-account "$RUNTIME" --set-secrets "GEMINI_API_KEY=${SECRET}:${VERSION}" \
  --set-env-vars "NODE_ENV=production,AI_MODE=gemini,ENABLE_DEMO_MODE=true,TRUST_PROXY_HOPS=1,FRONTEND_ORIGIN=${URL}" \
  --min-instances 0 --max-instances 1 --concurrency 40 --cpu 1 --memory 2Gi --cpu-boost --timeout 60

echo "5/5 Checking the live app"
curl -fsS --max-time 60 "$URL/api/health"
echo
curl -fsS --max-time 60 "$URL/" | grep -q 'id="root"' && echo "Live: $URL"
