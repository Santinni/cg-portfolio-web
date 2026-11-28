#!/bin/sh
# Encrypt a completed custom-format dump before handing it to configured storage.
# Destination and credentials are provisioned by the owner; never source shell config.
set -eu
umask 077

dump=${1:?Pass a completed database dump}
: "${BACKUP_AGE_RECIPIENTS_FILE:?Set the age public-recipient file}"
: "${BACKUP_REMOTE:?Set the configured rclone destination}"
test -s "$dump"
test -s "$BACKUP_AGE_RECIPIENTS_FILE"
command -v age >/dev/null
command -v rclone >/dev/null

encrypted="$dump.age"
partial="$encrypted.partial"
trap 'rm -f "$partial"' EXIT
trap 'exit 1' HUP INT TERM
age --recipients-file "$BACKUP_AGE_RECIPIENTS_FILE" --output "$partial" "$dump"
test -s "$partial"
mv "$partial" "$encrypted"
# The rclone configuration holds credentials outside the repository. No plaintext
# dump or media file is passed to the remote. copyto failure must fail the backup.
rclone copyto "$encrypted" "${BACKUP_REMOTE%/}/$(basename "$encrypted")"
rclone check --one-way --download "$(dirname "$encrypted")" "${BACKUP_REMOTE%/}" --include "/$(basename "$encrypted")"
printf '%s\n' 'Encrypted off-host database copy verified.'
