#!/usr/bin/env bash
# Host-side backup for the automation stack. Run nightly from cron (see README, "Backups").
#   1. n8n's database and settings
#   2. prune old copies (n8n: 14 days, the website's nightly data backups: 30 days)
#   3. optionally copy everything off the server with rclone (set RCLONE_REMOTE, e.g. "b2:ochre-backups")
# The website's own data backup is made by the "Ochre · Nightly backup" workflow into ./files/backups.
set -euo pipefail
cd "$(dirname "$0")"
OUT="${BACKUP_DIR:-./backups}"
STAMP="$(date +%F)"
mkdir -p "$OUT" ./files/backups
umask 077

docker compose exec -T postgres pg_dump -U n8n n8n | gzip > "$OUT/n8n-db-$STAMP.sql.gz"
docker run --rm -v ochre-automation_n8n_data:/data:ro -v "$(cd "$OUT" && pwd)":/out alpine tar czf "/out/n8n-data-$STAMP.tgz" -C /data .

find "$OUT" -type f -mtime +14 -delete
find ./files/backups -type f -name 'ochre-*.json' -mtime +30 -delete

if [ -n "${RCLONE_REMOTE:-}" ]; then
  rclone copy "$OUT" "$RCLONE_REMOTE/n8n"
  rclone copy ./files/backups "$RCLONE_REMOTE/app"
fi
echo "Backup finished: $OUT/n8n-db-$STAMP.sql.gz"
