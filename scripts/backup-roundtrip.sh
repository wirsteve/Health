#!/usr/bin/env bash
# CI check: back up a database, restore it into a fresh one, and compare row counts.
# Set PG_DUMP and PG_RESTORE to the server's own tools when the local client is a different major version.
#   SOURCE_URL=postgres://.../coach_test ADMIN_URL=postgres://.../postgres scripts/backup-roundtrip.sh
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
age-keygen -o "$work/id.txt" 2>/dev/null
recipient="$(age-keygen -y "$work/id.txt")"
BACKUP_AGE_RECIPIENT="$recipient" BACKUP_DIR="$work/out" BACKUP_SOURCE=url DATABASE_URL="$SOURCE_URL" scripts/backup.sh
file="$(ls "$work"/out/coach-*.dump.age)"
if grep -q "CREATE TABLE" "$file"; then echo "backup is not encrypted" >&2; exit 1; fi
BACKUP_AGE_IDENTITY="$work/id.txt" scripts/restore.sh "$file" --check

target_db="coach_restore_check_$$"
psql "$ADMIN_URL" -qc "CREATE DATABASE $target_db"
trap 'psql "$ADMIN_URL" -qc "DROP DATABASE IF EXISTS $target_db" >/dev/null; rm -rf "$work"' EXIT
target_url="${ADMIN_URL%/*}/$target_db"
BACKUP_AGE_IDENTITY="$work/id.txt" scripts/restore.sh "$file" --into "$target_url" --yes

counts() {
  psql "$1" -Atc "select string_agg(format('%s=%s', table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text), ',' order by table_name) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'"
}
a="$(counts "$SOURCE_URL")"; b="$(counts "$target_url")"
[ "$a" = "$b" ] || { echo "row counts differ:"; echo " source: $a"; echo " restored: $b"; exit 1; }
echo "round trip OK: $a"
