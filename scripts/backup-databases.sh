#!/usr/bin/env bash
# Nightly backup of the NSE Academy databases, run on the production server by /etc/cron.d/nse-academy-backup.
#
# The dumps stay on the same server: they protect against a bad change or deleted rows, not against losing the server.
# Restore one database with:
#   docker exec -i nse-academy-postgres-1 sh -c 'pg_restore -U "$POSTGRES_USER" --clean --if-exists -d <database>' < <file>
set -euo pipefail
umask 077

CONTAINER="${CONTAINER:-nse-academy-postgres-1}"
BACKUP_DIR="${BACKUP_DIR:-/root/nse-academy-backups/nightly}"
KEEP_DAYS="${KEEP_DAYS:-14}"
DATABASES=(nse_academy_api nse_academy_cms)

stamp=$(date +%Y%m%d-%H%M%S)
mkdir -p "$BACKUP_DIR"
failed=0

for db in "${DATABASES[@]}"; do
  file="$BACKUP_DIR/$db-$stamp.dump"
  # Written under a temporary name, then read back in full, so half a dump is never mistaken for a backup.
  if docker exec "$CONTAINER" sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$1"' _ "$db" >"$file.part" &&
    docker exec -i "$CONTAINER" pg_restore -f /dev/null <"$file.part"; then
    mv "$file.part" "$file"
    echo "$(date -Is) ok $db $(wc -c <"$file") bytes"
  else
    rm -f "$file.part"
    echo "$(date -Is) FAILED $db" >&2
    failed=1
  fi
done

# Old dumps are removed only when tonight's all succeeded, so a run of failures never empties the folder.
if [ "$failed" -eq 0 ]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'nse_academy_*.dump' -mtime +"$KEEP_DAYS" -delete
fi
exit "$failed"
