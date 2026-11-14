/**
 * REST API endpoints — ported 1:1 from the original prototype.
 */
const express = require('express');
const { getUser, findByUsername, findByCode, createUser, saveUser, deleteUser, listUsers } = require('./db');
const {
  MISSIONS, ITEMS, REAL_ESTATE,
  computeBattlePower, processLevelUp, sanitizeUser, sanitizeOwnerUser, addLog,
} = require('./game');
const { issueToken, verifyToken, extractToken, generateRecoveryCode } = require('./auth');
const {
  clientIp, loginLimiter, tryConsumeCreation, creationRetryAfter,
  isRecoveryLocked, recoveryLockRetryAfter, recordRecoveryFailure, clearRecoveryFailures,
} = require('./ratelimit');

const router = express.Router();

// --- Session-token enforcement -------------------------------------------
// Every state-changing endpoint, and GET /user/:id, requires the acting
// account's session token (auth.js). getActorId pulls the acting user's
// id out of the request (body userId for POSTs, :id param for /user/:id);
// the presented token must hash-match THAT account. Missing, malformed,
// or another account's token → 401 with no game state attached.
// Public read-only data (catalogs, fight target lists) stays open — those
// responses never contain either code or any credential material.

function requireAuth(getActorId) {
  return (req, res, next) => {
    const actorId = getActorId(req);
    const user = actorId ? getUser(actorId) : null;
    if (!user || !verifyToken(user, extractToken(req))) {
      return res.status(401).json({
        error: 'Session token missing or invalid. Please log in again.',
        authError: true,
      });
    }
    req.authUser = user;
    next();
  };
}

const authBodyUser = requireAuth(req => req.body && req.body.userId);
const authParamUser = requireAuth(req => req.params.id);

