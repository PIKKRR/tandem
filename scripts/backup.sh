#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p backups
STAMP="$(date +%Y-%m-%d_%H-%M)"
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-tandem}" "${POSTGRES_DB:-tandem}" \
  | gzip > "backups/tandem-${STAMP}.sql.gz"
echo "Backup: backups/tandem-${STAMP}.sql.gz"
