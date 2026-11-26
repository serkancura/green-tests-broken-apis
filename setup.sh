#!/usr/bin/env bash
# One-shot setup: install, create D1, deploy to Cloudflare, patch openapi.yaml, verify.
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Installing dependencies"
npm install --silent

echo "==> Checking Cloudflare login"
npx wrangler whoami >/dev/null 2>&1 || npx wrangler login

if grep -q '00000000-0000-0000-0000-000000000000' wrangler.toml; then
  echo "==> Creating D1 database"
  OUT=$(npx wrangler d1 create meetup-rsvp 2>&1 || true)
  DB_ID=$(echo "$OUT" | grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
  if [ -z "$DB_ID" ]; then
    DB_ID=$(npx wrangler d1 info meetup-rsvp 2>/dev/null | grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -1)
  fi
  [ -n "$DB_ID" ] || { echo "Could not get database id:"; echo "$OUT"; exit 1; }
  sed -i.bak "s/00000000-0000-0000-0000-000000000000/$DB_ID/" wrangler.toml && rm wrangler.toml.bak
  echo "    database_id = $DB_ID"
fi

echo "==> Creating tables (local + remote)"
npx wrangler d1 execute meetup-rsvp --local --file=./schema.sql >/dev/null
npx wrangler d1 execute meetup-rsvp --remote --file=./schema.sql -y >/dev/null

echo "==> Deploying"
DEPLOY_OUT=$(npx wrangler deploy 2>&1)
echo "$DEPLOY_OUT" | tail -5
URL="https://rsvp.serkancura.com"

echo "==> Verifying $URL"
echo "    (first deploy: DNS + certificate can take 1-2 minutes)"
for i in $(seq 1 24); do curl -sf "$URL/health" >/dev/null && break; sleep 5; done
node scripts/verify.mjs "$URL"

echo
echo "Done. API: $URL"
echo "Next: Postman -> Import -> openapi.yaml"
