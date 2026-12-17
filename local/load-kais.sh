#!/bin/sh
# Usage: sh local/load-kais.sh VERSION DOWNLOAD_DATE BUILDINGS.zip UNITS.zip [...]
set -eu
[ "$#" -ge 4 ] || { echo "Expected version, date and KAIS building/unit ZIP files" >&2; exit 1; }
version=$1
snapshot=$2
shift 2
cd "$(dirname "$0")/.." || exit 1
stage=$(mktemp)
trap 'rm -f "$stage"' EXIT
# Finish conversion before COPY so conversion failures cannot activate partial data.
python3 local/kais.py "$@" > "$stage"
docker compose cp local/kais.sql database:/tmp/kais.sql
docker compose exec -T database psql -U postgres geopulse \
  -v version="$version" -v snapshot="$snapshot" \
  -v source='АГКК · КАИС · Open Data (download date)' -f /tmp/kais.sql < "$stage"
