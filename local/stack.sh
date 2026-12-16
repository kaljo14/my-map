#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
socket=$(docker context inspect --format '{{.Endpoints.docker.Host}}')
case "${DOCKER_HOST:-$socket}" in
  unix://*) ;;
  *) echo 'Use a local Docker socket for this backup.' >&2; exit 1 ;;
esac
docker compose -p lonctus-local -f local/compose.yaml up -d --build --wait --wait-timeout 900
curl --retry 10 --retry-connrefused --retry-delay 1 -fsS http://127.0.0.1:13000/catalog >/dev/null
export PLACES_API_URL=http://127.0.0.1:18080 MARTIN_API_URL=http://127.0.0.1:13000
exec npm run dev -- --host 127.0.0.1 --open /map
