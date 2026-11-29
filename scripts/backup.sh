#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
BACKUP_DIR="${BACKUP_DIR:-$PWD/backups}"
STAMP="$(date +%Y-%m-%d_%H-%M-%S)"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

echo "[$(date -Is)] Backup de PostgreSQL"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | gzip > "$BACKUP_DIR/db-${STAMP}.sql.gz"

echo "[$(date -Is)] Backup de media (avatares y tickets)"
docker compose exec -T backend tar czf - -C /app/media . \
  > "$BACKUP_DIR/media-${STAMP}.tar.gz"

echo "[$(date -Is)] Backup de configuración"
gzip -c .env > "$BACKUP_DIR/env-${STAMP}.env.gz"
chmod 600 "$BACKUP_DIR/env-${STAMP}.env.gz"

# Conserva los últimos 10 días.
find "$BACKUP_DIR" -type f -mtime +10 -delete

echo "[$(date -Is)] Backup completado en $BACKUP_DIR"
ls -lh "$BACKUP_DIR" | tail -n 12
