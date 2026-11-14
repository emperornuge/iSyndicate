/**
 * Dependency-free, in-memory rate limiting.
 *
 * NOTE (single-process caveat): all counters live in this process's
 * memory. That is fine at this game's scale — the server is a single
 * Node process (one systemd instance on the Oracle VM). If the API ever runs as
 * multiple processes/replicas, these limits become per-instance and a
 * shared store (Redis etc.) would be needed. Counters also reset when
 * the process restarts.
 *
 * Three layers:
 *   1. General /api ceiling — blunt scraping floods. Set generously:
 *      the real client polls state every 3 seconds (~20 req/min), so
 *      300/min/IP is ~15x headroom for a player behind shared NAT.
 *   2. Login limiter — POST /api/login, 10 attempts/minute/IP.
 *   3. Account-creation budget — max 5 NEW accounts/hour/IP, consumed
 *      by the login handler only when it actually creates an account.
 *   Plus a per-username recovery lockout: 5 failed recovery-key
 *   attempts lock code-recovery for that username for 15 minutes
 *   (token-based session logins are unaffected).
 */

function clientIp(req) {
  // req.ip honors Express `trust proxy` (enabled in production via
  // TRUST_PROXY=1 in index.js, where Caddy sits in front and sets
  // X-Forwarded-For). Without trust proxy this is the socket address.
  return req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
}

// --- Fixed-window counter store -----------------------------------------
const windows = new Map(); // key -> { count, resetAt }

function hit(key, windowMs) {
  const now = Date.now();
  let entry = windows.get(key);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    windows.set(key, entry);
  }
  entry.count += 1;
  return { count: entry.count, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}

// Periodic sweep so one-hit IPs don't accumulate forever. unref'd so it
// never keeps a test process alive.
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of windows) {
    if (now >= entry.resetAt) windows.delete(key);
  }
  for (const [name, lock] of recoveryLocks) {
    if (now >= lock.resetAt && (!lock.lockUntil || now >= lock.lockUntil)) recoveryLocks.delete(name);
  }
}, 60_000);
if (sweep.unref) sweep.unref();

function tooMany(res, retryAfterSec, message) {
  res.set('Retry-After', String(retryAfterSec));
  return res.status(429).json({ error: message || 'Too many requests. Please slow down and try again shortly.' });
}

// Express middleware factory: fixed window per key (default: per IP).
function createLimiter({ windowMs, max, keyFn, message }) {
  return (req, res, next) => {
    const key = keyFn ? keyFn(req) : clientIp(req);
    const { count, retryAfterSec } = hit(key, windowMs);
    if (count > max) return tooMany(res, retryAfterSec, message);
    next();
  };
}

// General API ceiling: 300 requests/minute/IP.
const generalLimiter = createLimiter({
  windowMs: 60_000,
  max: 300,
  keyFn: (req) => `api:${clientIp(req)}`,
});

// Login attempts: 10/minute/IP (creations have their own budget below).
const loginLimiter = createLimiter({
  windowMs: 60_000,
  max: 10,
  keyFn: (req) => `login:${clientIp(req)}`,
  message: 'Too many sign-in attempts. Please wait a minute and try again.',
});

// --- Account-creation budget (5 new accounts/hour/IP) --------------------
const CREATION_WINDOW_MS = 60 * 60_000;
const CREATION_MAX = 5;

function tryConsumeCreation(ip) {
  const { count } = hit(`create:${ip}`, CREATION_WINDOW_MS);
  return count <= CREATION_MAX;
}

function creationRetryAfter(ip) {
  const entry = windows.get(`create:${ip}`);
  if (!entry) return 60;
  return Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
}

// --- Per-username recovery lockout ----------------------------------------
// After 5 failed recovery-key attempts for a username, code-recovery
// for that username locks for 15 minutes. Successful recovery clears
// the counter. Token (session resume) logins never touch this.
const RECOVERY_MAX_FAILS = 5;
const RECOVERY_LOCK_MS = 15 * 60_000;
const RECOVERY_WINDOW_MS = 15 * 60_000;
const recoveryLocks = new Map(); // lower(username) -> { fails, resetAt, lockUntil }

function recoveryKey(username) {
  return String(username || '').trim().toLowerCase();
}

function isRecoveryLocked(username) {
  const lock = recoveryLocks.get(recoveryKey(username));
  return !!(lock && lock.lockUntil && Date.now() < lock.lockUntil);
}

function recoveryLockRetryAfter(username) {
  const lock = recoveryLocks.get(recoveryKey(username));
  if (!lock || !lock.lockUntil) return 0;
  return Math.max(1, Math.ceil((lock.lockUntil - Date.now()) / 1000));
}

// Record one failed recovery attempt. Returns true if this failure
// tripped (or extended) the lock.
function recordRecoveryFailure(username) {
  const key = recoveryKey(username);
  const now = Date.now();
  let lock = recoveryLocks.get(key);
  if (!lock || now >= lock.resetAt) {
    lock = { fails: 0, resetAt: now + RECOVERY_WINDOW_MS, lockUntil: 0 };
    recoveryLocks.set(key, lock);
  }
  lock.fails += 1;
  if (lock.fails >= RECOVERY_MAX_FAILS) {
    lock.lockUntil = now + RECOVERY_LOCK_MS;
    return true;
  }
  return false;
}

function clearRecoveryFailures(username) {
  recoveryLocks.delete(recoveryKey(username));
}

module.exports = {
  clientIp,
  generalLimiter,
  loginLimiter,
  tryConsumeCreation,
  creationRetryAfter,
  isRecoveryLocked,
  recoveryLockRetryAfter,
  recordRecoveryFailure,
  clearRecoveryFailures,
};
