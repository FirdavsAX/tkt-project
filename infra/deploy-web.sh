#!/bin/sh
# Uploads both built web apps. Arguments go to wrangler: `--env staging`, `--dry-run`.
set -eu
for app in student studio; do
  wrangler deploy --config "$app.jsonc" "$@"
done
