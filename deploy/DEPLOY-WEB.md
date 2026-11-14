# iSyndicate — free web deployment runbook (Oracle Always Free)

Goal: the full game — Node server + built web client — live at
**`https://<VM_PUBLIC_IP>.sslip.io`** on an Oracle Cloud Always Free ARM VM
(2 OCPU / 12 GB RAM, persistent disk), for **$0/month**. No domain purchase.

## Design

```
internet ──HTTPS──> Caddy (this VM, :80/:443, auto Let's Encrypt)
                      ├── /            -> static files: client/dist (the game)
                      ├── /about, /status, /status.json
                      │                -> static files: site/*.html + monitor output
                      ├── /privacy, /delete-account
                      │                -> static files: metadata/*.html
                      └── /api/*, /healthz
                                       -> reverse proxy 127.0.0.1:3000
                                            Node (systemd: isyndicate.service)
                                            SQLite: /var/lib/isyndicate/game.db
```

**Why Caddy in front instead of Node serving everything?**

- `server/src/index.js` today serves **only** the API: `/healthz`, `/api/*`,
  and a plain-text message at `/`. There is no static-file serving, and
  making Node do it would mean changing server code *and* still adding a
  TLS terminator in front (Node has no built-in HTTPS/ACME). Caddy needs
  zero server changes, terminates TLS with automatic Let's Encrypt, and
  serves the Vite build directly. One fewer moving part changed, one
  well-understood part added.
- Same-origin by construction: the web client is built **without**
  `VITE_API_URL`, so it calls relative `/api` paths on the same origin
  (`client/src/api.js` defaults `API_URL` to `''`). No CORS involved.
- *Alternative (not used):* if you ever retire Caddy, the exact Node tweak
  would be, in `server/src/index.js` after the `/api` mount:
  ```js
  const path = require('path');
  app.use(express.static(path.join(__dirname, '..', '..', 'client', 'dist')));
  app.get('*', (req, res) =>
    res.sendFile(path.join(__dirname, '..', '..', 'client', 'dist', 'index.html')));
  ```
  plus a separate HTTPS solution. Documented here only for completeness —
  the shipped design does not require it.

## Who does what

| Step | Owner (human) | Agent (over SSH) |
|---|---|---|
| Oracle account signup (card = verification only) | ✅ | — |
| Choose home region (**permanent**), create VM, SSH key | ✅ | — |
| Open 80/443 in OCI security list | ✅ | — |
| Point anything at a domain | nobody — sslip.io is automatic | — |
| Get this repo onto the VM | ✅ first time (or grant SSH access) | ✅ |
| Run `provision.sh`, verify, updates, backups, logs | — | ✅ |
| Fill `[DEVELOPER EMAIL]` placeholders in `metadata/*.html` | ✅ decision | ✅ edit |

## Prerequisites

- Oracle Always Free account + VM created and 80/443 open in the OCI
  security list — full click-path in **[oracle-firewall.md](oracle-firewall.md)**.
- SSH access to the VM as `ubuntu` (key from VM creation).
- This repo available on the VM. **The repo is private**, so a bare
  `git clone https://…` from the VM will not work: either copy a checkout
  up (`rsync`/`scp` from an authorized machine — the normal path), or add
  a VM-specific read-only deploy key to the repo and clone over SSH.

## Steps: account exists → game live

1. **Owner:** finish every step in [oracle-firewall.md](oracle-firewall.md).
   Note the VM's public IP.
2. **Get the code onto the VM** (agent or owner) — repo is private, so
   copy a checkout up from an authorized machine:
   ```bash
   rsync -az --exclude node_modules --exclude .git ./ ubuntu@<VM_PUBLIC_IP>:~/iSyndicate/
   ssh ubuntu@<VM_PUBLIC_IP>
   cd iSyndicate
   ```
   (`provision.sh` works from any checkout. Alternative: a read-only
   deploy key on the VM + `git clone git@github.com:emperornuge/iSyndicate.git`.)
3. **Provision** (agent or owner):
   ```bash
   sudo bash deploy/provision.sh
   ```
   It installs Node 24 + Caddy, creates the `isyndicate` user, syncs the app
   to `/opt/isyndicate`, installs dependencies, builds the web client
   (no `VITE_API_URL`), publishes the policy pages, installs and starts the
   systemd service, installs the Caddyfile with your `<IP>.sslip.io`
   hostname, opens the OS firewall for 80/443, and smoke-checks `/healthz`.
   It is idempotent — re-running is safe.
   If the hostname comes out wrong (placeholder `203.0.113.10.sslip.io`),
   re-run with `PUBLIC_IP=<VM_PUBLIC_IP> sudo -E bash deploy/provision.sh`.
4. **Verify** with the checklist below. First HTTPS load can take ~a minute
   while Caddy obtains the certificate.

Your game is live. The store-listing URLs are:
`https://<IP>.sslip.io/privacy` and `https://<IP>.sslip.io/delete-account`
(also reachable as `/privacy-policy.html` and `/delete-account.html`).

## Verification checklist

