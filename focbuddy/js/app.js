import { h, $ } from './lib/dom.js';
import { mountSearch, score } from './lib/search-ui.js';
import { icon, initTheme, toggleTheme, isDark } from './lib/ui.js';
import { readCached } from './lib/appearance.js';
import { get, onChange } from './lib/store.js';

initTheme();

const VIEWS = [
  { id: 'dashboard', label: 'Home', icon: 'home', group: 'Workspace', load: () => import('./views/dashboard.js') },
  { id: 'tasks', label: 'Tasks', icon: 'tasks', group: 'Workspace', load: () => import('./views/tasks.js') },
  { id: 'notes', label: 'Notes', icon: 'notes', group: 'Workspace', load: () => import('./views/notes.js') },
  { id: 'tabs', label: 'Tabs', icon: 'tabs', group: 'Workspace', load: () => import('./views/tabs.js') },
  { id: 'shortcuts', label: 'Bookmarks', icon: 'bookmark', group: 'Workspace', load: () => import('./views/shortcuts.js') },
  { id: 'jira', label: 'Sprint', icon: 'board', group: 'Workspace', load: () => import('./views/jira.js') },
  { id: 'client', label: 'API Client', icon: 'api', group: 'Develop', load: () => import('./views/client.js') },
  { id: 'chat', label: 'AI Chat', icon: 'chat', group: 'Develop', load: () => import('./views/chat.js') },
  { id: 'tools', label: 'Dev Tools', icon: 'tools', group: 'Develop', load: () => import('./views/tools.js') },
  { id: 'settings', label: 'Settings', icon: 'settings', group: 'System', load: () => import('./views/settings.js') },
  { id: 'tips', label: 'Tips', icon: 'bulb', group: 'System', load: () => import('./views/tips.js') },
];

const mode = document.body.dataset.mode;
const app = document.getElementById('app');
const main = h('main', { class: 'main' });

const themeBtn = h('button', { class: 'nav-link', onclick: () => { toggleTheme(); drawTheme(); } });
function drawTheme() {
  themeBtn.replaceChildren(icon(isDark() ? 'sun' : 'moon', 16), h('span', { class: 'nl' }, isDark() ? 'Light theme' : 'Dark theme'));
}
drawTheme();

const profile = h('a', { class: 'profile', href: '#/settings', title: 'Profile & appearance settings' });
function drawProfile() {
  const name = readCached().name.trim();
  profile.replaceChildren(
    h('span', { class: 'avatar-lg' }, name ? name[0].toUpperCase() : icon('user', 15)),
    h('span', { class: 'nl profile-text' }, h('b', {}, name || 'Set your name'), h('small', {}, 'Profile & appearance')));
}
drawProfile();
get('appearance').then(() => { drawProfile(); drawTheme(); });
// appearance is applied (and cached) by ui.js's listener first; this one only refreshes the labels
onChange('appearance', () => { drawProfile(); drawTheme(); });

const navItems = [];
let lastGroup = null;
VIEWS.forEach((v, i) => {
  if (v.group !== lastGroup) { navItems.push(h('div', { class: 'nav-label' }, v.group)); lastGroup = v.group; }
  navItems.push(h('a', { href: `#/${v.id}`, 'data-id': v.id, title: `${v.label}  (Alt+${i + 1})` }, icon(v.icon, 16), h('span', { class: 'nl' }, v.label)));
});
const nav = h('nav', { class: 'nav' },
  h('div', { class: 'brand' },
    h('img', { src: 'icons/icon48.png', alt: '', width: 30, height: 30, style: { borderRadius: '7px' } }),
    h('span', { class: 'brand-word' }, h('span', { class: 'brand-foc' }, 'Foc'), h('span', { class: 'brand-buddy' }, 'BUDDY'))),
  navItems,
  h('div', { class: 'nav-foot' },
    h('button', { class: 'nav-link', onclick: () => openPalette() }, icon('search', 16), h('span', { class: 'nl' }, 'Search'), h('kbd', {}, '⌘K')),
    h('button', { class: 'nav-link', onclick: () => showHelp() }, icon('keyboard', 16), h('span', { class: 'nl' }, 'Shortcuts'), h('kbd', {}, '?')),
    themeBtn,
    profile));
app.append(h('div', { class: 'shell' }, nav, main));

