#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/antidote-fresh-clone.XXXXXX")"

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

if git -C "$REPO_ROOT" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Cloning committed HEAD from $REPO_ROOT into $TMP_DIR..."
  git clone --quiet --no-hardlinks "$REPO_ROOT" "$TMP_DIR"
else
  echo "No .git history in $REPO_ROOT; staging clean workspace snapshot into $TMP_DIR..."
  tar -C "$REPO_ROOT" \
    --exclude='node_modules' \
    --exclude='dist' \
    --exclude='.env' \
    --exclude='.env.local' \
    --exclude='.verify-stats.json' \
    --exclude='.playwright-cli' \
    --exclude='.cache' \
    --exclude='dev-dist' \
    -cf - . | tar -C "$TMP_DIR" -xf -
fi

cd "$TMP_DIR"

echo "Installing reproducible dependencies (zero .env, zero API keys)..."
env -u GEMINI_API_KEY -u VITE_SUPABASE_URL -u VITE_SUPABASE_ANON_KEY npm ci

echo "Running npm run verify:judge..."
set +e
env -u GEMINI_API_KEY -u VITE_SUPABASE_URL -u VITE_SUPABASE_ANON_KEY npm run verify:judge
STATUS=$?
set -e

if [ "$STATUS" -eq 0 ]; then
  echo "PASS"
else
  echo "FAIL (exit code $STATUS)"
fi

exit "$STATUS"
