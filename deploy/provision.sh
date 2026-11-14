#!/usr/bin/env bash
# =============================================================================
# iSyndicate — provisioning for an Oracle Cloud Always Free ARM VM (Ubuntu)
#
# One idempotent script that takes a fresh Ubuntu VM to a live game:
#   Node 24 + Caddy installed, `isyndicate` system user, app in /opt/isyndicate,
#   SQLite data in /var/lib/isyndicate, systemd service on boot, Caddy serving
#   the built client + privacy/delete pages over HTTPS (Let's Encrypt via an
#   <IP>.sslip.io hostname — no domain purchase needed), OS firewall opened
#   for 80/443.
#
# USAGE (run as root, from a checkout of this repo on the VM):
#   sudo bash deploy/provision.sh
#
# Re-running is safe and is also the UPDATE path: it re-syncs the code,
# reinstalls deps, rebuilds the client, refreshes the static pages and
# restarts the service. See deploy/DEPLOY-WEB.md.
#
# Optional environment overrides:
#   PUBLIC_IP   VM public IPv4. Default: auto-detected via api.ipify.org.
#               Needed to build the https://<IP>.sslip.io hostname.
#   REPO_URL    Git URL used ONLY if this script is run outside a repo
#               checkout and /opt/isyndicate is empty.
#               Default: git@github.com:emperornuge/iSyndicate.git (SSH —
#               the repo is private, so this fallback needs a read-only
#               deploy key on the VM; see deploy/DEPLOY-WEB.md).
#
# Console-side prerequisites (human, one time) are in deploy/oracle-firewall.md:
# the VM must exist, have a public IP, and its OCI security list must allow
# inbound 80/443 — this script opens the OS-level firewall to match.
# =============================================================================
set -euo pipefail

# --------------------------------------------------------------------------
# Configuration (fixed layout — the systemd unit and Caddyfile rely on these)
# --------------------------------------------------------------------------
APP_USER="isyndicate"
APP_DIR="/opt/isyndicate"                 # application code (git checkout)
DATA_DIR="/var/lib/isyndicate"            # SQLite DB lives here (game.db)
PAGES_DIR="/var/www/isyndicate-pages"     # privacy-policy.html, delete-account.html
BACKUP_DIR="/var/backups/isyndicate"      # DB backups (see DEPLOY-WEB.md)
SERVER_PORT="3000"                        # Node listens here; Caddy proxies to it
NODE_MAJOR="24"                           # server requires >=22.5 (node:sqlite)
PLACEHOLDER_IP="203.0.113.10"             # placeholder in deploy/Caddyfile
REPO_URL="${REPO_URL:-git@github.com:emperornuge/iSyndicate.git}"

export DEBIAN_FRONTEND=noninteractive

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run as root: sudo bash deploy/provision.sh"

# Directory containing this script (deploy/) and the repo root above it.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

# --------------------------------------------------------------------------
# Public IP (for the <IP>.sslip.io hostname + Let's Encrypt)
# --------------------------------------------------------------------------
if [ -z "${PUBLIC_IP:-}" ]; then
  PUBLIC_IP="$(curl -fsSL --max-time 10 https://api.ipify.org 2>/dev/null || true)"
fi
if [ -n "${PUBLIC_IP:-}" ]; then
  SITE_HOST="${PUBLIC_IP}.sslip.io"
  log "Site hostname: ${SITE_HOST}"
else
  SITE_HOST="${PLACEHOLDER_IP}.sslip.io"
  echo "WARNING: could not detect the public IP. The Caddyfile keeps the" >&2
  echo "placeholder ${SITE_HOST} — HTTPS will not work until you re-run with" >&2
  echo "PUBLIC_IP=<vm-public-ip> bash deploy/provision.sh" >&2
fi

# --------------------------------------------------------------------------
# 1. System packages: Node 24 (NodeSource, arm64) + Caddy + tools
# --------------------------------------------------------------------------
log "Installing system packages"
apt-get update -y
apt-get install -y ca-certificates curl gnupg git rsync sqlite3 \
  apt-transport-https debian-keyring debian-archive-keyring iptables-persistent

NODE_OK=0
if command -v node >/dev/null 2>&1; then
  if [ "$(node -p 'process.versions.node.split(".")[0]')" -ge "${NODE_MAJOR}" ]; then
    NODE_OK=1
  fi
