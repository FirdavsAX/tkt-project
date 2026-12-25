#!/usr/bin/env bash
# Exports SOURCE_URL to a file, then proves the file works by restoring it into the empty TARGET_URL.
# Usage: SOURCE_URL=... TARGET_URL=... backup.sh <file>
set -euo pipefail

file=${1:?Usage: SOURCE_URL=... TARGET_URL=... backup.sh <file>}
: "${SOURCE_URL:?SOURCE_URL is not set}"
: "${TARGET_URL:?TARGET_URL is not set}"

tables="select schemaname || '.' || tablename from pg_tables where schemaname in ('public', 'drizzle') order by 1"

# Only the app's schemas: Neon may add its own, which another server cannot restore.
pg_dump "$SOURCE_URL" --format custom --no-owner --no-privileges --schema public --schema drizzle --file "$file"
psql "$TARGET_URL" -Xqc 'drop schema if exists public cascade'
"$(dirname "$0")/restore.sh" "$file"

# Separate assignments, because a failing query inside a test would not stop the script.
source_tables=$(psql "$SOURCE_URL" -XAtc "$tables")
restored_tables=$(psql "$TARGET_URL" -XAtc "$tables")
if [ "$source_tables" != "$restored_tables" ]; then
  echo 'The restored tables differ from the source.' >&2
  exit 1
fi
migrations=$(psql "$TARGET_URL" -XAtc 'select count(*) from drizzle.__drizzle_migrations')
if [ "$migrations" = 0 ]; then
  echo 'The backup has no migrations, so it is not the database of this app.' >&2
  exit 1
fi
echo "Restored and checked $(wc -l <<< "$restored_tables") tables, $(du -h "$file" | cut -f1)."
