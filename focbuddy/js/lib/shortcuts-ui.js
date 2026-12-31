import { h, clear, toast } from './dom.js';
import { get, set, uid, onChange, getSettings } from './store.js';
import { iconBtn, modal } from './ui.js';

// Bookmarks / shortcuts: [{id, title, url, group}] persisted under 'shortcuts'.
const KEY = 'shortcuts';
const DEFAULT_GROUP = 'General';
const TOP_LIMIT = 6;

const siteTitle = (s) => {
  if (s.title?.trim()) return s.title.trim();
  try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch { return s.url; }
};

// Needs the "favicon" permission; falls back to a letter tile if the icon cannot load.
const favicon = (url) => `${chrome.runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(url)}&size=32`;

function normUrl(s) {
  let u = s.trim();
  if (!u) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = `https://${u}`;
  try { return new URL(u).href; } catch { return null; }
}

function iconEl(s) {
  const wrap = h('span', { class: 'sc-ico' });
  const img = h('img', { src: favicon(s.url), alt: '' });
  img.addEventListener('error', () => img.replaceWith(h('span', { class: 'sc-letter' }, (s.title || '?')[0].toUpperCase())));
  wrap.append(img);
  return wrap;
}

/** Grouped list of shortcuts. manage=true adds add/edit/delete controls (used on the Bookmarks page). */
export function shortcutsPanel({ manage = false } = {}) {
  let list = [];
  let topSites = [];
  let showFrequent = true;
  const el = h('div', { class: 'sc' + (manage ? ' manage' : '') });

  const groups = () => {
    const m = new Map();
    for (const s of list) {
      const g = s.group || DEFAULT_GROUP;
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(s);
    }
    return m;
  };

  function edit(s) {
    const title = h('input', { value: s?.title || '', placeholder: 'Title (defaults to the site name)' });
    const url = h('input', { value: s?.url || '', placeholder: 'https://example.com', spellcheck: 'false' });
    const group = h('input', { value: s?.group || '', placeholder: DEFAULT_GROUP, list: 'sc-groups' });
    const dl = h('datalist', { id: 'sc-groups' }, [...groups().keys()].map((g) => h('option', { value: g })));
    const go = async () => {
      const u = normUrl(url.value);
      if (!u) return toast('Enter a valid URL', 'err');
      const rec = { id: s?.id || uid(), title: title.value.trim() || new URL(u).hostname.replace(/^www\./, ''), url: u, group: group.value.trim() };
      list = s ? list.map((x) => (x.id === s.id ? rec : x)) : [...list, rec];
      await set(KEY, list);
      close();
      draw();
    };
    [title, url, group].forEach((i) => i.addEventListener('keydown', (e) => e.key === 'Enter' && go()));
    const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
    const close = modal(s ? 'Edit shortcut' : 'New shortcut',
      h('div', { class: 'form' }, field('URL', url), field('Title', title), field('Group', group), dl),
      [h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: go }, 'Save')]);
    (s ? title : url).focus();
  }

  function draw() {
    clear(el);
    if (!list.length) {
      el.append(h('div', { class: 'empty small' }, manage ? 'No shortcuts yet — click “Add shortcut”.' : ['No shortcuts yet. ', h('a', { href: '#/shortcuts' }, 'Add some')]));
    }
    for (const [g, items] of groups()) {
      el.append(h('details', { class: 'sc-group', open: true },
        h('summary', {}, h('span', { class: 'grow' }, g), h('span', { class: 'badge' }, items.length)),
        h('div', { class: 'sc-items' }, items.map((s) => h('div', { class: 'sc-item' },
          h('a', { class: 'sc-link', href: s.url, title: s.url }, iconEl(s), h('span', { class: 'sc-title' }, s.title)),
          manage ? h('span', { class: 'sc-tools' },
            iconBtn('pen', 'Edit', () => edit(s)),
            iconBtn('trash', 'Delete', async () => {
              if (!confirm(`Delete "${s.title}"?`)) return;
              list = list.filter((x) => x.id !== s.id);
              await set(KEY, list);
              draw();
            }, 'danger-hover')) : null)))));
    }
    if (showFrequent && topSites.length) {
      el.append(h('details', { class: 'sc-group', open: true },
        h('summary', {}, h('span', { class: 'grow' }, 'Frequently visited'), h('span', { class: 'badge' }, topSites.length)),
        h('div', { class: 'sc-items' }, topSites.map((s) => {
          const title = siteTitle(s);
          return h('div', { class: 'sc-item' },
            h('a', { class: 'sc-link', href: s.url, title: s.url }, iconEl({ url: s.url, title }), h('span', { class: 'sc-title' }, title)),
            h('span', { class: 'sc-tools' },
              iconBtn('plus', 'Pin to shortcuts', () => edit({ title, url: s.url, group: '' }))));
        }))));
    }
  }

  const loadTopSites = () => {
    if (!showFrequent || !chrome.topSites?.get) { topSites = []; draw(); return; }
    chrome.topSites.get()
      .then((sites) => {
        topSites = (sites || []).filter((s) => s?.url).slice(0, TOP_LIMIT);
        draw();
      })
      .catch(() => {});
  };

  get(KEY, []).then((v) => { list = v; draw(); });
  getSettings().then((s) => { showFrequent = s.features.frequent !== false; loadTopSites(); });
  const off = onChange(KEY, (v) => { list = v || []; draw(); });
  const offSettings = onChange('settings', (s) => {
    const next = s?.features?.frequent !== false;
    if (next !== showFrequent) { showFrequent = next; loadTopSites(); }
  });
  return { el, add: () => edit(null), destroy: () => { off(); offSettings(); } };
}
