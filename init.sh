#!/usr/bin/env bash
# Install, seed, build and start from a clean checkout.
# In a terminal it ends by serving the app; in CI or with --no-start it stops after the build.
set -euo pipefail
cd "$(dirname "$0")"
PNPM=pnpm
command -v pnpm >/dev/null 2>&1 || PNPM="corepack pnpm"
$PNPM install --frozen-lockfile
# Seeding: nothing to seed yet. Later packages add it here.
$PNPM build
if [ -t 1 ] && [ "${1:-}" != "--no-start" ]; then
  echo "Serving http://localhost:4173/#/selftest (Ctrl+C to stop)"
  exec $PNPM preview
fi
echo "Built. Start with: pnpm preview"
