# Security Architecture

FocBuddy is built with a **local-first, zero-telemetry** security model.

## 1. Encryption at Rest (`AES-GCM-256`)
- On first use, [`js/lib/secrets.js`](../js/lib/secrets.js) generates a **256-bit AES-GCM** `CryptoKey` with `extractable: false` and stores it in IndexedDB (`devdeck-keys`).
- All API keys/tokens (`secret:*`) and all user data in `chrome.storage.local` ([`js/lib/store.js`](../js/lib/store.js)) — including **Notes, Tasks, AI Chat history, API Client collections/variables, Shortcuts, and Settings** — are encrypted with a fresh random 12-byte IV per write.
- Data is never synced to browser cloud (`chrome.storage.sync` is not used) and never sent to any FocBuddy server.

## 2. Encryption in Transit (`HTTPS`)
- [`assertHttpsUrl()`](../js/lib/store.js) enforces `https://` for all remote **LLM**, **GitHub**, and **Jira** requests.
- Plain `http://` is permitted only for local development targets (`localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`, `host.docker.internal`, `*.local`, and private LAN IPs) so local LLMs like Ollama and LM Studio work seamlessly.

## 3. Portable Passphrase-Encrypted Backups
- **Settings → Export backup** derives an encryption key from your chosen passphrase using **PBKDF2-SHA256 (250,000 iterations)** + **AES-GCM-256**.
- You can optionally include your encrypted API keys and tokens in the backup so you can restore your full workspace on a new PC.
