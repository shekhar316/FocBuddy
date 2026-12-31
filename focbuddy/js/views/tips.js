import { h, clear } from '../lib/dom.js';
import { icon, cardHead, pageHeader } from '../lib/ui.js';

const SECTIONS = [
  {
    icon: 'sparkles',
    title: 'Right-click AI & Email Hacks',
    badge: 'Any webpage',
    tips: [
      ['Summarize long emails & threads', 'Highlight an email or Slack/GitHub thread, right-click → FocBuddy AI → Summarize to get key bullet points without leaving the page.'],
      ['Write replies with AI', 'Right-click inside any email reply box, PR comment, or form → FocBuddy AI → Write with AI… and describe the reply (e.g. "decline politely, suggest Thursday").'],
      ['Tone & clarity rewrites', 'Select draft text and pick Rephrase, Fix grammar & spelling, Make concise, Make professional, or Make friendly — then click Replace selection.'],
      ['Explain code or stack traces', 'Highlight unfamiliar code, regex, or an error log on any webpage → FocBuddy AI → Explain for a quick developer breakdown.'],
      ['Switch model on the fly', 'Use the Model dropdown inside the floating overlay to pick a different configured LLM without changing your default.'],
    ],
  },
  {
    icon: 'home',
    title: 'Home Dashboard & Shortcuts',
    link: 'dashboard',
    tips: [
      ['Customize what appears on Home', 'Go to Settings → Home features to toggle GitHub, Jira, Today\'s tasks, Scratchpad, Shortcuts sidebar, or Frequently visited.'],
      ['Pin Frequently visited sites', 'Hover any site under Frequently visited in Shortcuts and click + to save it permanently into a bookmark group.'],
      ['Quick Scratchpad stickies', 'Jot down temporary snippets or meeting notes on colored sticky notes right on Home; they autosave locally.'],
    ],
  },
  {
    icon: 'tasks',
    title: 'Tasks & Calendar',
    link: 'tasks',
    tips: [
      ['High-priority shortcut', 'Start a task with ! in Quick Add (e.g. !Fix prod alert) and press Enter to mark it High priority automatically.'],
      ['Due & overdue on Home', 'Unfinished overdue tasks appear alongside Today\'s tasks on Home with a red due-date badge and a one-click Move to today button.'],
      ['Calendar view', 'Switch to the Calendar tab on Tasks to see your month at a glance, click any day to inspect its tasks, or hover a day and click + to schedule one.'],
      ['Double-click to edit', 'Double-click any task row to edit its title, description, due date, or priority.'],
    ],
  },
  {
    icon: 'notes',
    title: 'Notes & ⌘K Global Search',
    link: 'notes',
    tips: [
      ['Markdown preview & code copy', 'Notes open in rendered Markdown Preview by default with one-click Copy on fenced ```code``` blocks. Click Edit in the top bar to modify.'],
      ['Search note bodies anywhere', 'Press Ctrl/⌘+K (or /) from any FocBuddy view to fuzzy-search open tabs AND note titles/bodies, then jump straight to the matching note.'],
    ],
  },
  {
    icon: 'chat',
    title: 'AI Chat & Slash Commands',
    link: 'chat',
    tips: [
      ['Quick slash templates', 'Click or type /explain, /review, /sql, or /regex before your prompt for instant structured developer workflows.'],
      ['Chat with your Notes', 'Toggle Notes: on in the AI Chat header to automatically include your most relevant personal notes as context.'],
      ['Multi-chat history & streaming', 'Responses stream live (click Stop anytime to keep partial output), and conversations are saved in the left history sidebar.'],
    ],
  },
  {
    icon: 'api',
    title: 'API Client & Postman Import',
    link: 'client',
    tips: [
      ['Import Postman Collections', 'In API Client → Collections, click Import to load Postman v2.0/v2.1 JSON collections (including nested folders, headers, auth, and variables).'],
      ['Multiple Environments', 'Use the Variables tab to create Dev, Staging, and Prod environments and reference them anywhere as {{VAR}}.'],
      ['Copy as cURL', 'Click cURL in the request bar to copy an equivalent curl command for terminal debugging.'],
    ],
  },
  {
    icon: 'tabs',
    title: 'Tabs, Shortcuts & Dev Tools',
    link: 'tabs',
    tips: [
      ['Browser-wide tab search', 'Press Ctrl/⌘+Shift+K from any browser tab to search and switch open tabs or launch the side panel (Ctrl/⌘+Shift+Y).'],
      ['Close duplicate tabs', 'Open Tabs → Close duplicates to clean up repeated URLs across windows in one click.'],
      ['Offline Dev Tools', 'Use Dev Tools for JSON format/diff, JWT decode, Base64, SHA hashes, K8s secret decode, Regex tester, and kubectl/docker/git cheat sheets.'],
    ],
  },
  {
    icon: 'settings',
    title: 'Security & Encrypted Backups',
    link: 'settings',
    tips: [
      ['Encrypted at rest', 'All local data (notes, tasks, chat history, API collections, and API keys) is encrypted with a non-extractable AES-GCM-256 key.'],
      ['Move to a new PC safely', 'Use Settings → Export backup to create a PBKDF2 + AES-GCM passphrase-encrypted backup (optionally including API keys & tokens).'],
    ],
  },
];

export async function render(root, ctx) {
  let q = '';
  const grid = h('div', { class: 'grid' });
  const search = h('input', {
    class: 'search-input',
    placeholder: 'Filter tips & hacks… (e.g. email, postman, shortcut, markdown)',
    oninput: (e) => { q = e.target.value.trim().toLowerCase(); draw(); },
  });

  function draw() {
    clear(grid);
    let shown = 0;
    for (const sec of SECTIONS) {
      const tips = q
        ? sec.tips.filter(([t, d]) => `${sec.title} ${t} ${d}`.toLowerCase().includes(q))
        : sec.tips;
      if (!tips.length) continue;
      shown++;
      const action = sec.link
        ? h('a', { href: `#/${sec.link}`, class: 'small', onclick: (e) => { e.preventDefault(); ctx.navigate(sec.link); } }, 'Open ', icon('arrowRight', 12))
        : (sec.badge ? h('span', { class: 'chip accent' }, sec.badge) : null);
      grid.append(h('section', { class: 'card compact' },
        cardHead(sec.icon, sec.title, action),
        h('div', { class: 'stack' }, tips.map(([t, d]) =>
          h('div', { class: 'cheat', style: { cursor: 'default', flexDirection: 'column', gap: '2px' } },
            h('b', { style: { fontSize: '.94rem' } }, t),
            h('span', { class: 'muted small' }, d))))));
    }
    if (!shown) grid.append(h('div', { class: 'empty' }, 'No matching tips.'));
  }

  root.append(
    pageHeader('Tips & Hacks', 'Shortcuts, hidden workflows, and ways to get the most out of every FocBuddy feature.'),
    h('div', { class: 'card compact', style: { marginBottom: '16px' } },
      h('div', { class: 'search-box' }, icon('search', 18), search)),
    grid);
  draw();
}
