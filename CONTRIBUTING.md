# Contributing to FocBuddy

Thank you for your interest in contributing to **FocBuddy**! Whether you are fixing a bug, improving documentation, or proposing a new workflow, your help is welcome.

## Quick Links

- **Repository:** [github.com/shekharsaxena316/FocBuddy](https://github.com/shekharsaxena316/FocBuddy)
- **Open an Issue:** [Report a bug or request a feature](https://github.com/shekharsaxena316/FocBuddy/issues/new)
- **Raise a Pull Request:** [View or submit PRs](https://github.com/shekharsaxena316/FocBuddy/pulls)

## 1. Fork & Clone

1. Click **Fork** on [github.com/shekharsaxena316/FocBuddy](https://github.com/shekharsaxena316/FocBuddy/fork) to create your own copy.
2. Clone your fork locally:

```bash
git clone https://github.com/<your-username>/FocBuddy.git
cd FocBuddy
```

3. Create a descriptive branch for your change:

```bash
git checkout -b feat/your-feature-name
```

## 2. Run & Test Locally

FocBuddy is a **Manifest V3** extension built with plain ES modules—no build step, no `npm install`, and no bundler required.

1. Open `chrome://extensions`, `edge://extensions`, or `brave://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `focbuddy/` folder.
4. After editing any file, click **Reload** on the extension card (especially after editing `focbuddy/background.js` or `focbuddy/content/overlay.js`).
5. Syntax-check modified JS files with Node:

```bash
node --check focbuddy/js/app.js
```

## 3. Code & Architecture Guidelines

- **DOM Construction:** Build elements using `h(tag, props, ...kids)` from `js/lib/dom.js`. Avoid `innerHTML` except for trusted SVG paths in `js/lib/ui.js`.
- **Persistence & Secrets:** Use `js/lib/store.js` for all `chrome.storage.local` data (encrypted at rest via AES-GCM-256). Store API keys and tokens only via `js/lib/secrets.js`.
- **Service Worker Purity:** `background.js` imports `js/lib/llm.js`, `js/lib/store.js`, and `js/lib/ai-modes.js`—keep those modules free of DOM access.
- **Style:** 2-space indentation, single quotes, semicolons, trailing commas in multiline literals, and explicit `.js` extensions on relative imports.
- **Documentation:** Update `README.md` or `docs/*.md` if you add or change shortcuts, settings, or features.

## 4. Raising a Pull Request

1. Keep your PR focused on a single bug fix or feature.
2. Verify all modified views in Chrome, Edge, or Brave and confirm zero console errors.
3. Commit with a clear message and push your branch:

```bash
git add .
git commit -m "feat: short description of your change"
git push origin feat/your-feature-name
```

4. Open a Pull Request against `main` on GitHub and describe what changed and how you tested it.
