# Configuring LLM Providers

FocBuddy supports **OpenAI-compatible**, **Anthropic (Claude)**, and **Google Gemini** APIs — both cloud and local.

![Settings - LLM Providers](screenshots/settings.png)

## Step-by-Step Setup

1. Open **Settings** (`Alt+0` or click **Settings** in the left sidebar).
2. Scroll to **LLM providers** and click **Add provider**.
3. Pick a **Preset** (OpenAI, Anthropic Claude, Google Gemini, OpenRouter, LM Studio, Ollama, or Custom).
4. Enter your **API key** (keys are AES-GCM-256 encrypted and never exported unless you create a passphrase-encrypted backup).
5. Click **Fetch models** to load available models into the dropdown, then select your model.
6. Click **Test connection** to verify, then click **Save**.

## Switching the Default Model / Provider

- Use the **Default: …** dropdown in the **LLM providers** card header (or select a provider and click **Make default**).
- You can also switch providers on the fly inside **AI Chat** or inside the **FocBuddy AI** right-click overlay.

![AI Chat with Streaming and History](screenshots/chat.png)
