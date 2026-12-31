# Installing LM Studio & Ollama (Local LLMs)

FocBuddy allows `http://` connections for `localhost`, `127.0.0.1`, `host.docker.internal`, `*.local`, and private LAN IPs so you can run 100% private local models.

---

## Option A: Ollama

1. **Install Ollama** from [ollama.com](https://ollama.com).
2. **Pull a model** in your terminal:
   ```bash
   ollama pull llama3.1
   ```
3. **Allow browser extension origins** (important for Chrome/Brave/Edge `fetch` requests):
   ```bash
   OLLAMA_ORIGINS="*" ollama serve
   ```
   *(On macOS app: `launchctl setenv OLLAMA_ORIGINS "*"` then restart Ollama.)*
4. In **FocBuddy → Settings → LLM providers**:
   - **Preset:** `Ollama / Llama (local)`
   - **Base URL:** `http://localhost:11434/v1`
   - **Model:** `llama3.1` (or click **Fetch models**)
   - **API key:** leave blank → **Test connection** → **Save**.

---

## Option B: LM Studio

1. **Install LM Studio** from [lmstudio.ai](https://lmstudio.ai).
2. Download any GGUF model inside LM Studio.
3. Open the **Developer (Local Server)** tab, load the model, enable **CORS**, and click **Start Server** (default port `1234`).
4. In **FocBuddy → Settings → LLM providers**:
   - **Preset:** `LM Studio (local)`
   - **Base URL:** `http://localhost:1234/v1`
   - Click **Fetch models**, pick your loaded model, **Test connection**, and **Save**.
