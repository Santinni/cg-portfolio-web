#!/bin/sh
# Run the paired target worker's read-only check. Never source .env.
set -eu

target_image=${1:?Pass the target web image}
environment_file=${2:?Pass the application environment file}
compose_file=${3:?Pass the base Compose file}
operation=${4:-preflight}
target_worker=${5:-}
case "$operation" in mode|approval|preflight) ;; *) exit 2 ;; esac
test -f "$environment_file"
test -f "$compose_file"

# Compose parses env_file safely and supplies the existing project network. run
# does not publish the app's ports and --no-deps cannot start other services.
run_image() {
  runtime_image="$1"
  shift
  APP_IMAGE="$runtime_image" APP_ENV_FILE="$environment_file" \
  docker compose --env-file "$environment_file" -f "$compose_file" \
    run --rm -T --no-deps --entrypoint node -e PROFILE_PREFLIGHT_READ_ONLY=true app "$@"
}

mode_probe='
const operation = process.argv[1]
const mode = process.env.PROFILE_CONTENT_SOURCE ?? "legacy"
if (!["legacy", "cms"].includes(mode)) throw new Error("Invalid profile source mode")
if (operation === "approval") {
  if (mode === "cms" && process.env.PROFILE_WORKER_APPROVED !== "true")
    throw new Error("CMS deployment requires the approved worker capacity and recovery gates")
} else console.log(mode)
'
if test "$operation" != preflight; then
  run_image "$target_image" --input-type=module -e "$mode_probe" "$operation"
  exit
fi
mode=$(run_image "$target_image" --input-type=module -e "$mode_probe" mode)
if test "$mode" = legacy; then
  printf '%s\n' 'Legacy source: publication preflight skipped.'
  exit
fi

: "${target_worker:?CMS preflight requires the worker image paired with the target web image}"
web_sha=${target_image##*:}
worker_sha=${target_worker##*:}
printf '%s\n' "$web_sha" | grep -Eq '^[a-f0-9]{40}$' \
  || { printf '%s\n' 'Target images require a full 40-character Git SHA tag.' >&2; exit 1; }
test "$web_sha" = "$worker_sha" \
  || { printf '%s\n' 'Target web and worker SHA tags differ.' >&2; exit 1; }

manifest_probe='const d=JSON.parse(require("node:fs").readFileSync("tools/cv-pdf/renderer-manifest.json","utf8")).digest; if(!/^[a-f0-9]{64}$/.test(d)) throw new Error("Invalid renderer identity"); console.log(d)'
web_manifest=$(run_image "$target_image" -e "$manifest_probe")
worker_manifest=$(run_image "$target_worker" -e "$manifest_probe")
test "$web_manifest" = "$worker_manifest" \
  || { printf '%s\n' 'Target web and worker renderer identities differ.' >&2; exit 1; }
run_image "$target_worker" tools/profile-ops.bundle.mjs preflight
