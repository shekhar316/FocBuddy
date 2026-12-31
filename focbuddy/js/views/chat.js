import { h, clear, copy, toast, ago } from '../lib/dom.js';
import { get, set, uid, getSettings, saveSettings } from '../lib/store.js';
import { complete, getProvider } from '../lib/llm.js';
import { icon, iconBtn, pageHeader } from '../lib/ui.js';

const SLASH_PROMPTS = {
  '/explain': 'Explain the following clearly and concisely, including any pitfalls:\n\n',
  '/review': 'Review this code for bugs, edge cases, security issues, and improvements:\n\n',
  '/sql': 'Write or optimize a SQL query for:\n\n',
  '/regex': 'Write a regular expression and explain how it works for:\n\n',
};

function expandSlash(text) {
  const m = text.match(/^(\/[a-z]+)(?:\s+([\s\S]*))?$/i);
  if (!m) return text;
  const tpl = SLASH_PROMPTS[m[1].toLowerCase()];
  return tpl ? tpl + (m[2] || '').trim() : text;
}

function formatContent(text) {
  const frag = document.createDocumentFragment();
  text.split('```').forEach((part, i) => {
    if (i % 2 === 0) {
      if (part.trim()) frag.append(h('div', { class: 'txt' }, part.trim()));
      return;
    }
    const nl = part.indexOf('\n');
    const lang = nl >= 0 ? part.slice(0, nl).trim() : '';
    const code = (nl >= 0 ? part.slice(nl + 1) : part).replace(/\n$/, '');
    frag.append(h('div', { class: 'code' },
      h('div', { class: 'code-head' }, h('span', {}, lang || 'code'), iconBtn('copy', 'Copy code', () => copy(code))),
      h('pre', {}, code)));
  });
  return frag;
}

const NOTES_BUDGET = 12000; // total characters of notes sent per message
const NOTE_CAP = 4000; // per-note cap
const STOP = new Set(['the', 'and', 'for', 'are', 'but', 'not', 'you', 'with', 'what', 'how', 'did', 'does', 'was', 'were', 'this', 'that', 'have', 'has', 'from', 'about', 'can', 'could', 'would', 'should', 'there', 'their', 'when', 'where', 'which', 'who', 'why', 'into', 'any', 'all', 'my', 'me', 'our', 'notes', 'note']);

/** Pick the notes most relevant to `query` that fit the budget. Returns { used: [note], prompt: string }. */
function pickNotes(notes, query) {
  const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}_.-]{3,}/gu) || [])].filter((w) => !STOP.has(w));
  const ranked = notes
    .filter((n) => (n.title || n.body || '').trim())
    .map((n) => {
      const title = (n.title || '').toLowerCase();
      const text = `${title} ${(n.body || '').toLowerCase()}`;
      const score = words.reduce((a, w) => a + (text.includes(w) ? 1 : 0) + (title.includes(w) ? 2 : 0), 0);
      return { n, score };
    })
    .sort((a, b) => b.score - a.score || (b.n.updated || 0) - (a.n.updated || 0));
  // Only matching notes when there are any; otherwise fall back to the most recent notes so general questions ("summarize my notes") still get context.
  const matched = ranked.filter((r) => r.score > 0);
  const used = [];
  let size = 0;
  for (const { n } of matched.length ? matched : ranked) {
    const body = (n.body || '').slice(0, NOTE_CAP);
    const cost = body.length + (n.title || '').length + 40;
    if (used.length && size + cost > NOTES_BUDGET) continue;
    used.push({ ...n, body });
    size += cost;
  }
  const prompt = used.map((n) => `### ${n.title || 'Untitled'} (edited ${new Date(n.updated || Date.now()).toLocaleDateString()})\n${n.body}`).join('\n\n');
  return { used, prompt };
}

