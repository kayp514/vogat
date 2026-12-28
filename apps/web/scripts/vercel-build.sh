#!/usr/bin/env bash
# Build command of the Vercel project "vogat" (set in apps/web/vercel.json).
#
# On the staging branch it first applies the migrations to the staging database.
# Every other build only builds the app: production migrations are applied by
# hand, after a backup.
set -euo pipefail

# Without this variable, a staging build would skip the checks below.
if [ -z "${VERCEL_ENV:-}" ]; then
  echo "VERCEL_ENV is not set. Turn on system environment variables in the Vercel project." >&2
  exit 1
fi

cd "$(dirname "${BASH_SOURCE[0]}")/../../.."

# Prints host and database name, without the user, password and options.
database_of() {
  local url="${1##*@}"
  echo "${url%%\?*}"
}

if [ "$VERCEL_ENV" = "preview" ] && [ "${VERCEL_GIT_COMMIT_REF:-}" = "staging" ]; then
  if [ -z "${DATABASE_URL:-}" ] || [ -z "${MIGRATE_DATABASE_URL:-}" ]; then
    echo "Staging needs its own DATABASE_URL (pooled) and MIGRATE_DATABASE_URL (direct)." >&2
    exit 1
  fi

  # Neon's pooled address is the direct one with "-pooler" in the host.
  app="$(database_of "$DATABASE_URL")"
  if [ "${app/-pooler/}" != "$(database_of "$MIGRATE_DATABASE_URL")" ]; then
    echo "DATABASE_URL and MIGRATE_DATABASE_URL are not the same database, or MIGRATE_DATABASE_URL is not the direct address." >&2
    exit 1
  fi

  DATABASE_URL="$MIGRATE_DATABASE_URL" pnpm --filter @vogat/db exec prisma migrate deploy
fi

pnpm turbo build --filter=@vogat/web
