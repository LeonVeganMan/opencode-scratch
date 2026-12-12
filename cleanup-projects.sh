#!/usr/bin/env bash
# Remove project rows for scratch folders that no longer exist and have no sessions.
# The OpenCode API has no project.delete/archive: this is the only cleanup, and it
# works on the database. Dry-run by default; --apply writes after a .backup.
set -euo pipefail

root="$HOME/scratch"
db=""
apply=0
while [ $# -gt 0 ]; do
  case "$1" in
    --root) root="$2"; shift 2 ;;
    --db) db="$2"; shift 2 ;;
    --apply) apply=1; shift ;;
    *) echo "usage: $0 [--root DIR] [--db DB] [--apply]" >&2; exit 2 ;;
  esac
done
root="${root/#\~/$HOME}"
root="${root%/}"
safe_root="${root//\'/\'\'}"
[ -n "$db" ] || db="$(opencode debug paths db)"
[ -f "$db" ] || { echo "database not found: $db" >&2; exit 1; }

rows="$(sqlite3 "$db" "SELECT p.id || '|' || p.worktree FROM project p
  WHERE (p.worktree = '$safe_root' OR p.worktree LIKE '$safe_root/%')
    AND NOT EXISTS (SELECT 1 FROM session_v2 s WHERE s.project_id = p.id)
    AND NOT EXISTS (SELECT 1 FROM session s WHERE s.project_id = p.id);")"

stale=()
while IFS= read -r row; do
  [ -n "$row" ] || continue
  dir="${row#*|}"
  [ -d "$dir" ] || stale+=("$row")
done <<< "$rows"

if [ "${#stale[@]}" -eq 0 ]; then
  echo "nothing to clean under $root"
  exit 0
fi

echo "stale projects under $root (folder missing, no sessions):"
ids=""
for row in "${stale[@]}"; do
  id="${row%%|*}"
  dir="${row#*|}"
  echo "  $id  $dir"
  ids="${ids:+$ids,}'$id'"
done

if [ "$apply" -eq 0 ]; then
  echo "dry run: pass --apply to delete these rows"
  exit 0
fi

# A full .backup needs as much free space as the database (3.5 GB here). Save just
# the rows being deleted instead: enough to restore them, a few KB.
dump="$(mktemp "$(dirname "$db")/scratch-cleanup-$(date +%Y%m%d-%H%M%S)-XXXXXX.sql")"
{
  sqlite3 "$db" ".mode insert project" "SELECT * FROM project WHERE id IN ($ids);"
  for table in permission project_directory worktree env_secret session session_v2; do
    sqlite3 "$db" ".mode insert $table" "SELECT * FROM $table WHERE project_id IN ($ids);" 2>/dev/null || true
  done
} > "$dump"
if ! grep -q "INSERT INTO project" "$dump"; then
  echo "row backup failed: $dump" >&2
  exit 1
fi
echo "row backup: $dump"

sqlite3 "$db" ".timeout 15000" "PRAGMA foreign_keys = ON;
  BEGIN;
  DELETE FROM project WHERE id IN ($ids);
  COMMIT;"

left="$(sqlite3 "$db" ".timeout 15000" "SELECT count(*) FROM project WHERE id IN ($ids);")"
[ "$left" = "0" ] && echo "deleted ${#stale[@]} project row(s)" || { echo "cleanup incomplete: $left row(s) left" >&2; exit 1; }
echo "restart the OpenCode service to refresh the cached project list"
