#!/usr/bin/env bash
# Restores a backup into an empty database: TARGET_URL=... restore.sh <file>
set -euo pipefail

file=${1:?Usage: TARGET_URL=... restore.sh <file>}
: "${TARGET_URL:?TARGET_URL is not set}"

tables=$(psql "$TARGET_URL" -XAtc "select count(*) from pg_tables where schemaname in ('public', 'drizzle')")
if [ "$tables" != 0 ]; then
  echo "The target database already has $tables tables. Restore only into an empty one." >&2
  exit 1
fi

# Every new database has this schema, and the file creates it again. Fails if anything is left in it.
psql "$TARGET_URL" -Xqc 'drop schema if exists public'
pg_restore --dbname "$TARGET_URL" --single-transaction --exit-on-error --no-owner --no-privileges "$file"
