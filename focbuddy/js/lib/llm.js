import { getSettings, assertHttpsUrl } from './store.js';
import { loadSecret } from './secrets.js';

export const PRESETS = [
  { label: 'OpenAI', type: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'Anthropic Claude', type: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-5' },
  { label: 'Google Gemini', type: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.0-flash' },
  { label: 'LM Studio (local)', type: 'openai', baseUrl: 'http://localhost:1234/v1', model: '' },
  { label: 'Ollama / Llama (local)', type: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'llama3.1' },
  { label: 'OpenRouter', type: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '' },
  { label: 'Custom (OpenAI-compatible)', type: 'openai', baseUrl: '', model: '' },
];

/** Returns the provider (default: the active one) including its decrypted apiKey, or null. */
export async function getProvider(id) {
  const s = await getSettings();
  const p = s.providers.find((x) => x.id === (id || s.activeProvider)) || s.providers[0];
  return p ? { ...p, apiKey: await loadSecret(`llm:${p.id}`) } : null;
}

const trim = (u) => u.replace(/\/+$/, '');

async function http(url, opts) {
  assertHttpsUrl(url);
  const r = await fetch(url, opts);
  const t = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${t.slice(0, 500)}`);
  try {
    return JSON.parse(t);
  } catch {
    throw new Error(`Invalid JSON response: ${t.slice(0, 200)}`);
  }
}

function headersFor(p) {
  const h = { 'content-type': 'application/json' };
  if (p.type === 'anthropic') {
    if (p.apiKey) h['x-api-key'] = p.apiKey;
    h['anthropic-version'] = '2023-06-01';
    h['anthropic-dangerous-direct-browser-access'] = 'true';
  } else if (p.type === 'gemini') {
    if (p.apiKey) h['x-goog-api-key'] = p.apiKey;
  } else if (p.apiKey) {
    h.authorization = `Bearer ${p.apiKey}`;
  }
  return h;
}

async function readSSE(url, opts, extract, onToken) {
  assertHttpsUrl(url);
  const r = await fetch(url, opts);
  if (!r.ok) {
    const t = await r.text();
    throw new Error(`HTTP ${r.status}: ${t.slice(0, 500)}`);
  }
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json') || !r.body) {
    const j = await r.json();
    const full = extract(j, true);
    if (full) onToken(full);
    return full;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let acc = '';
  const processLine = (raw) => {
    const line = raw.trim();
    if (!line || line.startsWith(':')) return;
    const data = line.startsWith('data:') ? line.slice(5).trim() : (line.startsWith('{') ? line : '');
    if (!data || data === '[DONE]') return;
    try {
      const piece = extract(JSON.parse(data), false);
      if (piece) { acc += piece; onToken(acc); }
    } catch { /* ignore partial/non-JSON SSE frames */ }
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const raw of lines) processLine(raw);
  }
  if (buf.trim()) processLine(buf);
  return acc;
}

/** messages: [{role:'user'|'assistant', content}] -> assistant text. Pass onToken(acc) for SSE streaming. */
export async function complete(p, messages, { system, signal, onToken } = {}) {
  const base = trim(p.baseUrl);
  const headers = headersFor(p);
  if (p.type === 'anthropic') {
    const body = { model: p.model, max_tokens: 4096, system: system || undefined, messages, ...(onToken ? { stream: true } : {}) };
    if (onToken) {
      return readSSE(`${base}/v1/messages`, { method: 'POST', signal, headers, body: JSON.stringify(body) }, (j, full) =>
        full ? (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('')
          : (j.type === 'content_block_delta' ? j.delta?.text || '' : ''), onToken);
    }
    const j = await http(`${base}/v1/messages`, { method: 'POST', signal, headers, body: JSON.stringify(body) });
    return (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  }
  if (p.type === 'gemini') {
    const body = {
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    };
    if (onToken) {
      return readSSE(`${base}/models/${encodeURIComponent(p.model)}:streamGenerateContent?alt=sse`,
        { method: 'POST', signal, headers, body: JSON.stringify(body) },
        (j) => (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join(''), onToken);
    }
    const j = await http(`${base}/models/${encodeURIComponent(p.model)}:generateContent`, { method: 'POST', signal, headers, body: JSON.stringify(body) });
    const text = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('');
    if (!text) throw new Error(`Empty response: ${JSON.stringify(j).slice(0, 300)}`);
    return text;
  }
  const body = { model: p.model, messages: system ? [{ role: 'system', content: system }, ...messages] : messages, ...(onToken ? { stream: true } : {}) };
  if (onToken) {
    return readSSE(`${base}/chat/completions`, { method: 'POST', signal, headers, body: JSON.stringify(body) }, (j, full) =>
      full ? (j.choices?.[0]?.message?.content ?? '') : (j.choices?.[0]?.delta?.content ?? ''), onToken);
  }
  const j = await http(`${base}/chat/completions`, { method: 'POST', signal, headers, body: JSON.stringify(body) });
  const text = j.choices?.[0]?.message?.content;
  if (text == null) throw new Error(`Unexpected response: ${JSON.stringify(j).slice(0, 300)}`);
  return text;
}

export async function listModels(p) {
  const base = trim(p.baseUrl);
  const headers = headersFor(p);
  if (p.type === 'anthropic') return (await http(`${base}/v1/models`, { headers })).data.map((m) => m.id);
  if (p.type === 'gemini') {
    const j = await http(`${base}/models`, { headers });
    return (j.models || [])
      .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''));
  }
  return (await http(`${base}/models`, { headers })).data.map((m) => m.id);
}