fi
if [ "${NODE_OK}" -eq 0 ]; then
  log "Installing Node.js ${NODE_MAJOR} (NodeSource)"
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -y nodejs
fi
log "Node: $(node --version), npm: $(npm --version)"

if ! command -v caddy >/dev/null 2>&1; then
  log "Installing Caddy"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi
log "Caddy: $(caddy version | head -1)"

# --------------------------------------------------------------------------
# 2. System user + directory layout
# --------------------------------------------------------------------------
if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  log "Creating system user '${APP_USER}'"
  useradd --system --home-dir "${APP_DIR}" --no-create-home \
    --shell /usr/sbin/nologin "${APP_USER}"
fi

install -d -m 755 -o root -g root "${APP_DIR}"
install -d -m 750 -o "${APP_USER}" -g "${APP_USER}" "${DATA_DIR}"
install -d -m 755 -o root -g root "${PAGES_DIR}"
install -d -m 750 -o root -g root "${BACKUP_DIR}"

# --------------------------------------------------------------------------
# 3. Application code -> /opt/isyndicate
# --------------------------------------------------------------------------
if [ -f "${SRC_DIR}/package.json" ]; then
  if [ "${SRC_DIR}" != "${APP_DIR}" ]; then
    log "Syncing code ${SRC_DIR} -> ${APP_DIR}"
    # node_modules and client/dist are rebuilt below; everything else
    # (including .git, so `git pull` updates work) is mirrored.
    rsync -a --delete \
      --exclude 'node_modules' --exclude 'client/dist' \
      "${SRC_DIR}/" "${APP_DIR}/"
  else
    log "Running from ${APP_DIR} itself — no code sync needed"
  fi
elif [ ! -d "${APP_DIR}/.git" ]; then
  log "No local checkout found — cloning ${REPO_URL}"
  # Private-repo fetch as root into a temp dir (ownership fixed by the
  # chown -R below, before anything runs the code). Requires a read-only
  # deploy key on the VM; a bare https clone of a private repo fails.
  TMP_CLONE="$(mktemp -d)"
  git clone "${REPO_URL}" "${TMP_CLONE}/app" || die "Clone failed — the repo is private. Either rsync a checkout up from an authorized machine, or add a read-only deploy key to the repo and re-run (see deploy/DEPLOY-WEB.md)."
  rsync -a "${TMP_CLONE}/app/" "${APP_DIR}/"
  rm -rf "${TMP_CLONE}"
else
  log "Keeping existing checkout in ${APP_DIR}"
fi
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

# --------------------------------------------------------------------------
# 4. Dependencies + production client build (as the app user)
#    VITE_API_URL is deliberately UNSET: the web build must call the API
#    with relative /api paths so it hits this same origin via Caddy.
#    (The iOS bundle build sets VITE_API_URL explicitly — different target.)
# --------------------------------------------------------------------------
log "Installing npm dependencies (workspaces: server + client)"
runuser -u "${APP_USER}" -- env HOME="${APP_DIR}" PATH="${PATH}" bash -c \
  "cd '${APP_DIR}' && (npm ci --no-audit --no-fund || npm install --no-audit --no-fund)"

log "Building web client (client/dist)"
runuser -u "${APP_USER}" -- env HOME="${APP_DIR}" PATH="${PATH}" bash -c \
  "cd '${APP_DIR}' && env -u VITE_API_URL npm run build:client"
# Caddy (running as user 'caddy') must be able to read the build output.
chmod -R a+rX "${APP_DIR}/client/dist"

# --------------------------------------------------------------------------
# 5. Static policy pages (stable URLs for the store listings)
# --------------------------------------------------------------------------
log "Publishing privacy / delete-account pages to ${PAGES_DIR}"
install -m 644 "${APP_DIR}/metadata/privacy-policy.html" "${PAGES_DIR}/privacy-policy.html"
install -m 644 "${APP_DIR}/metadata/delete-account.html" "${PAGES_DIR}/delete-account.html"
log "Publishing site pages (about / status) to ${PAGES_DIR}"
install -m 644 "${APP_DIR}/site/about.html" "${PAGES_DIR}/about.html"
install -m 644 "${APP_DIR}/site/status.html" "${PAGES_DIR}/status.html"
chmod -R a+rX "${PAGES_DIR}"

