#!/usr/bin/env bash
# Installs a packed package into an empty folder, as somebody would who gets it from npm, and starts it:  scripts/try-package.sh sourhouse3d-1.0.0.tgz
set -euo pipefail
pack=$(realpath "$1")
at=$(mktemp -d)
pid=
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null || true; rm -rf "$at"' EXIT
cd "$at"
echo '{"private": true}' > package.json
npm install --no-audit --no-fund "$pack"
bin=node_modules/.bin/sourhouse3d
echo "Node $(node --version), sourhouse3d $("$bin" --version)"
SH_PORT=${SH_PORT:-5274}
"$bin" --port "$SH_PORT" --data-dir "$at/data" --open > log 2>&1 &
pid=$!
for _ in $(seq 50); do curl -sf "http://127.0.0.1:$SH_PORT/api/health" > /dev/null && break; kill -0 "$pid" || { cat log; exit 1; }; sleep 0.2; done
get() { curl -sSf "$@"; }
grep -q '<title>SourHouse3D</title>' <<< "$(get "http://127.0.0.1:$SH_PORT/")"
grep -q '"projects":true' <<< "$(get -H 'x-sourhouse: 1' "http://127.0.0.1:$SH_PORT/api/status")"
# every file of the page arrives as it is in the package
www=node_modules/sourhouse3d/dist n=0
while read -r f; do
    get "http://127.0.0.1:$SH_PORT/$f" | cmp - "$www/$f"
    n=$((n + 1))
done < <(cd "$www" && find . -type f -printf '%P\n')
# the login's library is there too: an issuer nobody answers for is no reason not to start
kill "$pid"; wait "$pid"; pid=
echo secret > secret
SH_URL=http://localhost/ SH_OIDC_ISSUER=http://127.0.0.1:9/ SH_OIDC_CLIENT_ID=x SH_OIDC_CLIENT_SECRET_FILE=secret "$bin" --port "$SH_PORT" --data-dir "$at/data" > log 2>&1 &
pid=$!
for _ in $(seq 50); do curl -sf "http://127.0.0.1:$SH_PORT/api/health" > /dev/null && break; kill -0 "$pid" || { cat log; exit 1; }; sleep 0.2; done
grep -q 'with a login' log
echo "works: $n files of the page, houses, login"
