#!/usr/bin/env bash
# Check or restore an encrypted backup made by scripts/backup.sh.
#
#   BACKUP_AGE_IDENTITY=backup-key.txt scripts/restore.sh FILE --check
#       Decrypts in memory and lists the archive's contents. Changes nothing.
#   BACKUP_AGE_IDENTITY=backup-key.txt scripts/restore.sh FILE --into compose
#   BACKUP_AGE_IDENTITY=backup-key.txt scripts/restore.sh FILE --into postgres://...
#       Replaces the target database's tables with the backup. Stop the app and
#       worker first. Asks you to type RESTORE unless --yes is given.
#
# PG_RESTORE overrides the pg_restore command for a database URL target. Use the
# target server's major version, e.g. "docker exec -i <container> pg_restore".
set -euo pipefail
die() { echo "restore: $*" >&2; exit 1; }
cd "$(dirname "$0")/.."

file="${1:-}"; mode="${2:-}"; target="${3:-}"; yes="${4:-}"
[ -f "$file" ] || die "usage: scripts/restore.sh FILE --check | --into compose|DATABASE_URL [--yes]"
identity="${BACKUP_AGE_IDENTITY:-}"
[ -f "$identity" ] || die "set BACKUP_AGE_IDENTITY to the age identity (private key) file for this backup"
command -v age >/dev/null || die "age is not installed"
read -r -a pg_restore_cmd <<<"${PG_RESTORE:-pg_restore}"

case "$mode" in
  --check)
    entries=$(age -d -i "$identity" "$file" | "${pg_restore_cmd[@]}" --list | grep -c ' TABLE DATA ' || true)
    [ "$entries" -gt 0 ] || die "the archive has no table data"
    echo "restore: $file decrypts and contains data for $entries tables"
    ;;
  --into)
    [ -n "$target" ] || die "say where to restore: --into compose or --into postgres://..."
    if [ "$yes" != "--yes" ]; then
      read -r -p "This replaces the data in the target database. Type RESTORE to continue: " answer
      [ "$answer" = "RESTORE" ] || die "cancelled"
    fi
    if [ "$target" = "compose" ]; then
      age -d -i "$identity" "$file" | docker compose exec -T db pg_restore -U coach -d coach --clean --if-exists --no-owner --single-transaction
    else
      age -d -i "$identity" "$file" | "${pg_restore_cmd[@]}" --dbname="$target" --clean --if-exists --no-owner --single-transaction
    fi
    echo "restore: done. Start the app with the same APP_ENCRYPTION_KEY that was in use when the backup was made."
    ;;
  *) die "usage: scripts/restore.sh FILE --check | --into compose|DATABASE_URL [--yes]" ;;
esac
