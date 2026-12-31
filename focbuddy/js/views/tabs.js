import { h, clear, toast } from '../lib/dom.js';
import { score } from '../lib/search-ui.js';
import { icon, iconBtn, pageHeader } from '../lib/ui.js';

export async function render(root) {
  let tabs = [];
  let q = '';
  const stats = h('span', { class: 'muted' });
  const list = h('div', { class: 'tab-list' });

  async function load() {
    const [t, wins] = await Promise.all([chrome.tabs.query({}), chrome.windows.getAll()]);
    tabs = t;
    draw(wins);
  }

  function draw(wins) {
    clear(list);
    const matched = tabs.map((t) => ({ t, s: score(q, `${t.title || ''} ${t.url || ''}`) })).filter((x) => x.s > 0);
    const dupKeys = new Set();
    const seen = new Set();
    tabs.forEach((t) => { if (seen.has(t.url)) dupKeys.add(t.url); seen.add(t.url); });
    stats.textContent = `${matched.length} of ${tabs.length} tabs · ${wins.length} window${wins.length > 1 ? 's' : ''}`;
    const byWin = new Map();
    matched.sort((a, b) => b.s - a.s || a.t.index - b.t.index).forEach(({ t }) => {
      if (!byWin.has(t.windowId)) byWin.set(t.windowId, []);
      byWin.get(t.windowId).push(t);
    });
    let n = 0;
    for (const [, ts] of byWin) {
      list.append(h('div', { class: 'gh-repo' }, `Window ${++n}`));
      ts.forEach((t) => list.append(h('div', { class: 'ri', onclick: async () => {
        await chrome.tabs.update(t.id, { active: true });
        await chrome.windows.update(t.windowId, { focused: true });
      } },
      t.favIconUrl
        ? h('img', { class: 'fav', src: t.favIconUrl, onerror: (e) => e.target.replaceWith(h('span', { class: 'fav' }, icon('globe', 16))) })
        : h('span', { class: 'fav' }, icon('globe', 16)),
      h('div', { class: 'ri-main' }, h('div', { class: 'ri-title' }, t.title || t.url), h('div', { class: 'ri-sub' }, t.url)),
      dupKeys.has(t.url) ? h('span', { class: 'chip' }, 'Duplicate') : null,
      t.audible ? h('span', { class: 'chip' }, 'Audio') : null,
      iconBtn('x', 'Close tab', async (e) => { e.stopPropagation(); await chrome.tabs.remove(t.id); load(); }))));
    }
    if (!matched.length) list.append(h('div', { class: 'empty' }, 'No matching tabs.'));
  }

  async function closeDuplicates() {
    const seen = new Set();
    const kill = [];
    for (const t of [...tabs].sort((a, b) => (b.active - a.active) || a.index - b.index)) {
      if (!t.url || t.url.startsWith('chrome://') || t.url.startsWith('edge://')) continue;
      if (seen.has(t.url)) kill.push(t.id); else seen.add(t.url);
    }
    if (!kill.length) return toast('No duplicate tabs');
    if (!confirm(`Close ${kill.length} duplicate tab(s)?`)) return;
    await chrome.tabs.remove(kill);
    load();
  }

  root.append(
    pageHeader('Tabs', 'Search and manage everything you have open.', stats, h('button', { class: 'btn', onclick: closeDuplicates }, 'Close duplicates')),
    h('div', { class: 'card' },
      h('div', { class: 'search-box' }, icon('search', 18),
        h('input', { class: 'search-input', placeholder: 'Filter tabs by title or URL…', oninput: (e) => { q = e.target.value; load(); } })),
      list));
  const onTabs = () => load();
  chrome.tabs.onCreated.addListener(onTabs);
  chrome.tabs.onRemoved.addListener(onTabs);
  chrome.tabs.onUpdated.addListener(onTabs);
  await load();
  return () => {
    chrome.tabs.onCreated.removeListener(onTabs);
    chrome.tabs.onRemoved.removeListener(onTabs);
    chrome.tabs.onUpdated.removeListener(onTabs);
  };
}
