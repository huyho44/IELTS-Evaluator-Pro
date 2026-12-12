#!/usr/bin/env bash
# Nightly backup of the database and the uploaded files, kept on the same VM.
# Installed on the VM as ~/ielts-backup/backup.sh and started by cron; see
# docs/guides/deployment.md for installation and restore.
#
# Each backup is a folder <UTC time>/ with database.dump and files/. Unchanged
# files are hard links to the previous backup, so they use disk space only once.
set -Eeuo pipefail
umask 077

PROJECT_DIR=${PROJECT_DIR:-$HOME/IELTS-Evaluator-Pro}
BACKUP_DIR=${BACKUP_DIR:-$HOME/ielts-backup/data}
FILES_VOLUME=${FILES_VOLUME:-ielts-mvp_mvp_files}
KEEP=${KEEP:-7}
MIN_FREE_MB=${MIN_FREE_MB:-2048}

log() { echo "$(date -u +%FT%TZ) $*"; }
# Copied files keep the owner they have in the container, so deleting needs root.
delete() { sudo -n rm -rf -- "$@"; }
partial=
fail() {
  log "FAILED: $*"
  if [[ -n $partial ]]; then delete "$partial"; fi
  exit 1
}
trap 'fail "unexpected error on line $LINENO"' ERR

[[ $KEEP =~ ^[1-9][0-9]*$ ]] || fail "KEEP must be a positive number"
mkdir -p "$BACKUP_DIR"
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || fail "another backup is running"
# Left behind only if an earlier run was killed.
delete "$BACKUP_DIR"/.partial-*

# The website needs this space more than another backup does.
free_mb=$(df -BM --output=avail "$BACKUP_DIR" | tail -1 | tr -dc 0-9)
((free_mb >= MIN_FREE_MB)) ||
  fail "only ${free_mb} MB free, at least ${MIN_FREE_MB} MB needed; older backups were kept"

backups() {
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z' | sort
}
previous=$(backups | tail -1)
name=$(date -u +%Y%m%dT%H%M%SZ)
partial="$BACKUP_DIR/.partial-$name"
mkdir "$partial"

# The database goes first: every file it mentions is still on disk afterwards,
# unless an instructor removes it in these few seconds.
cd "$PROJECT_DIR"
compose=(docker compose --env-file .env.mvp -f compose.mvp.yml)
"${compose[@]}" exec -T postgres pg_dump -U ielts -d ielts_db -Fc \
  </dev/null >"$partial/database.dump"
"${compose[@]}" exec -T postgres pg_restore --list \
  <"$partial/database.dump" >/dev/null

source=$(docker volume inspect "$FILES_VOLUME" --format '{{.Mountpoint}}')
link=()
if [[ -n $previous && -d $previous/files ]]; then
  link=(--link-dest="$previous/files")
fi
sudo -n rsync -a "${link[@]}" "$source/" "$partial/files/"

mv "$partial" "$BACKUP_DIR/$name"
partial=
# Old backups are deleted only after the new one is complete.
mapfile -t all < <(backups)
for ((i = 0; i < ${#all[@]} - KEEP; i++)); do
  delete "${all[i]}"
  log "deleted old backup $(basename "${all[i]}")"
done
size=$(sudo -n du -sh "$BACKUP_DIR" | cut -f1)
log "OK $name: $(backups | wc -l) backups use $size, ${free_mb} MB was free"