# --------------------------------------------------------------------------
# 6. systemd service
# --------------------------------------------------------------------------
log "Installing systemd unit isyndicate.service"
install -m 644 "${SCRIPT_DIR}/isyndicate.service" /etc/systemd/system/isyndicate.service
systemctl daemon-reload
systemctl enable isyndicate.service
systemctl restart isyndicate.service

# --------------------------------------------------------------------------
# 6b. Ops heartbeat — the server's pulse, and every beat does real work:
#     health monitor every 5 min (publishes /status.json for the /status
#     page) and a nightly integrity-verified DB backup with rotation.
#     Scripts live in deploy/ops/ and are env-overridable for testing.
# --------------------------------------------------------------------------
log "Installing ops heartbeat (health monitor + nightly verified backup)"
install -m 755 "${SCRIPT_DIR}/ops/isyndicate-healthcheck.sh" /usr/local/sbin/isyndicate-healthcheck.sh
install -m 755 "${SCRIPT_DIR}/ops/isyndicate-backup.sh" /usr/local/sbin/isyndicate-backup.sh
install -m 644 "${SCRIPT_DIR}/ops/isyndicate-ops.cron" /etc/cron.d/isyndicate-ops
touch /var/log/isyndicate-health.log /var/log/isyndicate-backup.log

# --------------------------------------------------------------------------
# 7. Caddy (TLS + static host + /api reverse proxy)
# --------------------------------------------------------------------------
log "Installing Caddyfile (site: ${SITE_HOST})"
sed "s/${PLACEHOLDER_IP}/${PUBLIC_IP:-${PLACEHOLDER_IP}}/g" \
  "${SCRIPT_DIR}/Caddyfile" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy

# --------------------------------------------------------------------------
# 8. OS-level firewall (Ubuntu images on Oracle ship restrictive iptables:
#    everything except SSH/ICMP is rejected before it reaches Caddy).
#    The OCI security list must ALSO allow 80/443 — see oracle-firewall.md.
# --------------------------------------------------------------------------
log "Opening OS firewall for 80/443"
for port in 80 443; do
  if ! iptables -C INPUT -p tcp --dport "${port}" -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null; then
    iptables -I INPUT -p tcp --dport "${port}" -m conntrack --ctstate NEW -j ACCEPT
  fi
done
if command -v netfilter-persistent >/dev/null 2>&1; then
  netfilter-persistent save || true
fi
if command -v ufw >/dev/null 2>&1 && ufw status | grep -qi '^Status: active'; then
  ufw allow 80/tcp
  ufw allow 443/tcp
fi

# --------------------------------------------------------------------------
# 9. Smoke check + summary
# --------------------------------------------------------------------------
log "Waiting for the game server on 127.0.0.1:${SERVER_PORT}"
HEALTH=""
for _ in $(seq 1 30); do
  if HEALTH="$(curl -fsS --max-time 2 "http://127.0.0.1:${SERVER_PORT}/healthz" 2>/dev/null)"; then
    break
  fi
  sleep 1
done
[ -n "${HEALTH}" ] || die "Server did not answer /healthz — check: journalctl -u isyndicate -e"
echo "healthz: ${HEALTH}"

# First heartbeat now, so /status is truthful from minute one instead of
# waiting for the first cron tick. Best-effort: cron retries every 5 min.
/usr/local/sbin/isyndicate-healthcheck.sh || true

cat <<EOF

========================================================================
 iSyndicate is deployed.

   Game:      https://${SITE_HOST}/
   About:     https://${SITE_HOST}/about
   Status:    https://${SITE_HOST}/status
   Privacy:   https://${SITE_HOST}/privacy
   Deletion:  https://${SITE_HOST}/delete-account
   API check: https://${SITE_HOST}/healthz

 Data (SQLite):  ${DATA_DIR}/game.db
 Logs:           journalctl -u isyndicate -f
 Updates:        cd ${APP_DIR} && sudo -u ${APP_USER} git pull \\
                 && sudo bash deploy/provision.sh
 Backups:        see deploy/DEPLOY-WEB.md

 Note: the Let's Encrypt certificate is issued on Caddy's first run and
 can take a minute; if https fails at first, check ports 80/443 are open
 in the OCI security list (deploy/oracle-firewall.md) and retry.
========================================================================
EOF
