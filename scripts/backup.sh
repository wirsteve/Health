#!/usr/bin/env bash
# Encrypted database backup.
#
#   BACKUP_AGE_RECIPIENT=age1... scripts/backup.sh
#
# Streams pg_dump (custom format) straight into `age`, so no unencrypted copy is
# written to disk. Encryption uses an age *public* key: the server can make backups
# but cannot read them. Keep the matching identity (private key) off the server.
#
# Settings (environment):
#   BACKUP_AGE_RECIPIENT  required: an age public key (age1...) or a path to a recipients file
#   BACKUP_DIR            default ./backups (ignored by Git)
#   BACKUP_KEEP_DAYS      default 30; older backups in BACKUP_DIR are deleted
#   BACKUP_SOURCE         compose (default when the Compose db is running) or url
#   DATABASE_URL          used when BACKUP_SOURCE=url
#   PG_DUMP               pg_dump command for BACKUP_SOURCE=url (default pg_dump). Use the
#                         server's major version: a newer pg_dump writes settings an older
#                         server rejects on restore. Example: "docker exec -i <container> pg_dump"
#
# The backup does not include .env. You need the same APP_ENCRYPTION_KEY to read
# encrypted fields after a restore, so keep that key in your password manager.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

die() { echo "backup: $*" >&2; exit 1; }
command -v age >/dev/null || die "age is not installed (https://age-encryption.org; e.g. apt install age, brew install age)"

recipient="${BACKUP_AGE_RECIPIENT:-}"
[ -n "$recipient" ] || die "set BACKUP_AGE_RECIPIENT to an age public key (create one with: age-keygen -o backup-key.txt, then keep that file off the server)"
if [[ "$recipient" == age1* ]]; then age_args=(-r "$recipient")
elif [ -f "$recipient" ]; then age_args=(-R "$recipient")
else die "BACKUP_AGE_RECIPIENT must be an age1... public key or a recipients file"; fi

dir="${BACKUP_DIR:-./backups}"
keep="${BACKUP_KEEP_DAYS:-30}"
[[ "$keep" =~ ^[0-9]+$ ]] || die "BACKUP_KEEP_DAYS must be a whole number"

source_mode="${BACKUP_SOURCE:-}"
if [ -z "$source_mode" ]; then
  if command -v docker >/dev/null && [ -n "$(docker compose ps --status running -q db 2>/dev/null)" ]; then source_mode=compose; else source_mode=url; fi
fi
case "$source_mode" in
  compose) dump=(docker compose exec -T db pg_dump -U coach -d coach --format=custom --no-owner) ;;
  url)
    [ -n "${DATABASE_URL:-}" ] || die "set DATABASE_URL, or start the Compose stack"
    read -r -a pg_dump_cmd <<<"${PG_DUMP:-pg_dump}"
    dump=("${pg_dump_cmd[@]}" --dbname="$DATABASE_URL" --format=custom --no-owner) ;;
  *) die "BACKUP_SOURCE must be compose or url" ;;
esac

mkdir -p "$dir"
out="$dir/coach-$(date -u +%Y-%m-%dT%H%M%SZ).dump.age"
tmp="$out.partial"
trap 'rm -f "$tmp"' EXIT

"${dump[@]}" | age "${age_args[@]}" -o "$tmp"
[ -s "$tmp" ] || die "the backup came out empty"
mv "$tmp" "$out"
trap - EXIT
echo "backup: wrote $out ($(wc -c <"$out" | tr -d ' ') bytes)"

if [ "$keep" -gt 0 ]; then
  find "$dir" -maxdepth 1 -name 'coach-*.dump.age' -mtime +"$keep" -print -delete | sed 's/^/backup: removed old /'
fi
