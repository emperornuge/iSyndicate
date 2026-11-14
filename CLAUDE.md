# CLAUDE.md — working in the iSyndicate repo

Guidance for AI agents (and humans) changing this codebase. The short
version: this is a small, deliberately dependency-light game. Keep it that
way, preserve the security invariants below, and verify every change by
building and booting, not by reading alone.

## What this is

Multiplayer crime-empire game (iMobsters-style): Node/Express + SQLite
server, one React client shipped three ways (web, iOS Capacitor shell,
Android Capacitor shell). Web launches first on an Oracle Always Free VM;
both store tracks are CI-ready and gated only on the owner's Apple/Google
developer enrollments. Repo is private; the owner is the founder, agents
do the engineering.

## Commands

```bash
npm install                 # workspaces: root + client + server
npm run dev:server          # API on :3000 (node --watch), data in server/data/
cd client && npx vite       # dev UI on :5173, /api proxied to :3000
npm run build:client        # production web bundle -> client/dist
npm run cap:sync            # sync web bundle into ios/ + android/ shells
```

Smoke test after any server change: boot with a throwaway data dir
(`DATA_DIR=/tmp/x PORT=3199 node server/src/index.js`), check
`GET /healthz`, create a player via `POST /api/login`, exercise the
endpoint you touched, kill the process. Never smoke-test against a real
player database.

## Security invariants — do not break these

1. **Two codes, two jobs.** `users.code` is the PUBLIC recruit code
   (mob invites only — never accepted as a credential anywhere).
   `users.recoveryCode` is the PRIVATE recovery key (login recovery +
   delete confirmation). They were split after a review found the
   original design let anyone who'd been recruited hijack/delete the
   recruiter's account.
2. **Tokens are hash-only.** The server stores `users.tokenHash`
   (SHA-256) and nothing else; plaintext tokens exist only in responses
   at issuance/rotation and in the client's local storage.
3. **Sanitizers are the boundary.** Public payloads use `sanitizeUser`
   (contains NEITHER code). Owner payloads use `sanitizeOwnerUser` (adds
   both codes) and may only be sent to the token-authenticated owner.
   If you add a user field, decide explicitly which sanitizer it
   belongs in — default to neither.
4. **Bots are unclaimable.** Seeded bots (`bot_*` ids) have a tokenHash
   whose plaintext was discarded and `recoveryCode = NULL`. Login,
   recovery, invite-targeting edge cases, and deletion must all keep
   rejecting them as actors. Nobody touches the Don.
5. **Rate limits are layered** (`server/src/ratelimit.js`): general
   300/min/IP, login 10/min/IP, creation 5/hour/IP, per-username
   recovery lockout (5 fails → 15 min). Counters are in-memory — the
   server is a single process by design; don't add a second process or
   replica without moving limits (and the tick loop) to shared state.
6. **No PII, ever.** Accounts are a chosen username + gameplay state.
   No emails, no analytics, no third-party SDKs. `metadata/data-safety.md`
   is written from this ground truth — a feature that changes it must
   update the store paperwork in the same change.

## Engineering conventions

- Server is plain CommonJS on Node ≥ 22.5 (`node:sqlite` is built in —
  that's why there are no native deps). Runtime dependencies are exactly
  `express` + `cors`; think hard before adding one. Client deps are
  React + Vite + Tailwind.
- Comments explain *why* (threat model, store rule, historical bug),
  not what the line does. Match that.
- The tick loop (`game.js:startTick`) regenerates stats and pays real
  estate income for every user every 3s from a single interval. Income
  period is `periodSec` (60) in the catalog; the loop hardcodes a 60s
  income step to match — change both together.
- Combat (`computeBattlePower`) takes, per category (weapon/armor/
  vehicle), the best `mobSize` items. The client mirrors this for its
  "Active Loadout" display — keep them in sync.
- Root `package.json` carries an npm `overrides` pin (`uuid ^11.1.1`):
  `xcode` (iOS build tooling) pins a vulnerable uuid and no parent bump
  can fix it. Don't remove the override as "cleanup".
- Dependabot groups updates; sibling PRs for the same root bump are
  common. Merge the superset, close the superseded ones with a comment.
  Verify merges with a fresh install + build + boot smoke.
- Git: work lands on `main` (CI builds stores from it). Commit messages
  say what changed and why; security changes name the threat fixed.

## Data discipline

- The player DB is `game.db` under `DATA_DIR` (`server/data/` locally,
  `/var/lib/isyndicate` in production). It is never committed
  (`.gitignore` covers `*.db*`, `server/data/`). Production backups and
  restore procedure: `deploy/DEPLOY-WEB.md`.
- Schema changes go through the guarded-migration pattern in
  `db.js:initDb` (CREATE TABLE IF NOT EXISTS + PRAGMA column checks +
  ALTER TABLE) — existing player DBs must boot unchanged.

## Deploys

- **Web (live path):** rsync a checkout to the Oracle VM, run
  `deploy/provision.sh` (idempotent). Caddy serves the client + `site/`
  + `metadata/*.html` pages and proxies `/api`. Runbook:
  `deploy/DEPLOY-WEB.md`; firewall trap (two layers):
  `deploy/oracle-firewall.md`.
- **iOS:** `.github/workflows/ios-testflight.yml` on push to `main`
  (5 ASC/API_URL secrets). **Android:** `android-play.yml` produces a
  signed AAB artifact for manual Play upload (4 ANDROID_* secrets +
  API_URL). Both are inert until the owner enrolls and adds secrets.
- Store text/privacy: `metadata/store-listing.md` is canonical;
  `metadata/app-store-listing.md` is a superseded draft kept for history.
  `[DEVELOPER EMAIL]` / URL placeholders in `metadata/` get real values
  only at submission time.

## Known quirks

- Client polls `GET /api/user/:id` every 3s; the poll effect depends on
  the user object, so the interval resets on each refresh — cadence is
  still ~3s in practice.
- The seeded bots' cash can be farmed down by repeated attacks (they
  don't refill). Acceptable for launch; a refill would go in `seedBots`
  or the tick loop.
- `npm audit` results for this repo come from Dependabot (GitHub UI);
  some sandboxes block the npm audit endpoint — don't report audit
  status you didn't actually observe.
