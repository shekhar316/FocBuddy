# Installation Guide

**FocBuddy v1.0.0** runs on any **Chromium-based browser** (Google Chrome, Brave, Microsoft Edge, Arc, Opera, Vivaldi — Manifest V3). No build step or Node.js runtime is required.

## Option 1: Chrome Web Store (Recommended)

1. Open the [FocBuddy Chrome Web Store page](https://chromewebstore.google.com/detail/focbuddy/iekfhghcfaikigacfbohimhoidmmhdlf).
2. Click **Add to Chrome** (or **Add to Brave** / **Get** in your Chromium browser) and confirm.
3. Open a **New Tab** (`Ctrl/⌘ + T`) to launch FocBuddy!

## Option 2: Load Unpacked (Developer / Local)

1. Download or clone this repository:
   ```bash
   git clone https://github.com/shekhar316/FocBuddy.git
   ```
2. Open your browser's extensions page (`chrome://extensions`, `brave://extensions`, or `edge://extensions`).
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the **`focbuddy/`** folder (containing `manifest.json`).
5. Open a **New Tab** (`Ctrl/⌘ + T`) to launch FocBuddy!

![FocBuddy Home](screenshots/home.png)

## Updating After Code Changes

- After pulling updates or editing files, return to `chrome://extensions` / `brave://extensions` and click **Reload** on the FocBuddy card, then refresh any open FocBuddy tabs.