let cleanup = null;
let renderToken = 0;

const currentId = () => (location.hash.match(/^#\/(\w+)/) || [])[1] || document.body.dataset.start || 'dashboard';

const ctx = {
  mode,
  navigate(id) {
    if (location.hash === `#/${id}`) return renderView();
    location.hash = `#/${id}`;
  },
  openPalette,
};

async function renderView() {
  const token = ++renderToken;
  const view = VIEWS.find((v) => v.id === currentId()) || VIEWS[0];
  if (cleanup) { try { await cleanup(); } catch (e) { console.warn(e); } cleanup = null; }
  nav.querySelectorAll('a[data-id]').forEach((a) => a.classList.toggle('active', a.dataset.id === view.id));
  main.replaceChildren();
  main.scrollTop = 0;
  const root = h('div', { class: `view view-${view.id}` });
  main.append(root);
  try {
    const mod = await view.load();
    const c = await mod.render(root, ctx);
    if (token !== renderToken) { await c?.(); return; }
    cleanup = c || null;
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'err' }, `Failed to load view: ${e.message}`));
  }
}

// ---------- command palette (Ctrl/Cmd+K) ----------
function openPalette() {
  if ($('.overlay')) return;
  const close = () => overlay.remove();
  let notes = [];
  get('notes', []).then((n) => { notes = n || []; });
  const actions = VIEWS.map((v, i) => ({ icon: v.icon, title: `Go to ${v.label}`, sub: `Alt+${i + 1}`, run: () => ctx.navigate(v.id) }));
  const s = mountSearch({
    actions,
    placeholder: 'Search tabs, notes, views, or ask AI…',
    onDone: close,
    extra: (q) => {
      const noteHits = notes
        .map((n) => ({ n, sc: score(q, `${n.title || ''} ${n.body || ''}`) }))
        .filter((x) => x.sc > 0)
        .sort((a, b) => b.sc - a.sc)
        .slice(0, 4)
        .map(({ n }) => ({
          icon: 'notes',
          title: n.title || 'Untitled',
          sub: `Note · ${(n.body || '').replace(/\s+/g, ' ').slice(0, 50) || 'Empty'}`,
          run: () => { sessionStorage.setItem('openNoteId', n.id); ctx.navigate('notes'); },
        }));
      return [...noteHits, {
        icon: 'sparkles', title: `Ask AI: ${q}`, sub: 'AI Chat',
        run: () => { sessionStorage.setItem('chatPrefill', q); ctx.navigate('chat'); },
      }];
    },
  });
  const overlay = h('div', { class: 'overlay', onmousedown: (e) => e.target === overlay && close() }, h('div', { class: 'palette' }, s.el));
  document.body.append(overlay);
  s.focus();
}

function showHelp() {
  if ($('.overlay')) return;
  const rows = [
    ['Ctrl/⌘ + K  or  /', 'Command palette: tabs, views, Ask AI'],
    ['Alt + 1…9', 'Switch view'],
    ['Ctrl/⌘ + Shift + K', 'Browser-wide tab search popup'],
    ['Ctrl/⌘ + Enter', 'Send request / chat message'],
    ['Double-click task', 'Edit task text'],
    ['Right-click selected text', 'FocBuddy AI → Rephrase / Write with AI'],
    ['Esc', 'Close dialogs'],
  ];
  const overlay = h('div', { class: 'overlay', onmousedown: (e) => e.target === overlay && overlay.remove() },
    h('div', { class: 'palette help card' }, h('h3', {}, 'Keyboard shortcuts'),
      h('table', {}, rows.map(([k, d]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, d)))),
      h('p', { class: 'muted small', style: { padding: '8px 6px 0' } }, 'Change browser-wide shortcuts at edge://extensions/shortcuts')));
  document.body.append(overlay);
}

document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.shiftKey) { e.preventDefault(); openPalette(); return; }
  if (e.key === 'Escape') { $('.overlay')?.remove(); return; }
  if (e.altKey && /^Digit[1-9]$/.test(e.code)) { e.preventDefault(); ctx.navigate(VIEWS[+e.code.slice(5) - 1].id); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); openPalette(); }
  else if (e.key === '?') showHelp();
});

window.addEventListener('hashchange', renderView);
renderView();
