# Developer Details & Architecture

## Overview
**FocBuddy v1.0.0** is a plain ES-module **Manifest V3** browser extension with **zero build step, zero npm dependencies, and zero external trackers**.

- **Author / Maintainer:** Shekhar Saxena
- **Version:** `1.0.0`
- **Target Browsers:** Brave, Google Chrome, Microsoft Edge (Manifest V3)

## Project Structure

```text
├── manifest.json          # MV3 manifest (v1.0.0)
├── background.js          # Service worker: context menus, side panel, AI runner
├── content/overlay.js     # On-demand Shadow DOM floating AI writing assistant
├── newtab.html / sidepanel.html / options.html / popup.html
├── css/app.css            # Glassmorphic theme, light/dark, aurora backgrounds
├── js/
│   ├── app.js             # Hash router (#/<view>), command palette (⌘K), shortcuts
│   ├── lib/
│   │   ├── store.js       # Encrypted chrome.storage.local wrapper + backups
│   │   ├── secrets.js     # WebCrypto AES-GCM-256 & PBKDF2 helpers
│   │   ├── llm.js         # OpenAI / Anthropic / Gemini + SSE streaming
│   │   ├── github.js      # Multi-account GitHub REST client
│   │   ├── jira.js        # Atlassian Cloud Jira REST + Agile client
│   │   ├── planner-ui.js  # Tasks, Calendar, and Markdown Notes UI
│   │   ├── shortcuts-ui.js# Grouped bookmarks + Frequently visited (topSites)
│   │   └── ui.js          # Icons, modals, renderMarkdown()
│   └── views/             # Lazy-loaded views (dashboard, tasks, notes, tabs,
│                          # shortcuts, jira, client, chat, tools, settings, tips)
└── docs/                  # Documentation & slide presentation
```

## Contributing & Verification

1. Edit any ES module under `js/`, `background.js`, or `content/overlay.js`.
2. Syntax-check with Node:
   ```bash
   for f in background.js popup.js content/overlay.js js/*.js js/lib/*.js js/views/*.js; do node --check "$f" || exit 1; done
   ```
3. Reload the unpacked extension at `brave://extensions` or `chrome://extensions`.
