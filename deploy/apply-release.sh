#!/usr/bin/env bash
set -euo pipefail
umask 077

root=$1
image=$2
sequence=$3
[[ "$root" == /opt/resolvepro/website ]]
[[ "$image" =~ ^ghcr\.io/realsuraj/promoter_website@sha256:[a-f0-9]{64}$ ]]
[[ "$sequence" =~ ^[0-9]+-[0-9]+$ ]]

cd "$root"
exec 9>.deploy.lock
flock -w 300 9

release="releases/$sequence"
if [[ -e "$release" ]]; then
  printf 'Release %s already exists. Rerun the workflow to create a new attempt.\n' "$sequence" >&2
  exit 1
fi
mkdir -p "$release"
bundle=".incoming-$sequence.tgz"
tar -xzf "$bundle" -C "$release"
rm -- "$bundle"
printf '%s\n' "$image" > "$release/image"
export KIOSK_IMAGE="$image"

compose=(docker compose --project-name resolvepro-kiosk-website --env-file "$root/runtime.env" -f "$root/$release/compose.yaml")
"${compose[@]}" config --quiet
"${compose[@]}" pull

"${compose[@]}" up -d --no-build --wait --wait-timeout 300
curl -fsS --max-time 15 https://resolvepro.in/healthz >/dev/null
status=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' https://resolvepro.in/api/v1/admin/sales)
if [[ "$status" != 401 ]]; then
  printf 'The website is running, but the backend route returned HTTP %s.\n' "$status" >&2
  exit 1
fi
record=$(mktemp .current.XXXXXX)
trap 'rm -f "$record"' EXIT
printf '%s\n' "$release" > "$record"
mv "$record" current-release
