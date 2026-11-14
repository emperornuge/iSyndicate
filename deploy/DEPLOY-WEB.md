# iSyndicate — free web deployment runbook (Oracle Always Free)

Goal: the full game — Node server + built web client — live at
**`https://<VM_PUBLIC_IP>.sslip.io`** on an Oracle Cloud Always Free ARM VM
(2 OCPU / 12 GB RAM, persistent disk), for **$0/month**. No domain purchase.

## Design

```
internet ──HTTPS──> Caddy (this VM, :80/:443, auto Let's Encrypt)
                      ├── /            -> static files: client/dist (the game)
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
- This repo available on the VM (clone or copy), or direct `git clone` from
  the VM (the repo is public: `https://github.com/emperornuge/iSyndicate.git`).

## Steps: account exists → game live

1. **Owner:** finish every step in [oracle-firewall.md](oracle-firewall.md).
   Note the VM's public IP.
2. **Get the code onto the VM** (agent or owner):
   ```bash
   ssh -i ~/isyndicate-oci.key ubuntu@<VM_PUBLIC_IP>
   git clone https://github.com/emperornuge/iSyndicate.git
   cd iSyndicate
   ```
   (Or `scp -r` a local checkout up — `provision.sh` works from any checkout.)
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

The app directory `/opt/isyndicate` is a full git checkout owned by the
`isyndicate` user:

```bash
cd /opt/isyndicate
sudo -u isyndicate git pull
sudo bash deploy/provision.sh     # idempotent: deps, rebuild, pages, restart
```

That one flow covers server changes, client changes, and policy-page
changes. For a quick restart only: `sudo systemctl restart isyndicate`.

⚠️ Never delete or move `/var/lib/isyndicate` — that's the player database,
deliberately kept outside the code checkout so updates can't touch it.

## Backing up the player database

Single file: `/var/lib/isyndicate/game.db` (SQLite, WAL mode). Use
SQLite's online backup (installed by `provision.sh` as the `sqlite3` CLI)
so the copy is consistent even mid-game:

```bash
sudo sqlite3 /var/lib/isyndicate/game.db \
  ".backup /var/backups/isyndicate/game-$(date +%F-%H%M).db"
```

Nightly cron (root) — write to `/etc/cron.d/isyndicate-backup`:

```cron
15 4 * * * root sqlite3 /var/lib/isyndicate/game.db ".backup /var/backups/isyndicate/game-$(date +\%F).db" && find /var/backups/isyndicate -name 'game-*.db' -mtime +14 -delete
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
