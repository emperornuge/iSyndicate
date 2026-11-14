const express = require('express');
const cors = require('cors');
const { initDb } = require('./db');
const { seedBots, startTick } = require('./game');
const routes = require('./routes');
const { generalLimiter } = require('./ratelimit');

const app = express();

// Behind the production Caddy reverse proxy, the real client IP arrives
// in X-Forwarded-For. Only trust it when TRUST_PROXY=1 (set in
// production); in local dev the socket address is used, so a client
// can't spoof its IP to dodge the rate limiters.
if (process.env.TRUST_PROXY === '1') {
  app.set('trust proxy', 1);
}

// CORS: when ALLOWED_ORIGINS is set (comma-separated, e.g.
// "https://203-0-113-10.sslip.io"), only those origins may call the API
// from a browser — production sets it to the game's own origin, since
// the web client and API are same-origin there anyway and the native
// apps don't send an Origin header (requests with no Origin are
// allowed). When ALLOWED_ORIGINS is unset (local dev), CORS stays
// permissive so the Vite dev server on another port just works.
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

if (allowedOrigins.length > 0) {
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
  }));
} else {
  app.use(cors());
}

// Password-free accounts, but not open ones: catalogs and fight target
// lists are public read-only data, while anything that reads or changes
// an account requires that account's device session token (routes.js /
// auth.js). No PII is collected.
app.use(express.json({ limit: '100kb' }));

app.get('/healthz', (req, res) => res.json({ ok: true, time: Date.now() }));

// General rate ceiling for the whole API (ratelimit.js): 300 req/min/IP.
app.use('/api', generalLimiter, routes);

app.get('/', (req, res) => {
  res.send('iSyndicate API — game server running. The web client and the iOS/Android apps talk to /api.');
});

const PORT = process.env.PORT || 3000;

initDb();
seedBots();
startTick();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`iSyndicate API listening on :${PORT}`);
});
