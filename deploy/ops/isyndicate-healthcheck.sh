#!/usr/bin/env bash
# =============================================================================
# iSyndicate — health monitor. The public pulse of the server.
#
# Every run (cron: every 5 minutes, see isyndicate-ops.cron):
#   1. Asks the game server's /healthz how it is, measures the answer time.
#   2. Atomically rewrites status.json next to the public pages — the
#      /status page served by Caddy renders exactly this file.
#   3. Appends one line to the health log, so "when did it go down?" is a
#      question with an answer.
#
# A stale status.json is itself a signal: the /status page flags any report
# older than 12 minutes, which can only happen if the monitor (or the whole
# box) is down.
#
# Installed by deploy/provision.sh to /usr/local/sbin. Env overrides:
#   HEALTH_URL  (default http://127.0.0.1:3000/healthz)
#   STATUS_FILE (default /var/www/isyndicate-pages/status.json)
#   LOG_FILE    (default /var/log/isyndicate-health.log; set to "" to skip)
# =============================================================================
set -uo pipefail

HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/healthz}"
STATUS_FILE="${STATUS_FILE:-/var/www/isyndicate-pages/status.json}"
LOG_FILE="${LOG_FILE:-/var/log/isyndicate-health.log}"

NOW_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# Body and timing in one call; curl failure => game is "down", never a
# script crash (set -e deliberately off: a dead game is data, not an error).
RAW="$(curl -sS --max-time 5 -w $'\n%{http_code} %{time_total}' "${HEALTH_URL}" 2>/dev/null)"
CURL_RC=$?
BODY="$(printf '%s' "${RAW}" | sed -e '$d')"
META="$(printf '%s' "${RAW}" | tail -n 1)"
HTTP_CODE="$(printf '%s' "${META}" | awk '{printf "%d", $1}')"
TIME_TOTAL="$(printf '%s' "${META}" | awk '{print $2}')"

GAME="down"
if [ "${CURL_RC}" -eq 0 ] && [ "${HTTP_CODE}" = "200" ] \
   && printf '%s' "${BODY}" | grep -Eq '"ok"[[:space:]]*:[[:space:]]*true'; then
  GAME="up"
fi

LATENCY_MS="null"
if [ -n "${TIME_TOTAL:-}" ]; then
  LATENCY_MS="$(awk -v t="${TIME_TOTAL}" 'BEGIN { printf "%d", t * 1000 }')"
fi
[ "${HTTP_CODE:-}" = "" ] && HTTP_CODE="0"

mkdir -p "$(dirname "${STATUS_FILE}")"
TMP="${STATUS_FILE}.tmp.$$"
printf '{"game":"%s","checkedAt":"%s","latencyMs":%s,"httpCode":%s}\n' \
  "${GAME}" "${NOW_ISO}" "${LATENCY_MS}" "${HTTP_CODE}" > "${TMP}"
chmod 644 "${TMP}" 2>/dev/null || true
mv "${TMP}" "${STATUS_FILE}"

if [ -n "${LOG_FILE}" ]; then
  printf '%s game=%s http=%s latencyMs=%s\n' \
    "${NOW_ISO}" "${GAME}" "${HTTP_CODE}" "${LATENCY_MS}" >> "${LOG_FILE}" 2>/dev/null || true
fi

echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) healthcheck: game=${GAME} http=${HTTP_CODE} latencyMs=${LATENCY_MS}"
