import { encryptValue, decryptValue, loadSecret, saveSecret, encryptWithPassphrase, decryptWithPassphrase } from './secrets.js';

// Encrypted wrapper over chrome.storage.local (persistent, survives restarts; unlimitedStorage granted).
// 'appearance' stays unencrypted so appearance.js can read it directly for first-paint.
const PLAINTEXT_KEYS = new Set(['appearance']);

export const get = async (key, def = null) => {
  const r = await chrome.storage.local.get(key);
  if (r[key] === undefined) return def;
  if (PLAINTEXT_KEYS.has(key)) return r[key] ?? def;
  const raw = r[key];
  try {
    const val = await decryptValue(raw);
    if (!raw || raw.__enc !== 1) set(key, val).catch(() => {}); // migrate legacy plaintext on read
    return val ?? def;
  } catch {
    return def;
  }
};
export const set = async (key, value) => chrome.storage.local.set({
  [key]: PLAINTEXT_KEYS.has(key) ? value : await encryptValue(value),
});
export const remove = (key) => chrome.storage.local.remove(key);

const isLocalHost = (h) =>
  h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '0.0.0.0' ||
  h === 'host.docker.internal' || h.endsWith('.local') ||
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);

export function assertHttpsUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error(`Invalid URL: ${raw}`); }
  if (u.protocol !== 'https:' && !(isLocalHost(u.hostname) && u.protocol === 'http:')) {
    throw new Error(`Insecure URL blocked (HTTPS required for ${u.hostname})`);
  }
  return u.href;
}
export const uid = () => crypto.randomUUID();

const pad = (n) => String(n).padStart(2, '0');
export function dateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function addDays(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  return dateStr(new Date(y, m - 1, d + n));
}

export const DEFAULT_SETTINGS = {
  providers: [], // {id, name, type: 'openai'|'anthropic'|'gemini', baseUrl, model}  (API keys live in secrets)
  activeProvider: null,
  systemPrompt:
    'You are a concise, senior-level assistant for a software developer working with React, Java, Quarkus, AI, Docker and Kubernetes. Prefer practical answers with short code examples.',
  // accounts: [{id, name, apiBase, repos: ['owner/repo']}]  (tokens live in secrets, see github.js)
  github: { accounts: [] },
  // Atlassian Cloud: {site, email, boards: [{id, name, type}]}  (API token lives in secrets, see jira.js)
  jira: { site: '', email: '', boards: [] },
  features: {
    github: true,
    jira: true,
    tasks: true,
    scratchpad: true,
    shortcuts: true,
    frequent: true,
  },
};

export async function getSettings() {
  const s = await get('settings', {});
  const gh = s.github || {};
  let accounts = gh.accounts;
  if (!accounts) {
    // migrate the single-account format
    accounts = gh.repos || gh.apiBase
      ? [{ id: 'default', name: 'GitHub', apiBase: gh.apiBase || 'https://api.github.com', repos: gh.repos || [] }]
      : [];
  }
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    github: { accounts },
    features: { ...DEFAULT_SETTINGS.features, ...(s.features || {}) },
  };
}
export const saveSettings = (s) => set('settings', s);

/** Subscribe to changes of one key. Returns an unsubscribe function. */
export function onChange(key, cb) {
  const fn = (changes, area) => {
    if (area !== 'local' || !changes[key]) return;
    const raw = changes[key].newValue;
    if (raw === undefined) { cb(undefined); return; }
    if (PLAINTEXT_KEYS.has(key)) { cb(raw); return; }
    decryptValue(raw).then(cb).catch(() => {});
  };
  chrome.storage.onChanged.addListener(fn);
  return () => chrome.storage.onChanged.removeListener(fn);
}

// Backups are passphrase-encrypted (PBKDF2 + AES-GCM) and can optionally include secrets.
export async function exportAll({ passphrase, includeSecrets = false } = {}) {
  const all = await chrome.storage.local.get(null);
  const data = {};
  const secrets = {};
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith('cache:')) continue;
    if (k.startsWith('secret:')) {
      if (includeSecrets) secrets[k.slice(7)] = await loadSecret(k.slice(7));
      continue;
    }
    data[k] = await decryptValue(v);
  }
  const payload = includeSecrets ? { ...data, __secrets: secrets } : data;
  return passphrase ? encryptWithPassphrase(payload, passphrase) : payload;
}

export async function importAll(obj, passphrase = '') {
  const payload = obj?.__devdeckBackup === 1 ? await decryptWithPassphrase(obj, passphrase) : obj;
  if (!payload || typeof payload !== 'object') throw new Error('Invalid backup file');
  const { __secrets, ...rest } = payload;
  if (__secrets && typeof __secrets === 'object') {
    for (const [name, val] of Object.entries(__secrets)) {
      if (typeof val === 'string' && val) await saveSecret(name, val);
    }
  }
  for (const [k, v] of Object.entries(rest)) {
    if (!k.startsWith('secret:') && !k.startsWith('cache:')) await set(k, v);
  }
}

export async function ensureHostPermission(url) {
  if (!chrome?.permissions?.contains || !chrome?.permissions?.request) return true;
  let pattern;
  try {
    const u = new URL(url);
    pattern = `${u.protocol}//${u.hostname}/*`;
  } catch {
    return true;
  }
  if (await chrome.permissions.contains({ origins: [pattern] })) return true;
  const granted = await chrome.permissions.request({ origins: [pattern] });
  if (!granted) throw new Error(`Permission denied for ${pattern}`);
  return true;
}
