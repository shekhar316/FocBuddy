// DevDeck AI overlay – injected on demand into the page from the right-click menu.
// Lets the user rephrase / rewrite selected text or write new text with their configured LLM.
(() => {
  if (window.__devdeckOverlay) return;
  window.__devdeckOverlay = true;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    @keyframes dd-pop { from { opacity: 0; transform: translateY(6px) scale(.98); } to { opacity: 1; transform: none; } }
    @keyframes dd-pulse { 0%, 100% { opacity: .35; } 50% { opacity: 1; } }
    .panel {
      --bg: rgba(255, 255, 255, .96); --bg2: #f5f6fa; --text: #101828; --muted: #667085;
      --border: #e4e7ec; --border-strong: #d0d5dd; --accent: #6366f1; --accent2: #8b5cf6;
      --ring: rgba(99, 102, 241, .22); --ok: #16a34a; --err: #dc2626;
      position: fixed; z-index: 2147483647; width: 480px; max-width: calc(100vw - 24px);
      background: var(--bg); color: var(--text); backdrop-filter: blur(18px);
      border: 1px solid var(--border-strong); border-radius: 16px;
      box-shadow: 0 24px 64px rgba(15, 23, 42, .24), 0 4px 16px rgba(15, 23, 42, .08);
      font: 13px/1.5 Inter, 'Segoe UI', system-ui, -apple-system, sans-serif;
      overflow: hidden; animation: dd-pop .16s ease-out both;
    }
    @media (prefers-color-scheme: dark) {
      .panel {
        --bg: rgba(18, 21, 28, .96); --bg2: #1a1f2b; --text: #eef0f6; --muted: #98a2b3;
        --border: #262c3a; --border-strong: #323949; --ring: rgba(99, 102, 241, .3);
        --ok: #4ade80; --err: #f87171;
        box-shadow: 0 24px 64px rgba(0, 0, 0, .55), 0 0 0 1px rgba(255, 255, 255, .05);
      }
    }
    header {
      display: flex; align-items: center; gap: 9px; padding: 11px 14px;
      background: linear-gradient(135deg, rgba(99, 102, 241, .09), rgba(139, 92, 246, .04));
      border-bottom: 1px solid var(--border); cursor: move; user-select: none;
    }
    .brand-dot {
      width: 22px; height: 22px; border-radius: 7px; flex: none; display: grid; place-items: center;
      background: linear-gradient(135deg, var(--accent), var(--accent2)); color: #fff; font-size: 12px;
      box-shadow: 0 2px 8px rgba(99, 102, 241, .35);
    }
    header b { flex: 1; font-size: 13px; font-weight: 600; letter-spacing: -.01em; }
    .hint { font-size: 11px; color: var(--muted); }
    .x {
      width: 26px; height: 26px; border-radius: 8px; border: 0; background: transparent;
      color: var(--muted); font-size: 17px; cursor: pointer; display: grid; place-items: center; transition: background .12s, color .12s;
    }
    .x:hover { background: var(--bg2); color: var(--text); }
    .body { padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    .src {
      font-size: 12px; color: var(--muted); background: var(--bg2); border: 1px solid var(--border);
      border-left: 3px solid var(--accent); border-radius: 8px; padding: 7px 10px;
      max-height: 58px; overflow: hidden; white-space: pre-wrap; line-height: 1.4;
    }
    .controls { display: flex; gap: 8px; align-items: center; }
    .controls select { flex: 1; min-width: 0; }
    .tag {
      font-size: 11px; font-weight: 600; color: var(--accent); background: rgba(99, 102, 241, .12);
      border-radius: 99px; padding: 2px 8px; flex: none;
    }
    select, input, textarea {
      font: inherit; border: 1px solid var(--border-strong); border-radius: 10px;
      padding: 7px 10px; background: var(--bg2); color: var(--text); outline: none;
      transition: border-color .14s, box-shadow .14s;
    }
    select:focus, input:focus, textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--ring); }
    .prompt-row { display: flex; gap: 8px; align-items: flex-end; }
    textarea.instr { flex: 1; width: auto; min-width: 0; min-height: 56px; max-height: 140px; resize: vertical; }
    textarea.out { width: 100%; min-height: 132px; resize: vertical; line-height: 1.55; }
    .btn {
      border: 1px solid var(--border-strong); background: var(--bg2); color: var(--text);
      border-radius: 10px; padding: 7px 13px; font: inherit; font-weight: 500; cursor: pointer;
      transition: transform .1s, filter .12s, background .12s; white-space: nowrap;
    }
    .btn:hover:not(:disabled) { filter: brightness(.95); }
    .btn:active:not(:disabled) { transform: scale(.98); }
    .btn:disabled { opacity: .45; cursor: default; }
    .btn.primary {
      background: linear-gradient(135deg, var(--accent), var(--accent2)); border-color: transparent;
      color: #fff; font-weight: 600; box-shadow: 0 2px 10px rgba(99, 102, 241, .28);
    }
    .foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 2px; }
    .status { font-size: 12px; color: var(--muted); min-height: 18px; display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; }
    .status.busy::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); animation: dd-pulse 1s infinite; flex: none; }
    .status.ok { color: var(--ok); }
    .status.err { color: var(--err); }
    .actions { display: flex; gap: 8px; flex: none; }
    a { color: var(--accent); cursor: pointer; text-decoration: underline; }
  `;

  const state = { target: null, modes: {}, host: null, root: null, busy: false };

  // ---- capture where the selection is, so we can replace it later ----
  function capture(fallbackText) {
    const el = document.activeElement;
    if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|url|email|tel|)$/i.test(el.type || '')))) {
      const s = el.selectionStart ?? 0, e = el.selectionEnd ?? 0;
      return { kind: 'field', el, start: s, end: e, text: el.value.slice(s, e) || fallbackText, editable: !el.readOnly && !el.disabled };
    }
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0).cloneRange();
      const node = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
      return { kind: 'range', range, el, text: sel.toString() || fallbackText, editable: !!(node && node.isContentEditable) };
    }
    return { kind: 'none', text: fallbackText, editable: false };
  }

  function anchorRect(t) {
    try {
      if (t.kind === 'range') { const r = t.range.getBoundingClientRect(); if (r.width || r.height) return r; }
      if (t.kind === 'field') return t.el.getBoundingClientRect();
    } catch { /* ignore */ }
    return { left: window.innerWidth / 2 - 220, bottom: window.innerHeight / 3, top: window.innerHeight / 3 };
  }

  // ---- UI ----
  function mk(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    kids.forEach((k) => e.append(k));
    return e;
  }

  function open(msg) {
    close();
    state.modes = msg.modes;
    state.target = capture(msg.selection);
    const t = state.target;
    const hasText = !!t.text.trim();

    const host = mk('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;top:0;left:0;';
    const root = host.attachShadow({ mode: 'open' });
    root.append(mk('style', { textContent: CSS }));
    for (const ev of ['keydown', 'keyup', 'keypress']) host.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'keydown' && e.key === 'Escape') close(); });

    const modeSel = mk('select');
    for (const [k, label] of Object.entries(state.modes)) {
      if (k !== 'write' && !hasText) continue;
      modeSel.append(mk('option', { value: k, textContent: label, selected: k === msg.mode }));
    }
    const providers = msg.providers || [];
    const modelSel = mk('select', { title: 'Model' });
    for (const p of providers) {
      modelSel.append(mk('option', { value: p.id, textContent: p.id === msg.defaultProvider ? `${p.label} (default)` : p.label, selected: p.id === msg.defaultProvider }));
    }
    const defTag = mk('span', { className: 'tag', textContent: 'Default' });
    const paintTag = () => { defTag.hidden = modelSel.value !== msg.defaultProvider; };
    modelSel.addEventListener('change', paintTag);
    paintTag();
    const controls = mk('div', { className: 'controls' }, modeSel, ...(providers.length > 1 ? [modelSel, defTag] : []));
    const instr = mk('textarea', { className: 'instr', rows: 2, placeholder: msg.mode === 'write' ? 'What should I write? (Enter to run)' : 'Optional instruction, e.g. "make it shorter"' });
    const out = mk('textarea', { className: 'out', placeholder: 'Result appears here — you can edit it before using it.', spellcheck: false });
    const status = mk('div', { className: 'status' });
    const go = mk('button', { className: 'btn primary', textContent: msg.mode === 'write' ? 'Write' : 'Generate' });
    const replace = mk('button', { className: 'btn primary', textContent: hasText ? 'Replace selection' : 'Insert' });
    const copyBtn = mk('button', { className: 'btn', textContent: 'Copy' });
    replace.hidden = !t.editable;
    replace.disabled = copyBtn.disabled = true;

    const setBusy = (b, text = '', kind = '') => {
      state.busy = b; go.disabled = b; status.textContent = text;
      status.className = 'status' + (b ? ' busy' : kind ? ` ${kind}` : '');
    };

    async function run() {
      if (state.busy) return;
      if (modeSel.value === 'write' && !instr.value.trim() && !hasText) { setBusy(false, 'Describe what you want written.', 'err'); return; }
      setBusy(true, 'Thinking…');
      replace.disabled = copyBtn.disabled = true;
      let res;
      try {
        res = await chrome.runtime.sendMessage({ type: 'dd-ai', mode: modeSel.value, text: t.text, instruction: instr.value, providerId: modelSel.value || undefined });
      } catch {
        res = { ok: false, error: 'Extension was reloaded — refresh this page and try again.' };
      }
      if (res?.ok) {
        out.value = res.text;
        setBusy(false, 'Done', 'ok');
        replace.disabled = copyBtn.disabled = false;
      } else {
        setBusy(false, res?.error || 'Request failed', 'err');
        if (res?.needsSetup) {
          const a = mk('a', { textContent: ' Open settings' });
          a.onclick = () => chrome.runtime.sendMessage({ type: 'dd-open-settings' });
          status.append(a);
        }
      }
    }

    go.onclick = run;
    instr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } });
    out.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') run(); });
    modeSel.onchange = () => { instr.placeholder = modeSel.value === 'write' ? 'What should I write?' : 'Optional instruction, e.g. "make it shorter"'; go.textContent = modeSel.value === 'write' ? 'Write' : 'Generate'; };
    copyBtn.onclick = async () => {
      try { await navigator.clipboard.writeText(out.value); } catch { out.select(); document.execCommand('copy'); }
      setBusy(false, 'Copied to clipboard', 'ok');
    };
    replace.onclick = () => { if (applyResult(out.value)) close(); else setBusy(false, 'Could not replace here — use Copy.', 'err'); };

    const closeBtn = mk('button', { className: 'x', textContent: '×', title: 'Close (Esc)' });
    closeBtn.onclick = close;
    const header = mk('header', {},
      mk('span', { className: 'brand-dot', textContent: '✦' }),
      mk('b', { textContent: 'FocBuddy AI' }),
      mk('span', { className: 'hint', textContent: 'Esc to close' }),
      closeBtn);
    const body = mk('div', { className: 'body' },
      hasText ? mk('div', { className: 'src', textContent: t.text.length > 220 ? `${t.text.slice(0, 220)}…` : t.text }) : '',
      controls,
      mk('div', { className: 'prompt-row' }, instr, go),
      out,
      mk('div', { className: 'foot' }, status, mk('div', { className: 'actions' }, copyBtn, replace)));
    const panel = mk('div', { className: 'panel' }, header, body);
    root.append(panel);
    document.documentElement.append(host);
    state.host = host;

    // position next to the selection, clamped to the viewport
    const r = anchorRect(t);
    const w = Math.min(480, window.innerWidth - 24);
    const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
    const top = Math.max(12, Math.min(r.bottom + 10, window.innerHeight - 380));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;

    // drag by header
    header.addEventListener('mousedown', (e) => {
      if (e.target === closeBtn) return;
      const dx = e.clientX - panel.offsetLeft, dy = e.clientY - panel.offsetTop;
      const move = (ev) => { panel.style.left = `${ev.clientX - dx}px`; panel.style.top = `${ev.clientY - dy}px`; };
      const up = () => { removeEventListener('mousemove', move, true); removeEventListener('mouseup', up, true); };
      addEventListener('mousemove', move, true);
      addEventListener('mouseup', up, true);
    });

    if (msg.mode === 'write') instr.focus(); else run();
  }

  function applyResult(text) {
    const t = state.target;
    if (!t || !t.editable) return false;
    try {
      if (t.kind === 'field') {
        t.el.focus();
        t.el.setRangeText(text, t.start, t.end, 'end');
        t.el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
        return true;
      }
      if (t.kind === 'range') {
        (t.el && t.el.isContentEditable ? t.el : t.range.commonAncestorContainer.parentElement?.closest('[contenteditable]'))?.focus();
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(t.range);
        // execCommand keeps undo history and fires the input events frameworks (React etc.) listen for
        if (document.execCommand('insertText', false, text)) return true;
        t.range.deleteContents();
        t.range.insertNode(document.createTextNode(text));
        return true;
      }
    } catch (e) { console.warn('FocBuddy replace failed', e); }
    return false;
  }

  function close() {
    state.host?.remove();
    state.host = null;
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'dd-open') open(msg);
  });
})();
