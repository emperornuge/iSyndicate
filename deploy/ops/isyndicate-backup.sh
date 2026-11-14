#!/usr/bin/env bash
# =============================================================================
# iSyndicate — nightly player-database backup, with verification.
#
# The heartbeat with a job: this is real work the server does on a schedule —
#   1. SQLite online backup of game.db (safe while the game is running).
#   2. PRAGMA integrity_check on the COPY — a backup that doesn't open is
#      not a backup, so a failed check deletes the copy and fails loudly.
#   3. Rotation: keep only the newest $KEEP verified copies.
#
# Installed by deploy/provision.sh to /usr/local/sbin and run nightly from
# /etc/cron.d/isyndicate-ops. Paths overridable via env for testing:
#   DATA_DIR (default /var/lib/isyndicate), BACKUP_DIR (default
#   /var/backups/isyndicate), KEEP (default 14).
# =============================================================================
set -euo pipefail

DATA_DIR="${DATA_DIR:-/var/lib/isyndicate}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/isyndicate}"
KEEP="${KEEP:-14}"
DB="${DATA_DIR}/game.db"

stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }

if [ ! -f "${DB}" ]; then
  echo "$(stamp) backup: no database at ${DB} yet — nothing to back up"
  exit 0
fi

command -v sqlite3 >/dev/null 2>&1 || {
  echo "$(stamp) backup: sqlite3 CLI missing" >&2; exit 1; }

mkdir -p "${BACKUP_DIR}"
OUT="${BACKUP_DIR}/game-$(date -u +%Y%m%dT%H%M%SZ).db"

sqlite3 "${DB}" ".backup '${OUT}'"

RESULT="$(sqlite3 "${OUT}" 'PRAGMA integrity_check;')"
if [ "${RESULT}" != "ok" ]; then
  echo "$(stamp) backup: INTEGRITY CHECK FAILED for ${OUT}: ${RESULT}" >&2
  rm -f "${OUT}"
  exit 1
fi
chmod 640 "${OUT}" 2>/dev/null || true

# Rotation: newest KEEP verified copies stay, older ones go.
ls -1t "${BACKUP_DIR}"/game-*.db 2>/dev/null | tail -n "+$((KEEP + 1))" \
  | while IFS= read -r old; do rm -f "${old}"; done

SIZE="$(du -h "${OUT}" | cut -f1)"
echo "$(stamp) backup: ok ${OUT} (${SIZE}, integrity verified)"
