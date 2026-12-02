#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Falta .env. Ejecuta scripts/bootstrap_env.py o copia .env.example." >&2
  exit 1
fi

if [ ! -f frontend/package-lock.json ]; then
  echo "Falta frontend/package-lock.json." >&2
  exit 1
fi

docker compose config >/dev/null
docker compose build
docker compose up -d
docker compose ps

echo
echo "Tandem levantado en http://127.0.0.1:${TANDEM_PORT:-8088}"
echo "Ahora crea el código de invitación inicial con:"
echo "  ./scripts/initial_invite.sh"
echo
echo "Para HTTPS con Tailscale:"
echo "  tailscale serve --bg --https=${TAILSCALE_HTTPS_PORT:-8444} http://127.0.0.1:${TANDEM_PORT:-8088}"
