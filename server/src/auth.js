/**
 * Device session tokens — the game's only credential layer.
 *
 * There are no passwords. When an account is created, the server issues a
 * random session token; the client stores it on the device and sends it
 * with every request (X-Session-Token header, or Authorization: Bearer).
 * The server stores ONLY the token's SHA-256 hash (users.tokenHash), so a
 * database leak — or a scraped username — never yields a usable credential.
 *
 * Recovery: presenting the account's private RECOVERY KEY at /login
 * rotates the token — a new token is issued and the old one dies. The
 * recovery key is a credential and must stay private.
 *
 * Two codes, two jobs (do not conflate them):
 *   - `code` (users.code): the PUBLIC recruit code. Players share it
 *     freely so others can add them via /api/mob/invite. It is NOT a
 *     credential and never grants account access.
 *   - `recoveryCode` (users.recoveryCode): the PRIVATE recovery key.
 *     8 chars, shown only to the authenticated owner, and the only code
 *     accepted for login recovery and code-confirmed account deletion.
 */
const crypto = require('crypto');

// Unambiguous alphabet for recovery keys: no 0/O/1/I (and no lowercase —
// keys are compared case-insensitively and displayed uppercase).
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Generate a fresh private recovery key (8 chars, ~40 bits of entropy).
// Brute force is blunted by the per-username recovery lockout in
// ratelimit.js (5 failed attempts → 15-minute lock).
function generateRecoveryCode() {
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)];
  }
  return out;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

// Issue a fresh token; returns the plaintext (shown to the client once)
// and the hash (the only thing persisted).
function issueToken() {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, tokenHash: hashToken(token) };
}

// A token hash whose plaintext is generated and immediately discarded.
// Used for seeded bot accounts so they can never be logged into, claimed,
// or recovered — no valid token for them exists anywhere.
function unclaimableTokenHash() {
  return hashToken(crypto.randomBytes(32).toString('hex'));
}

// Constant-time check of a presented token against a user's stored hash.
function verifyToken(user, token) {
  if (!user || !user.tokenHash || !token) return false;
  const presented = Buffer.from(hashToken(token));
  const stored = Buffer.from(String(user.tokenHash));
  return presented.length === stored.length && crypto.timingSafeEqual(presented, stored);
}

// Pull the session token off a request: X-Session-Token header first,
// then the Authorization: Bearer fallback.
function extractToken(req) {
  const direct = req.get('x-session-token');
  if (direct && direct.trim()) return direct.trim();
  const auth = req.get('authorization');
  if (auth && /^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (token) return token;
  }
  return null;
}

module.exports = { hashToken, issueToken, unclaimableTokenHash, verifyToken, extractToken, generateRecoveryCode };
