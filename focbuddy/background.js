import { getProvider, complete } from './js/lib/llm.js';
import { getSettings } from './js/lib/store.js';
import { AI_MODES, buildPrompt } from './js/lib/ai-modes.js';

// ---------- keyboard command: side panel ----------
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'open-side-panel') return;
  // Must be called synchronously inside the user-gesture (the command).
  const windowId = tab?.windowId;
  if (windowId == null) return;
  chrome.sidePanel.open({ windowId }).catch((e) => console.warn('FocBuddy: cannot open side panel', e));
});

// ---------- right-click menu: DevDeck AI ----------
const MENU_ORDER = ['rephrase', 'write', 'grammar', 'concise', 'professional', 'friendly', 'summarize', 'explain'];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'dd-root', title: 'FocBuddy AI', contexts: ['selection', 'editable'] });
    for (const key of MENU_ORDER) {
      chrome.contextMenus.create({
        id: `dd:${key}`, parentId: 'dd-root', title: AI_MODES[key].label,
        contexts: key === 'write' ? ['selection', 'editable'] : ['selection'],
      });
      if (key === 'write') chrome.contextMenus.create({ id: 'dd-sep', parentId: 'dd-root', type: 'separator', contexts: ['selection'] });
    }
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  if (!id.startsWith('dd:') || !tab?.id) return;
  const frameId = info.frameId || 0;
  try {
    const s = await getSettings();
    const providers = s.providers.map((p) => ({ id: p.id, label: `${p.name} · ${p.model || 'no model'}` }));
    const defaultProvider = s.activeProvider || s.providers[0]?.id || null;
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId] }, files: ['content/overlay.js'] });
    await chrome.tabs.sendMessage(tab.id, {
      type: 'dd-open', mode: id.slice(3), selection: info.selectionText || '', providers, defaultProvider,
      modes: Object.fromEntries(Object.entries(AI_MODES).map(([k, v]) => [k, v.label.replace('…', '')])),
    }, { frameId });
  } catch (e) {
    console.warn('FocBuddy: cannot open overlay on this page', e);
  }
});

async function runAI({ mode, text, instruction, providerId }) {
  try {
    const m = AI_MODES[mode];
    if (!m) throw new Error(`Unknown mode ${mode}`);
    const provider = await getProvider(providerId);
    if (!provider) return { ok: false, error: 'No LLM provider configured yet.', needsSetup: true };
    const out = await complete(provider, [{ role: 'user', content: buildPrompt(mode, text, instruction) }], { system: m.system });
    return { ok: true, text: out.trim() };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'dd-ai') { runAI(msg).then(sendResponse); return true; }
  if (msg?.type === 'dd-open-settings') { chrome.runtime.openOptionsPage(); }
  return false;
});
