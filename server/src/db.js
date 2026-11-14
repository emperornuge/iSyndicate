/**
 * SQLite persistence layer using Node's built-in node:sqlite (no native deps).
 * Replaces the original in-memory Map so player data survives restarts/deploys.
 * Data directory is configurable via DATA_DIR (mounted volume in production).
 */
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'game.db'));
db.exec('PRAGMA journal_mode = WAL;');

const JSON_FIELDS = ['inventory', 'properties', 'mobMembers', 'logs'];

function rowToUser(row) {
  if (!row) return null;
  const user = { ...row };
  for (const f of JSON_FIELDS) {
    try {
      user[f] = JSON.parse(row[f]);
    } catch {
      user[f] = f === 'logs' || f === 'mobMembers' ? [] : {};
    }
  }
  return user;
}

function userToRow(user) {
  const row = { ...user };
  for (const f of JSON_FIELDS) {
    row[f] = JSON.stringify(user[f] ?? (f === 'logs' || f === 'mobMembers' ? [] : {}));
  }
  // Session-token hash (auth.js) — nullable; accounts that predate
  // device-token auth have none until they recover with their recovery key.
  row.tokenHash = user.tokenHash ?? null;
  // Private recovery key (auth.js) — nullable; legacy accounts get one
  // generated on their owner's next authenticated session, bots never do.
  row.recoveryCode = user.recoveryCode ?? null;
  return row;
}

let stmtGet;
let stmtByUsername;
let stmtByCode;
let stmtAll;
let stmtCount;
let stmtInsert;
let stmtUpdate;
let stmtDelete;

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      code TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      exp INTEGER NOT NULL DEFAULT 0,
      expNext INTEGER NOT NULL DEFAULT 100,
      energy INTEGER NOT NULL DEFAULT 20,
      maxEnergy INTEGER NOT NULL DEFAULT 20,
      stamina INTEGER NOT NULL DEFAULT 10,
      maxStamina INTEGER NOT NULL DEFAULT 10,
      health INTEGER NOT NULL DEFAULT 100,
      maxHealth INTEGER NOT NULL DEFAULT 100,
      cash INTEGER NOT NULL DEFAULT 500,
      bank INTEGER NOT NULL DEFAULT 0,
      mobSize INTEGER NOT NULL DEFAULT 1,
      inventory TEXT NOT NULL DEFAULT '{}',
      properties TEXT NOT NULL DEFAULT '{}',
      mobMembers TEXT NOT NULL DEFAULT '[]',
      logs TEXT NOT NULL DEFAULT '[]',
      lastTick INTEGER NOT NULL DEFAULT 0,
      lastIncomeTick INTEGER,
      createdAt INTEGER NOT NULL,
      tokenHash TEXT,
      recoveryCode TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(lower(username));
    CREATE INDEX IF NOT EXISTS idx_users_code_upper ON users(upper(code));
  `);

  // Migration for databases created before device-token auth: add the
  // tokenHash column if it isn't there yet. Existing rows keep NULL —
  // their owners get a token by recovering with their recovery key.
  // Same guarded pattern for recoveryCode (added when the public
  // recruit code and the private recovery key were split): legacy rows
  // keep NULL until the owner's next authenticated session generates
  // one (see sanitizeOwnerUser in game.js). Bots stay NULL forever.
  const userColumns = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
  if (!userColumns.includes('tokenHash')) {
    db.exec('ALTER TABLE users ADD COLUMN tokenHash TEXT');
  }
  if (!userColumns.includes('recoveryCode')) {
    db.exec('ALTER TABLE users ADD COLUMN recoveryCode TEXT');
  }

  stmtGet = db.prepare('SELECT * FROM users WHERE id = ?');
  stmtByUsername = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?) LIMIT 1');
  stmtByCode = db.prepare('SELECT * FROM users WHERE upper(code) = upper(?) LIMIT 1');
  stmtAll = db.prepare('SELECT * FROM users');
  stmtCount = db.prepare('SELECT COUNT(*) AS n FROM users');
  stmtInsert = db.prepare(`
    INSERT INTO users (id, username, code, level, exp, expNext, energy, maxEnergy,
      stamina, maxStamina, health, maxHealth, cash, bank, mobSize,
      inventory, properties, mobMembers, logs, lastTick, lastIncomeTick, createdAt, tokenHash, recoveryCode)
    VALUES (@id, @username, @code, @level, @exp, @expNext, @energy, @maxEnergy,
      @stamina, @maxStamina, @health, @maxHealth, @cash, @bank, @mobSize,
      @inventory, @properties, @mobMembers, @logs, @lastTick, @lastIncomeTick, @createdAt, @tokenHash, @recoveryCode)
  `);
  stmtUpdate = db.prepare(`
    UPDATE users SET username=@username, code=@code, level=@level, exp=@exp, expNext=@expNext,
      energy=@energy, maxEnergy=@maxEnergy, stamina=@stamina, maxStamina=@maxStamina,
      health=@health, maxHealth=@maxHealth, cash=@cash, bank=@bank, mobSize=@mobSize,
      inventory=@inventory, properties=@properties, mobMembers=@mobMembers, logs=@logs,
      lastTick=@lastTick, lastIncomeTick=@lastIncomeTick, tokenHash=@tokenHash, recoveryCode=@recoveryCode
    WHERE id=@id
  `);
  stmtDelete = db.prepare('DELETE FROM users WHERE id = ?');
}

function getUser(id) {
  return rowToUser(stmtGet.get(id));
}

function findByUsername(username) {
  return rowToUser(stmtByUsername.get(username));
}

function findByCode(code) {
  return rowToUser(stmtByCode.get(code));
}

function listUsers() {
  return stmtAll.all().map(rowToUser);
}

function countUsers() {
  return stmtCount.get().n;
}

function createUser(user) {
  const row = userToRow({ lastTick: Date.now(), createdAt: Date.now(), ...user });
  stmtInsert.run(row);
  return getUser(row.id);
}

function saveUser(user) {
  const row = userToRow(user);
  delete row.createdAt; // not part of the UPDATE statement
  stmtUpdate.run(row);
}

// Permanently remove an account: delete its row and scrub its id from
// every other player's mobMembers (keeping their mobSize consistent).
// Returns false if the user didn't exist, so callers can stay idempotent.
function deleteUser(id) {
  if (!getUser(id)) return false;
  for (const other of listUsers()) {
    if (other.id !== id && other.mobMembers.includes(id)) {
      other.mobMembers = other.mobMembers.filter(m => m !== id);
      other.mobSize = Math.max(1, other.mobSize - 1);
      saveUser(other);
    }
  }
  stmtDelete.run(id);
  return true;
}

module.exports = {
  initDb,
  getUser,
  findByUsername,
  findByCode,
  listUsers,
  countUsers,
  createUser,
  saveUser,
  deleteUser,
};
