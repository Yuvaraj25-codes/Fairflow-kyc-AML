#!/usr/bin/env bash
# =============================================================================
# FairFlow — One-Command Google Cloud Run + GitHub Actions Setup Script
# Run locally after `gcloud auth login` and (optionally) `gh auth login`.
#
# Usage:
#   GCP_PROJECT_ID="your-gcp-project" \
#   GITHUB_REPO="owner/repo" \
#   GCP_REGION="us-central1" \
#   bash scripts/setup-gcp-cloudrun.sh
# =============================================================================
set -euo pipefail

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID before running this script.}"
: "${GITHUB_REPO:?Set GITHUB_REPO (format: owner/repo) before running this script.}"
GCP_REGION="${GCP_REGION:-us-central1}"
SA_NAME="fairflow-deployer"
POOL_NAME="github-actions-pool"
PROVIDER_NAME="github-oidc-provider"

echo "==> Configuring GCP project: ${GCP_PROJECT_ID} (${GCP_REGION})"
gcloud config set project "${GCP_PROJECT_ID}"
PROJECT_NUMBER="$(gcloud projects describe "${GCP_PROJECT_ID}" --format='value(projectNumber)')"

echo "==> Enabling required free-tier APIs..."
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  iamcredentials.googleapis.com

echo "==> Creating GEMINI_API_KEY secret in Secret Manager (if not already present)..."
if ! gcloud secrets describe GEMINI_API_KEY >/dev/null 2>&1; then
  gcloud secrets create GEMINI_API_KEY --replication-policy="automatic"
  echo "Enter your GEMINI_API_KEY (input hidden), then press Enter:"
  read -rs GEMINI_KEY_INPUT
  printf "%s" "${GEMINI_KEY_INPUT}" | gcloud secrets versions add GEMINI_API_KEY --data-file=-
  unset GEMINI_KEY_INPUT
else
  echo "Secret GEMINI_API_KEY already exists; skipping creation."
fi

echo "==> Creating deploy Service Account and granting least-privilege roles..."
SA_EMAIL="${SA_NAME}@${GCP_PROJECT_ID}.iam.gserviceaccount.com"
gcloud iam service-accounts describe "${SA_EMAIL}" >/dev/null 2>&1 || \
  gcloud iam service-accounts create "${SA_NAME}" --display-name="FairFlow GitHub Actions Deployer"

for ROLE in \
  roles/run.admin \
  roles/iam.serviceAccountUser \
  roles/secretmanager.secretAccessor \
  roles/cloudbuild.builds.editor \
  roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "${GCP_PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${ROLE}" >/dev/null
done

echo "==> Configuring Workload Identity Federation for GitHub repository ${GITHUB_REPO}..."
gcloud iam workload-identity-pools describe "${POOL_NAME}" --location="global" >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create "${POOL_NAME}" \
    --location="global" \
    --display-name="GitHub Actions Pool"

gcloud iam workload-identity-pools providers describe "${PROVIDER_NAME}" \
  --location="global" --workload-identity-pool="${POOL_NAME}" >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools providers create-oidc "${PROVIDER_NAME}" \
    --location="global" \
    --workload-identity-pool="${POOL_NAME}" \
    --display-name="GitHub OIDC Provider" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository == '${GITHUB_REPO}'"

WIF_PROVIDER="projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_NAME}/providers/${PROVIDER_NAME}"

gcloud iam service-accounts add-iam-policy-binding "${SA_EMAIL}" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL_NAME}/attribute.repository/${GITHUB_REPO}" >/dev/null

if command -v gh >/dev/null 2>&1; then
  echo "==> Setting GitHub Actions secrets & variables via gh CLI..."
  gh secret set GCP_WORKLOAD_IDENTITY_PROVIDER --repo "${GITHUB_REPO}" --body "${WIF_PROVIDER}"
  gh secret set GCP_SERVICE_ACCOUNT --repo "${GITHUB_REPO}" --body "${SA_EMAIL}"
  gh variable set GCP_REGION --repo "${GITHUB_REPO}" --body "${GCP_REGION}"
  echo "GitHub secrets and GCP_REGION variable configured automatically!"
else
  echo ""
  echo "==> Add these values in GitHub -> Settings -> Secrets and variables -> Actions:"
  echo "Secret   GCP_WORKLOAD_IDENTITY_PROVIDER = ${WIF_PROVIDER}"
  echo "Secret   GCP_SERVICE_ACCOUNT            = ${SA_EMAIL}"
  echo "Variable GCP_REGION                     = ${GCP_REGION}"
fi

echo "==> Done! Push to 'staging' or 'main' to trigger .github/workflows/deploy.yml."
