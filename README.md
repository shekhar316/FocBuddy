<p align="center">
  <img src="focbuddy/icons/icon128.png" alt="FocBuddy" width="88" height="88" />
</p>

<h1 align="center">FocBuddy v1.0.0</h1>

<p align="center">
  <strong>Meet FocBuddy: Your Entire Dev Day In One Tab.</strong><br/>
  Privacy-first, AES-GCM encrypted developer new-tab dashboard &amp; AI workspace for Chromium-based browsers (Chrome, Edge, Brave, Arc, Opera, Vivaldi — Manifest V3).
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/focbuddy/iekfhghcfaikigacfbohimhoidmmhdlf">Chrome Web Store</a> ·
  <a href="web/index.html">Website</a> ·
  <a href="web/docs.html">Documentation Portal</a> ·
  <a href="docs/installation.md">Installation</a> ·
  <a href="docs/security.md">Security</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

![FocBuddy Home Dashboard](docs/screenshots/home.png)

## Highlights

- **Home Command Center** — Customizable dashboard ([Settings → Home features](docs/screenshots/settings.png)) with **GitHub** PRs/reviews/watched repos, **Jira** sprint progress, **Today's & Overdue tasks**, **Scratchpad** stickies, and **Shortcuts** + **Frequently visited** (with one-click `+` pinning).
- **Tasks & Calendar** — Day, **Calendar** month grid, Overdue, Upcoming, and Done views; `!` prefix for high priority; overdue banner with one-click *Move to today*.
- **Markdown Notes & `⌘K` Search** — Opens in **Markdown Preview** by default with one-click Copy on fenced code blocks; `Ctrl/⌘+K` fuzzy-searches open tabs **and** note titles/bodies.
- **AI Chat & Right-Click Assistant** — Multi-conversation history, live **SSE streaming** (OpenAI, Anthropic, Gemini, Ollama, LM Studio), `/explain`, `/review`, `/sql`, `/regex` slash templates, `Notes: on` context injection, and **FocBuddy AI** right-click overlay on any webpage.
- **API Client** — Postman-style builder with **Postman v2.0/v2.1** & **HTTPie** collection import, multiple environments (`{{VAR}}`), request history, and `cURL` export.
- **Offline Dev Tools & Tips** — JSON format/diff, JWT decoder, Base64, SHA-1/256/512, Kubernetes secret decoder, Timestamp converter, Regex tester, `kubectl`/`docker`/`git` cheat sheets, and a built-in **Tips & Hacks** view.
- **Security by Default** — All local data encrypted at rest (AES-GCM-256 via non-extractable IndexedDB key), **PBKDF2-SHA256 passphrase-encrypted backups**, and strict HTTPS enforcement for remote endpoints (while allowing `http://` for local LLMs).

## Documentation

| Guide | Description |
| :--- | :--- |
| [Installation & Web Store](docs/installation.md) | Load unpacked in Chrome / Edge / Brave or install from Chrome Web Store |
| [Configuring LLMs](docs/llm-setup.md) | Connect OpenAI, Anthropic Claude, Google Gemini, OpenRouter, or custom endpoints |
| [Installing LM Studio & Ollama](docs/local-llm.md) | Run 100% local private LLMs over HTTP with FocBuddy |
| [GitHub & Jira Setup](docs/github-jira.md) | Multi-account GitHub tokens and Atlassian Cloud Jira boards |
| [Tasks, Calendar & Notes](docs/tasks-and-notes.md) | Workflows with screenshots for Tasks, Calendar, and Markdown Notes |
| [Security Architecture](docs/security.md) | Encryption at rest, in transit, and portable encrypted backups |
| [Developer Guide](docs/developer.md) | Architecture, file layout, and developer details |

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/⌘ + K` or `/` | Command palette: open tabs, notes, views, Ask AI |
| `Alt + 1…9` | Switch view |
| `Ctrl/⌘ + Shift + K` | Browser-wide tab search popup |
| `Ctrl/⌘ + Shift + Y` | Open FocBuddy side panel |
| `Ctrl/⌘ + Enter` | Send API request or AI chat message |
| `Double-click` task | Edit task details |
| `Right-click` selection | **FocBuddy AI** → Summarize / Rephrase / Write with AI |
| `?` | Show shortcuts help |

Rebind browser-wide shortcuts at `chrome://extensions/shortcuts` or `brave://extensions/shortcuts`.