export async function render(root, ctx) {
  const settings = await getSettings();
  if (!settings.providers.length) {
    root.append(pageHeader('AI Chat', 'Chat with your configured model.'),
      h('div', { class: 'card' }, h('div', { class: 'empty' }, 'No LLM configured yet. ',
        h('a', { href: '#/settings', onclick: (e) => { e.preventDefault(); ctx.navigate('settings'); } }, 'Add a provider in Settings'), '.')));
    return;
  }
  const titleOf = (msgs) => {
    const first = msgs.find((m) => m.role === 'user')?.content.trim().split('\n')[0] || '';
    return first ? (first.length > 48 ? `${first.slice(0, 48)}…` : first) : 'New chat';
  };
  let history = await get('chatHistory', null);
  if (!history) {
    const legacy = await get('chat', []);
    history = legacy.length ? [{ id: uid(), title: titleOf(legacy), updated: Date.now(), messages: legacy }] : [];
    await set('chatHistory', history);
    if (legacy.length) await set('chat', []);
  }
  const pre = sessionStorage.getItem('chatPrefill');
  let activeId = await get('chatActive', null);
  let current = (!pre && history.find((c) => c.id === activeId)) || (!pre && history[0]) || { id: uid(), title: 'New chat', updated: Date.now(), messages: [] };
  activeId = current.id;

  let useNotes = await get('chatUseNotes', false);
  let ctl = null;
  const sideList = h('div', { class: 'chat-list' });
  const log = h('div', { class: 'chat-log' });
  const input = h('textarea', { class: 'chat-input', rows: 2, placeholder: 'Message the assistant…  (Ctrl/⌘+Enter to send)' });
  const sendBtn = h('button', { class: 'btn primary', onclick: send }, icon('api', 14), 'Send');
  const stopBtn = h('button', { class: 'btn', hidden: true, onclick: () => ctl?.abort() }, 'Stop');
  const providerSel = h('select', { onchange: async (e) => { settings.activeProvider = e.target.value; await saveSettings(settings); } },
    settings.providers.map((p) => h('option', { value: p.id, selected: p.id === (settings.activeProvider || settings.providers[0].id) }, `${p.name} · ${p.model || 'no model'}`)));

  const notesBtn = h('button', {
    class: 'btn', title: 'When on, your most relevant notes are sent to the selected provider with each message',
    onclick: async () => { useNotes = !useNotes; await set('chatUseNotes', useNotes); paintNotes(); },
  });
  const notesHint = h('div', { class: 'muted small notes-hint' });
  function paintNotes() {
    notesBtn.classList.toggle('on', useNotes);
    notesBtn.replaceChildren(icon('notes', 14), useNotes ? 'Notes: on' : 'Notes: off');
    notesHint.hidden = !useNotes;
    notesHint.textContent = 'Relevant notes are sent to the selected provider with each message.';
  }

  const message = (role, content, notes) => h('div', { class: `msg ${role}` },
    h('div', { class: 'avatar' }, role === 'user' ? 'You'.slice(0, 1) : icon('sparkles', 14)),
    h('div', { class: 'msg-body' }, formatContent(content),
      notes?.length ? h('div', { class: 't-meta' }, h('span', { class: 'chip accent', title: notes.join('\n') }, icon('notes', 11), ` Used ${notes.length} note${notes.length > 1 ? 's' : ''}: ${notes.slice(0, 3).join(', ')}${notes.length > 3 ? '…' : ''}`)) : null,
      h('div', { class: 'msg-tools' }, iconBtn('copy', 'Copy message', () => copy(content)))));

  async function saveCurrent() {
    if (!current.messages.length) return;
    current.updated = Date.now();
    current.title = titleOf(current.messages);
    history = [current, ...history.filter((c) => c.id !== current.id)];
    await set('chatHistory', history);
    await set('chatActive', current.id);
  }

  function newChat() {
    if (ctl) ctl.abort();
    current = { id: uid(), title: 'New chat', updated: Date.now(), messages: [] };
    activeId = current.id;
    set('chatActive', activeId);
    draw();
    drawList();
    input.focus();
  }

  function drawList() {
    clear(sideList);
    if (!history.length) {
      sideList.append(h('div', { class: 'empty small' }, 'No past conversations yet.'));
      return;
    }
    for (const c of history) {
      const del = iconBtn('trash', 'Delete chat', async (e) => {
        e.stopPropagation();
        history = history.filter((x) => x.id !== c.id);
        await set('chatHistory', history);
        if (c.id === current.id) {
          current = history[0] || { id: uid(), title: 'New chat', updated: Date.now(), messages: [] };
          activeId = current.id;
          await set('chatActive', activeId);
          draw();
        }
        drawList();
      }, 'danger-hover');
      sideList.append(h('div', {
        class: 'chat-hist-item' + (c.id === current.id ? ' active' : ''),
        onclick: async () => {
          if (ctl) ctl.abort();
          current = c;
          activeId = c.id;
          await set('chatActive', activeId);
          draw();
          drawList();
        },
      },
      h('div', { class: 'chat-hist-meta' },
        h('b', {}, c.title || 'New chat'),
        h('span', {}, `${c.messages.length} msg${c.messages.length === 1 ? '' : 's'} · ${ago(c.updated)}`)),
      del));
    }
  }

  function draw() {
    clear(log);
    if (!current.messages.length) log.append(h('div', { class: 'empty' }, 'Ask anything. Conversations are stored locally in your browser.'));
    current.messages.forEach((m) => log.append(message(m.role, m.content, m.notes)));
    log.scrollTop = log.scrollHeight;
  }

  async function send() {
    const text = input.value.trim();
    if (!text || ctl) return;
    const p = await getProvider(providerSel.value);
    if (!p) return toast('Select a provider', 'err');
    current.messages.push({ role: 'user', content: text });
    input.value = '';
    draw();
    const pendingBody = h('div', { class: 'msg-body muted' }, 'Thinking…');
    const pending = h('div', { class: 'msg assistant' }, h('div', { class: 'avatar' }, icon('sparkles', 14)), pendingBody);
    log.append(pending);
    log.scrollTop = log.scrollHeight;
    ctl = new AbortController();
    sendBtn.disabled = true;
    stopBtn.hidden = false;
    let streamed = '';
    try {
      let system = settings.systemPrompt;
      let used = [];
      if (useNotes) {
        const picked = pickNotes(await get('notes', []), text);
        used = picked.used.map((n) => n.title || 'Untitled');
        if (picked.used.length) {
          system += `\n\nThe user's personal notes are included below. Use them when they are relevant to the question, mention the note title when you rely on one, and say so if the notes do not contain the answer. Do not invent note contents.\n\n${picked.prompt}`;
        }
      }
      const apiMsgs = current.messages.slice(-30).map(({ role, content }, idx, arr) => ({
        role,
        content: idx === arr.length - 1 && role === 'user' ? expandSlash(content) : content,
      }));
      const reply = await complete(p, apiMsgs, {
        system,
        signal: ctl.signal,
        onToken: (acc) => {
          streamed = acc;
          pendingBody.classList.remove('muted');
          pendingBody.replaceChildren(formatContent(acc));
          log.scrollTop = log.scrollHeight;
        },
      });
      current.messages.push({ role: 'assistant', content: reply || streamed, ...(used.length ? { notes: used } : {}) });
    } catch (e) {
      if (e.name === 'AbortError' && streamed.trim()) {
        current.messages.push({ role: 'assistant', content: streamed });
        await saveCurrent();
        drawList();
        ctl = null; sendBtn.disabled = false; stopBtn.hidden = true;
        draw();
        return;
      }
      pendingBody.replaceChildren(h('div', { class: 'err' }, e.name === 'AbortError' ? 'Stopped.' : e.message));
      await saveCurrent();
      drawList();
      ctl = null; sendBtn.disabled = false; stopBtn.hidden = true;
      return;
    }
    await saveCurrent();
    drawList();
    ctl = null; sendBtn.disabled = false; stopBtn.hidden = true;
    draw();
  }

  input.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') send(); });
  root.append(
    pageHeader('AI Chat', 'Uses the selected provider. History stays in this browser.', notesBtn, providerSel,
      h('button', { class: 'btn', onclick: async () => {
        if (!current.messages.length) return;
        if (!confirm('Clear current conversation?')) return;
        history = history.filter((x) => x.id !== current.id);
        await set('chatHistory', history);
        newChat();
      } }, icon('trash', 14), 'Clear')),
    h('div', { class: 'chat-layout' },
      h('aside', { class: 'card chat-side' },
        h('button', { class: 'btn primary', onclick: newChat }, icon('plus', 14), 'New chat'),
        sideList),
      h('div', { class: 'chat' },
        log,
        h('div', { class: 'chat-templates' }, Object.keys(SLASH_PROMPTS).map((cmd) =>
          h('button', { class: 'chip chip-link', onclick: () => { input.value = `${cmd} ${input.value.replace(/^\/[a-z]+\s*/i, '')}`; input.focus(); } }, cmd))),
        h('div', { class: 'composer' }, input, stopBtn, sendBtn),
        notesHint)));
  paintNotes();
  drawList();
  draw();

  if (pre) { sessionStorage.removeItem('chatPrefill'); input.value = pre; send(); } else input.focus();
  return () => ctl?.abort();
}
