import { h, clear } from './dom.js';
import { icon } from './ui.js';

/** Multi-token fuzzy score: every token must match (substring scores higher than subsequence). 0 = no match. */
export function score(query, text) {
  const q = query.toLowerCase().trim();
  const t = text.toLowerCase();
  if (!q) return 1;
  let s = 0;
  for (const tok of q.split(/\s+/)) {
    const i = t.indexOf(tok);
    if (i >= 0) {
      s += 100 - Math.min(i, 50) + (i === 0 || /\W/.test(t[i - 1]) ? 20 : 0);
    } else {
      let p = 0;
      for (const c of tok) {
        p = t.indexOf(c, p);
        if (p < 0) return 0;
        p++;
      }
      s += 10;
    }
  }
  return s;
}

const looksLikeUrl = (q) =>
  /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(q) || /^(https?:\/\/)?localhost(:\d+)?(\/\S*)?$/i.test(q);

const hostOf = (u) => {
  try {
    return new URL(u).host || u;
  } catch {
    return u;
  }
};

function toUrl(q) {
  if (/^https?:\/\//i.test(q)) return q;
  return (q.startsWith('localhost') ? 'http://' : 'https://') + q;
}

/**
 * Search box over open tabs (+ optional actions, + URL / web-search fallbacks).
 * actions: [{icon,title,sub,run}] ; extra(q) -> additional items for a non-empty query.
 * popover: results float over the page and only show once the user clicks, types or presses ↓ (not on programmatic focus).
 */
export function mountSearch({ actions = [], placeholder = 'Search open tabs, or type a URL…', onDone = () => {}, extra = () => [], popover = false } = {}) {
  let tabs = [];
  let items = [];
  let sel = 0;
  const input = h('input', { class: 'search-input', type: 'text', placeholder, autocomplete: 'off', spellcheck: 'false' });
  const list = h('div', { class: 'results' });
  const el = h('div', { class: 'search' + (popover ? ' pop' : '') }, h('div', { class: 'search-box' }, icon('search', 18), input), list);
  list.hidden = popover;
  const open = () => { if (popover) list.hidden = false; };
  const close = () => { if (popover) list.hidden = true; };

  const tabItem = (t) => ({
    favicon: t.favIconUrl,
    title: t.title || t.url,
    sub: hostOf(t.url || ''),
    tabId: t.id,
    run: async () => {
      await chrome.tabs.update(t.id, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
    },
  });

  async function reload() {
    tabs = await chrome.tabs.query({});
    build();
  }

  function build() {
    const q = input.value.trim();
    const out = [];
    if (!q) {
      const recent = [...tabs].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0)).slice(0, 8);
      out.push(...recent.map(tabItem), ...actions);
    } else {
      const scored = [];
      for (const t of tabs) {
        const s = score(q, `${t.title || ''} ${t.url || ''}`);
        if (s > 0) scored.push({ s, item: tabItem(t) });
      }
      for (const a of actions) {
        const s = score(q, a.title);
        if (s > 0) scored.push({ s, item: a });
      }
      scored.sort((a, b) => b.s - a.s);
      out.push(...scored.slice(0, 10).map((x) => x.item), ...extra(q));
      if (looksLikeUrl(q)) out.push({ icon: 'globe', title: `Open ${q}`, sub: 'URL', run: () => chrome.tabs.create({ url: toUrl(q) }) });
      out.push({
        icon: 'search', title: `Search the web for "${q}"`, sub: 'Google',
        run: () => chrome.tabs.create({ url: `https://www.google.com/search?q=${encodeURIComponent(q)}` }),
      });
    }
    items = out;
    sel = 0;
    draw();
  }

  function setSel(n) {
    sel = (n + items.length) % items.length;
    [...list.children].forEach((c, i) => c.classList.toggle('sel', i === sel));
    list.children[sel]?.scrollIntoView({ block: 'nearest' });
  }

  async function activate(i) {
    const it = items[i];
    if (!it) return;
    await it.run();
    close();
    onDone();
  }

  function draw() {
    clear(list);
    items.forEach((it, i) => {
      const fallback = () => h('span', { class: 'fav' }, icon(it.icon || 'globe', 16));
      const ico = it.favicon
        ? h('img', { class: 'fav', src: it.favicon, onerror: (e) => e.target.replaceWith(fallback()) })
        : fallback();
      list.append(
        h('div', { class: 'ri' + (i === 0 ? ' sel' : ''), onclick: () => activate(i), onmousemove: () => sel !== i && setSel(i) },
          ico,
          h('div', { class: 'ri-main' }, h('div', { class: 'ri-title' }, it.title), h('div', { class: 'ri-sub' }, it.sub || '')),
          it.tabId != null
            ? h('button', {
                class: 'icon-btn', title: 'Close tab',
                onclick: async (e) => {
                  e.stopPropagation();
                  await chrome.tabs.remove(it.tabId);
                  reload();
                },
              }, icon('x', 14))
            : null),
      );
    });
  }

  input.addEventListener('input', () => { open(); build(); });
  input.addEventListener('focus', reload);
  input.addEventListener('click', open);
  input.addEventListener('blur', close);
  // keep focus in the input while clicking a result, otherwise blur would hide the list before the click lands
  list.addEventListener('mousedown', (e) => e.preventDefault());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && popover && list.hidden) { e.preventDefault(); open(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(sel - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); activate(sel); }
    else if (e.key === 'Escape') { input.value = ''; build(); input.blur(); onDone(); }
  });

  reload();
  return { el, focus: () => { input.focus(); input.select(); }, reload };
}