```bash
# On the VM
curl -s http://127.0.0.1:3000/healthz            # {"ok":true,...}
systemctl status isyndicate caddy --no-pager

# From anywhere
curl -s https://<IP>.sslip.io/healthz            # {"ok":true,...} via Caddy
curl -sI https://<IP>.sslip.io/                  # 200, the game page
curl -s https://<IP>.sslip.io/privacy | head -3  # privacy policy HTML
curl -s https://<IP>.sslip.io/delete-account | head -3
```

- [ ] Open `https://<IP>.sslip.io/` in a browser — game loads, valid TLS.
- [ ] Register a new player in the game (pick a throwaway username).
- [ ] Play one mission; note the player's cash/level.
- [ ] `sudo reboot` the VM; wait ~1 minute.
- [ ] Reload the game, log back in — **the same player still exists** with
      the same cash/level (proves the DB persisted in `/var/lib/isyndicate`
      and the service came back on boot).

## Shipping updates

Re-copy the code and re-run provisioning — it is idempotent (deps,
rebuild, pages, restart):

```bash
rsync -az --exclude node_modules --exclude .git ./ ubuntu@<VM_PUBLIC_IP>:~/iSyndicate/
ssh ubuntu@<VM_PUBLIC_IP> 'cd iSyndicate && sudo bash deploy/provision.sh'
```

(If the VM was set up with a repo deploy key instead, `git pull` inside
the checkout works too — same provision step afterwards.)

That one flow covers server changes, client changes, and policy-page
changes. For a quick restart only: `sudo systemctl restart isyndicate`.

⚠️ Never delete or move `/var/lib/isyndicate` — that's the player database,
deliberately kept outside the code checkout so updates can't touch it.

## The heartbeat: site, status, backups (deploy/ops/)

The box has a public face and a pulse, and every beat does real work —
this is also what keeps the VM from ever reading as "idle" to Oracle
(see the reclaim note under Logs & troubleshooting):

- **`/about`** — the game's front door (`site/about.html`): pitch, Play
  button, links to status/privacy/deletion.
- **`/status`** — live server status (`site/status.html`), rendering
  `/status.json`.
- **Health monitor** — `deploy/ops/isyndicate-healthcheck.sh`, cron every
  5 minutes: probes `127.0.0.1:3000/healthz`, atomically rewrites
  `/var/www/isyndicate-pages/status.json`, appends to
  `/var/log/isyndicate-health.log`. A status report older than ~12
  minutes means the monitor itself is down — the page says so.
- **Nightly backup** — `deploy/ops/isyndicate-backup.sh`, cron at 03:17
  UTC: verified backup of the player DB (below).

All of it is installed by `provision.sh` (scripts to `/usr/local/sbin`,
schedule to `/etc/cron.d/isyndicate-ops`) — no manual cron setup.

Verify after deploy:

```bash
cat /var/www/isyndicate-pages/status.json   # game:"up", recent checkedAt
curl -s https://<VM_IP>.sslip.io/status     # page loads
ls -lt /var/backups/isyndicate | head       # first backup after 03:17 UTC
tail /var/log/isyndicate-health.log         # one line every 5 minutes
```

## Backing up the player database

Automated nightly (above): online backup → `PRAGMA integrity_check` on
the copy (a copy that fails is deleted and the run fails loudly) →
rotation keeps the newest 14 verified copies in
`/var/backups/isyndicate`, logged to `/var/log/isyndicate-backup.log`.

Manual backup, any time (SQLite online backup, safe mid-game):

```bash
sudo /usr/local/sbin/isyndicate-backup.sh
```

Restore = stop the service, copy a backup over `game.db` (also remove any
stale `game.db-wal`/`game.db-shm` next to it), start the service:

```bash
sudo systemctl stop isyndicate
sudo cp /var/backups/isyndicate/game-YYYY-MM-DD.db /var/lib/isyndicate/game.db
sudo rm -f /var/lib/isyndicate/game.db-wal /var/lib/isyndicate/game.db-shm
sudo chown isyndicate:isyndicate /var/lib/isyndicate/game.db
sudo systemctl start isyndicate
```

## Logs & troubleshooting

```bash
journalctl -u isyndicate -f          # game server (stdout/stderr)
journalctl -u isyndicate -e          # last boot's errors
journalctl -u caddy -f               # Caddy / certificate issuance
tail -f /var/log/caddy/isyndicate-access.log   # HTTP access log (JSON)
```

- **502 Bad Gateway from Caddy** → Node is down: `systemctl status isyndicate`,
  then `journalctl -u isyndicate -e`.
- **HTTPS certificate errors / Caddy retrying ACME** → ports 80/443 must be
  open in *both* the OCI security list and iptables (see
  oracle-firewall.md), or the shared sslip.io Let's Encrypt rate limit was
  hit — wait an hour and `sudo systemctl restart caddy`.
- **Site loads but API calls fail** → check the client was built without
  `VITE_API_URL` (re-run `provision.sh`; it explicitly unsets it) and that
  `curl http://127.0.0.1:3000/healthz` works locally.
- **Everything worked, then the VM vanished** → Oracle reclaims Always Free
  instances that stay nearly idle for 7 days (CPU/network/memory all under
  ~20%). A live game with players is normally fine; a forgotten test VM is
  not. There's no warning email you can rely on — keep the backups.
  The ops heartbeat (5-min health monitor, nightly backup, real site and
  game traffic) keeps the box visibly *working*; it lowers this risk, it
  does not repeal Oracle's rule.
