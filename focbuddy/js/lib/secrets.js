// Encrypted secret storage.
// An AES-GCM-256 key is generated once as a NON-EXTRACTABLE CryptoKey and kept in IndexedDB.
// Secrets are stored only as ciphertext in chrome.storage.local, so they persist across restarts
// but cannot be read from the storage dump, and are never synced or exported.

const DB = 'devdeck-keys';
const STORE = 'keys';
let keyPromise;

const req = (r) =>
  new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

async function masterKey() {
  keyPromise ??= (async () => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    const db = await req(open);
    let key = await req(db.transaction(STORE).objectStore(STORE).get('master'));
    if (!key) {
      key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      await req(db.transaction(STORE, 'readwrite').objectStore(STORE).put(key, 'master'));
    }
    return key;
  })();
  return keyPromise;
}

const k = (name) => `secret:${name}`;

export async function saveSecret(name, value) {
  const key = await masterKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
  await chrome.storage.local.set({ [k(name)]: { iv: Array.from(iv), ct: Array.from(new Uint8Array(ct)) } });
}

export async function loadSecret(name) {
  const rec = (await chrome.storage.local.get(k(name)))[k(name)];
  if (!rec) return '';
  try {
    const key = await masterKey();
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(rec.iv) }, key, new Uint8Array(rec.ct));
    return new TextDecoder().decode(pt);
  } catch {
    return '';
  }
}

export async function hasSecret(name) {
  return !!(await chrome.storage.local.get(k(name)))[k(name)];
}

export const deleteSecret = (name) => chrome.storage.local.remove(k(name));

export async function encryptValue(value) {
  const key = await masterKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return { __enc: 1, iv: Array.from(iv), ct: Array.from(new Uint8Array(ct)) };
}

export async function decryptValue(raw) {
  if (!raw || typeof raw !== 'object' || raw.__enc !== 1 || !Array.isArray(raw.iv) || !Array.isArray(raw.ct)) {
    return raw;
  }
  const key = await masterKey();
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(raw.iv) }, key, new Uint8Array(raw.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

async function deriveBackupKey(passphrase, salt, iter = 250000) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptWithPassphrase(data, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iter = 250000;
  const key = await deriveBackupKey(passphrase, salt, iter);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(data)));
  return { __devdeckBackup: 1, kdf: 'PBKDF2-SHA256', iter, salt: Array.from(salt), iv: Array.from(iv), ct: Array.from(new Uint8Array(ct)) };
}

export async function decryptWithPassphrase(pkg, passphrase) {
  try {
    const key = await deriveBackupKey(passphrase, new Uint8Array(pkg.salt), pkg.iter || 250000);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(pkg.iv) }, key, new Uint8Array(pkg.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch {
    throw new Error('Wrong passphrase or corrupted backup');
  }
}