// Auth & Load User
//
// Login is password-free, but a username alone no longer opens an
// existing account:
//   - New username → create the account and ISSUE a session token. The
//     plaintext token is returned exactly once (here); only its SHA-256
//     hash is stored. The account gets TWO codes: a public 5-char
//     recruit code (`code`, shareable, for mob invites) and a private
//     8-char recovery key (`recoveryCode`, a credential).
//   - Existing username + a valid session token for that account →
//     session resume, no new token.
//   - Existing username + the correct RECOVERY KEY (sent in the `code`
//     field) → device recovery: the token is ROTATED (new token
//     issued, old one killed) and returned with the user. The public
//     recruit code does NOT work here — it is not a credential.
//   - Existing username + wrong key → 403, and the failure feeds the
//     per-username recovery lockout (ratelimit.js): 5 failed attempts
//     lock code-recovery for that username for 15 minutes.
//   - Existing username with neither → 401 { needsCode: true }, and no
//     user state is returned.
//   Seeded bots can never be claimed: their stored token hash matches
//   no token in existence, and the recovery path rejects them outright.
// The route itself is rate-limited (loginLimiter, 10/min/IP), and
// account creation is separately budgeted (5 new accounts/hour/IP).
router.post('/login', loginLimiter, (req, res) => {
  const { username, code } = req.body || {};
  if (!username || !String(username).trim()) {
    return res.status(400).json({ error: 'Username required' });
  }
  const cleanName = String(username).trim().slice(0, 24);

  let user = findByUsername(cleanName);

  if (!user) {
    // Account-creation budget: blunts scripted mass-registration.
    const ip = clientIp(req);
    if (!tryConsumeCreation(ip)) {
      res.set('Retry-After', String(creationRetryAfter(ip)));
      return res.status(429).json({ error: 'Too many new accounts from this connection. Please try again later.' });
    }
    const { token, tokenHash } = issueToken();
    const id = `user_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    // Recruit codes must be unique: /mob/invite looks players up BY code,
    // so a collision would recruit the wrong mobster. 5 chars from a
    // 36-symbol alphabet is ~60M combinations, but check anyway.
    let randomCode = '';
    for (let attempt = 0; attempt < 10 && !randomCode; attempt++) {
      const candidate = Math.random().toString(36).substring(2, 7).toUpperCase();
      if (candidate.length === 5 && !findByCode(candidate)) randomCode = candidate;
    }
    if (!randomCode) return res.status(500).json({ error: 'Could not allocate a recruit code. Please try again.' });
    user = createUser({
      id,
      username: cleanName,
      code: randomCode,
      recoveryCode: generateRecoveryCode(),
      tokenHash,
      level: 1,
      exp: 0,
      expNext: 100,
      energy: 20,
      maxEnergy: 20,
      stamina: 10,
      maxStamina: 10,
      health: 100,
      maxHealth: 100,
      cash: 500,
      bank: 0,
      mobSize: 1, // Self
      inventory: {},
      properties: {},
      mobMembers: [],
      logs: [{ id: Date.now(), msg: 'Welcome to iSyndicate! Perform missions to start building your criminal empire.', time: 'Just now' }],
      lastTick: Date.now(),
      lastIncomeTick: Date.now(),
    });
    return res.json({ user: sanitizeOwnerUser(user), token });
  }

  const isBot = user.id.startsWith('bot_');

  // Session resume: the caller already holds this account's token.
  if (!isBot && verifyToken(user, extractToken(req))) {
    return res.json({ user: sanitizeOwnerUser(user) });
  }

  // Device recovery via the private recovery key (sent in the `code`
  // field — the field name is unchanged from the client's perspective,
  // but it is compared against recoveryCode, NEVER the public recruit
  // code). Legacy accounts with no recovery key yet (NULL) cannot use
  // this path until an authenticated session generates one for them.
  if (code !== undefined && code !== null && String(code).trim() !== '') {
    if (isRecoveryLocked(cleanName)) {
      res.set('Retry-After', String(recoveryLockRetryAfter(cleanName)));
      return res.status(429).json({
        error: 'Too many failed recovery attempts for this account. Recovery is locked for a while — a signed-in device still works.',
        authError: true,
      });
    }
    const matches = !isBot && !!user.recoveryCode &&
      String(code).trim().toUpperCase() === String(user.recoveryCode).toUpperCase();
    if (!matches) {
      recordRecoveryFailure(cleanName);
      return res.status(403).json({ error: 'That recovery key does not match this account.' });
    }
    clearRecoveryFailures(cleanName);
    const { token, tokenHash } = issueToken();
    user.tokenHash = tokenHash;
    saveUser(user);
    return res.json({ user: sanitizeOwnerUser(user), token });
  }

  return res.status(401).json({
    error: 'This mobster name is taken. Enter its recovery key to prove it is yours.',
    needsCode: true,
    authError: true,
  });
});

// Refresh State — owner only: the caller must hold this account's token.
router.get('/user/:id', authParamUser, (req, res) => {
  res.json({ user: sanitizeOwnerUser(req.authUser) });
});

// Delete Account (required by both app stores for apps with account creation).
// Two ways to prove ownership: the account's session token (the normal
// in-app path — the signed-in owner deleting their own account), or the
// account's private RECOVERY KEY (JSON body field "code", or ?code= as
// a fallback for clients/proxies that strip DELETE bodies). The public
// recruit code does NOT confirm deletion — anyone the player recruited
// may know it. The recovery key is shown only inside the owner's own
// Mob tab.
// Deleting an account that is already gone is a clean no-op, not an error.
router.delete('/user/:id', (req, res) => {
  const user = getUser(req.params.id);
  if (!user) return res.json({ success: true, deleted: false });

  // Path 1: valid owner session token.
  if (verifyToken(user, extractToken(req))) {
    deleteUser(user.id);
    return res.json({ success: true, deleted: true });
  }

  // Path 2: recovery-key confirmation.
  const code = (req.body && req.body.code) || req.query.code;
  if (!code || !user.recoveryCode || String(code).trim().toUpperCase() !== String(user.recoveryCode).toUpperCase()) {
    return res.status(403).json({ error: 'Recovery key does not match this account' });
  }

  deleteUser(user.id);
  res.json({ success: true, deleted: true });
});

// Catalog Fetch
router.get('/catalogs', (req, res) => {
  res.json({ missions: MISSIONS, items: ITEMS, properties: REAL_ESTATE });
});

// Do Mission API
router.post('/mission/do', authBodyUser, (req, res) => {
  const { userId, missionId } = req.body;
  const user = getUser(userId);
  const mission = MISSIONS.find(m => m.id === missionId);

  if (!user || !mission) return res.status(400).json({ error: 'Invalid operation' });
  if (user.level < mission.reqLevel) return res.status(400).json({ error: 'Level too low' });
  if (user.energy < mission.energy) return res.status(400).json({ error: 'Not enough energy!' });

  if (mission.reqItem) {
    const qty = user.inventory[mission.reqItem] || 0;
    if (qty < 1) {
      const itemDef = ITEMS.find(i => i.id === mission.reqItem);
      return res.status(400).json({ error: `Requires at least 1 x ${itemDef ? itemDef.name : 'required item'}` });
    }
  }

  // Deduct costs & generate rewards
  user.energy -= mission.energy;
  const cashWon = Math.floor(Math.random() * (mission.cashMax - mission.cashMin + 1)) + mission.cashMin;
  user.cash += cashWon;
  user.exp += mission.xp;

  processLevelUp(user);
  saveUser(user);

  res.json({
    success: true,
    cashWon,
    xpWon: mission.xp,
    user: sanitizeOwnerUser(user)
  });
});

// Buy Equipment / Property API
router.post('/shop/buy', authBodyUser, (req, res) => {
  const { userId, type, id } = req.body;
  const user = getUser(userId);
  if (!user) return res.status(400).json({ error: 'User missing' });

  if (type === 'item') {
    const item = ITEMS.find(i => i.id === id);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    if (user.cash < item.cost) return res.status(400).json({ error: 'Insufficient cash' });

    user.cash -= item.cost;
    user.inventory[id] = (user.inventory[id] || 0) + 1;
  } else if (type === 'property') {
    const prop = REAL_ESTATE.find(p => p.id === id);
    if (!prop) return res.status(404).json({ error: 'Property not found' });
    if (user.cash < prop.cost) return res.status(400).json({ error: 'Insufficient cash' });

    user.cash -= prop.cost;
    user.properties[id] = (user.properties[id] || 0) + 1;
  } else {
    return res.status(400).json({ error: 'Invalid purchase type' });
  }

  saveUser(user);
  res.json({ success: true, user: sanitizeOwnerUser(user) });
});

// Banking System API
router.post('/bank', authBodyUser, (req, res) => {
  const { userId, action, amount } = req.body;
  const user = getUser(userId);
  if (!user) return res.status(400).json({ error: 'User missing' });

  const numAmount = parseInt(amount, 10);
  if (isNaN(numAmount) || numAmount <= 0) return res.status(400).json({ error: 'Invalid amount' });

  if (action === 'deposit') {
    if (user.cash < numAmount) return res.status(400).json({ error: 'Not enough cash on hand' });
    const fee = Math.floor(numAmount * 0.10); // 10% Bank Fee like classic Storm8
    const netDeposit = numAmount - fee;

    user.cash -= numAmount;
    user.bank += netDeposit;
    addLog(user, `Deposited $${numAmount.toLocaleString()} ($${fee.toLocaleString()} bank fee).`);
  } else if (action === 'withdraw') {
    if (user.bank < numAmount) return res.status(400).json({ error: 'Not enough bank balance' });
    user.bank -= numAmount;
    user.cash += numAmount;
    addLog(user, `Withdrew $${numAmount.toLocaleString()} from bank.`);
  } else {
    return res.status(400).json({ error: 'Invalid bank action' });
  }

  saveUser(user);
  res.json({ success: true, user: sanitizeOwnerUser(user) });
});

// PvP Fight Arena Endpoint
// The target list is public read-only data by design: it exposes only
// usernames, levels, and mob sizes (see privacy policy) — never invite
// codes or credentials — so it does not require a token. Attacking, like
// every other state change, does.
router.get('/fight/targets/:userId', (req, res) => {
  const user = getUser(req.params.userId);
  if (!user) return res.status(400).json({ error: 'User missing' });

  // Get list of targets around player level range
  const targets = listUsers()
    .filter(u => u.id !== user.id && Math.abs(u.level - user.level) <= 5)
    .map(u => ({
      id: u.id,
      username: u.username,
      level: u.level,
      mobSize: u.mobSize
    }));

  res.json({ targets });
});

router.post('/fight/attack', authBodyUser, (req, res) => {
  const { userId, targetId } = req.body;
  const attacker = getUser(userId);
  const defender = getUser(targetId);

  if (!attacker || !defender) return res.status(400).json({ error: 'Invalid participants' });
  if (attacker.id === defender.id) return res.status(400).json({ error: 'You cannot attack yourself!' });
  if (attacker.stamina < 1) return res.status(400).json({ error: 'Not enough Stamina to attack!' });
  if (attacker.health < 25) return res.status(400).json({ error: 'Health too low to engage in fights! Visit Hospital.' });

  attacker.stamina -= 1;

  const attStats = computeBattlePower(attacker);
  const defStats = computeBattlePower(defender);

  // Add RNG variability factor (+/- 15%)
  const attScore = attStats.attack * (0.85 + Math.random() * 0.3);
  const defScore = defStats.defense * (0.85 + Math.random() * 0.3);

  const won = attScore > defScore;
  let cashStolen = 0;
  let expGained = 0;

  if (won) {
    expGained = Math.max(2, Math.floor(defender.level * 1.5));
    // Steal up to 15% of target unbanked cash
    cashStolen = Math.floor(defender.cash * 0.15);

    attacker.cash += cashStolen;
    defender.cash -= cashStolen;
    attacker.exp += expGained;

    addLog(attacker, `You attacked ${defender.username} and WON! Took $${cashStolen.toLocaleString()} and ${expGained} XP.`);
    addLog(defender, `${attacker.username} attacked you and WON! They stole $${cashStolen.toLocaleString()}.`);

    processLevelUp(attacker);
  } else {
    // Attacker Lost
    const healthLost = Math.floor(10 + Math.random() * 15);
    attacker.health = Math.max(0, attacker.health - healthLost);

    addLog(attacker, `You attacked ${defender.username} and LOST! Took ${healthLost} damage.`);
    addLog(defender, `${attacker.username} attacked you and LOST! You defended your turf successfully.`);
  }

  saveUser(attacker);
  saveUser(defender);

  res.json({
    won,
    cashStolen,
    expGained,
    user: sanitizeOwnerUser(attacker)
  });
});

// Mob Invite System API
router.post('/mob/invite', authBodyUser, (req, res) => {
  const { userId, inviteCode } = req.body;
  const user = getUser(userId);
  if (!user) return res.status(400).json({ error: 'User missing' });
  if (!inviteCode || !String(inviteCode).trim()) return res.status(400).json({ error: 'Recruit code required' });

  const targetMobster = findByCode(String(inviteCode).trim());

  if (!targetMobster) return res.status(404).json({ error: 'Recruit code not found!' });
  if (targetMobster.id === user.id) return res.status(400).json({ error: 'You cannot add yourself!' });
  if (user.mobMembers.includes(targetMobster.id)) return res.status(400).json({ error: 'Already in your mob!' });

  // Reciprocal Mob Addition
  user.mobMembers.push(targetMobster.id);
  user.mobSize += 1;

  targetMobster.mobMembers.push(user.id);
  targetMobster.mobSize += 1;

  addLog(user, `Joined forces with ${targetMobster.username}! Your Mob Size is now ${user.mobSize}.`);
  addLog(targetMobster, `${user.username} added you to their mob! Your Mob Size is now ${targetMobster.mobSize}.`);

  saveUser(user);
  saveUser(targetMobster);

  res.json({ success: true, user: sanitizeOwnerUser(user) });
});

// Hospital Heal API
router.post('/hospital/heal', authBodyUser, (req, res) => {
  const { userId } = req.body;
  const user = getUser(userId);
  if (!user) return res.status(400).json({ error: 'User missing' });

  const missingHealth = user.maxHealth - user.health;
  if (missingHealth <= 0) return res.status(400).json({ error: 'You already have maximum health!' });

  const healCost = missingHealth * 10;
  if (user.cash < healCost) return res.status(400).json({ error: `Requires $${healCost.toLocaleString()} to heal completely.` });

  user.cash -= healCost;
  user.health = user.maxHealth;
  addLog(user, `Healed to max health at local hospital for $${healCost.toLocaleString()}.`);

  saveUser(user);
  res.json({ success: true, user: sanitizeOwnerUser(user) });
});

module.exports = router;
