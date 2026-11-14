/**
 * API client. In the iOS bundle, VITE_API_URL is baked in at build time
 * (see the GitHub Actions workflow, which reads it from the API_URL secret).
 * In local dev it defaults to '' and Vite proxies /api to localhost:3000.
 *
 * Sessions: the server issues a device session token when an account is
 * created (or recovered with the account's private recovery key). We
 * keep it in local storage and send it on every request as
 * X-Session-Token — there is no password, and a username alone no
 * longer opens an account. The public recruit code never grants access.
 */
const API_URL = import.meta.env.VITE_API_URL || '';

const TOKEN_KEY = 'isyndicate_token';

export function getSessionToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Storage unavailable (private mode etc.) — the session just
    // won't persist across launches.
  }
}

export function clearSessionToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing to clear.
  }
}

async function req(path, options = {}) {
  try {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = getSessionToken();
    if (token && !headers['X-Session-Token'] && !headers.Authorization) {
      headers['X-Session-Token'] = token;
    }
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
    const data = await res.json().catch(() => ({}));
    return data;
  } catch {
    // Server unreachable / offline: surface as a normal error payload so
    // callers show a toast instead of failing silently on a thrown TypeError.
    return { error: 'Cannot reach the game server. Check your connection and try again.' };
  }
}

export const api = {
  // code is only sent for device recovery, and carries the account's
  // private RECOVERY KEY (not the public recruit code).
  login: (username, code) =>
    req('/api/login', {
      method: 'POST',
      body: JSON.stringify(code ? { username, code } : { username }),
    }),
  getUser: (id) => req(`/api/user/${id}`),
  catalogs: () => req('/api/catalogs'),
  doMission: (userId, missionId) =>
    req('/api/mission/do', { method: 'POST', body: JSON.stringify({ userId, missionId }) }),
  buy: (userId, type, id) =>
    req('/api/shop/buy', { method: 'POST', body: JSON.stringify({ userId, type, id }) }),
  bank: (userId, action, amount) =>
    req('/api/bank', { method: 'POST', body: JSON.stringify({ userId, action, amount }) }),
  targets: (userId) => req(`/api/fight/targets/${userId}`),
  attack: (userId, targetId) =>
    req('/api/fight/attack', { method: 'POST', body: JSON.stringify({ userId, targetId }) }),
  invite: (userId, inviteCode) =>
    req('/api/mob/invite', { method: 'POST', body: JSON.stringify({ userId, inviteCode }) }),
  heal: (userId) =>
    req('/api/hospital/heal', { method: 'POST', body: JSON.stringify({ userId }) }),
  // The session token (sent automatically) also authorizes deletion;
  // the recovery key remains as the in-app confirmation.
  deleteAccount: (id, code) =>
    req(`/api/user/${id}`, { method: 'DELETE', body: JSON.stringify({ code }) }),
};
