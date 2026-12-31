#!/usr/bin/env bash
# Builds the container image and starts it as docs/examples/compose.yaml does, without publishing anything:  scripts/try-image.sh
set -euo pipefail
cd "$(dirname "$0")/.."
name=sourhouse3d-try-$$
trap 'docker rm -f "$name" > /dev/null 2>&1 || true; docker image rm "$name" > /dev/null 2>&1 || true' EXIT
docker build -q -t "$name" . > /dev/null
docker run -d --name "$name" --read-only --cap-drop ALL --security-opt no-new-privileges:true -e SH_OPEN=yes -p 127.0.0.1::5274 "$name" > /dev/null
at=http://$(docker port "$name" 5274/tcp)
for _ in $(seq 50); do curl -sf "$at/api/health" > /dev/null && break; sleep 0.2; done
get() { curl -sSf "$@" || { docker logs "$name"; exit 1; }; }
grep -q '<title>SourHouse3D</title>' <<< "$(get "$at/")"
grep -q '"projects":true' <<< "$(get -H 'x-sourhouse: 1' "$at/api/status")"
echo "works: the image of sourhouse3d $(docker exec "$name" node server/cli.mjs --version)"
