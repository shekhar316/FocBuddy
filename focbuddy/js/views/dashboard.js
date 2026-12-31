import { h, clear, ago, debounce } from '../lib/dom.js';
import { get, set, uid, getSettings, onChange } from '../lib/store.js';
import { readCached } from '../lib/appearance.js';
import { fetchSummary, cachedSummary } from '../lib/github.js';
import { fetchJira, cachedJira, summarize } from '../lib/jira.js';
import { statusBar, legend, sprintTiming } from './jira.js';
import { mountSearch } from '../lib/search-ui.js';
import { createTodoPanel } from '../lib/planner-ui.js';
import { shortcutsPanel } from '../lib/shortcuts-ui.js';
import { icon, iconBtn, cardHead } from '../lib/ui.js';

function githubCard(ctx) {
  let tab = 'mine';
  let data = null;
  let loading = false;
  const body = h('div', { class: 'card-body' });
  const head = h('div', {});
  const goSettings = (e) => { e.preventDefault(); ctx.navigate('settings'); };

  const merged = (key) => data.accounts
    .flatMap((a) => a[key].map((i) => ({ ...i, account: a.name })))
    .sort((a, b) => new Date(b.updated) - new Date(a.updated));
  const count = (key) => (key === 'all' ? data.accounts.reduce((n, a) => n + (a.repos?.length || 0), 0) : data.accounts.reduce((n, a) => n + a[key].length, 0));

  function draw(msg) {
    clear(head);
    const tabs = [['mine', 'My PRs'], ['review', 'Review requests'], ['all', 'Watched repos']];
    const prRow = (p) => h('a', { class: 'gh-pr', href: p.url, target: '_blank', rel: 'noreferrer' },
      h('span', { class: 'gh-num' }, `#${p.number}`),
      h('span', { class: 'gh-title' }, p.title),
      p.draft ? h('span', { class: 'chip' }, 'Draft') : null,
      tab !== 'mine' ? h('span', { class: 'gh-meta' }, `@${p.author}`) : null,
      h('span', { class: 'gh-meta' }, `${p.comments} comments · ${ago(p.updated)}`));
    head.append(cardHead('github', 'GitHub',
      h('div', { class: 'seg' }, tabs.map(([id, label]) =>
        h('button', { class: 'seg-btn' + (tab === id ? ' active' : ''), onclick: () => { tab = id; draw(); } },
          label, data ? h('span', { class: 'badge' }, count(id)) : null))),
      data ? h('span', { class: 'muted small' }, `Updated ${ago(data.at)}`) : null,
      iconBtn('refresh', 'Refresh', () => load(true))));
    clear(body);
    if (msg) { body.append(msg); return; }
    if (!data) return;
    data.accounts.filter((a) => a.error).forEach((a) => body.append(h('div', { class: 'err' }, `${a.name}: ${a.error}`)));
    if (tab === 'all') { drawWatched(); return; }
    const items = merged(tab);
    if (!items.length) { body.append(h('div', { class: 'empty' }, tab === 'review' ? 'No pending review requests.' : 'No open pull requests.')); return; }
    const multi = data.accounts.length > 1;
    const groups = {};
    items.forEach((i) => (groups[`${i.repo}\u0000${i.account}`] ||= []).push(i));
    for (const [key, prs] of Object.entries(groups)) {
      const [repo, account] = key.split('\u0000');
      body.append(h('div', { class: 'gh-repo' }, repo, multi ? h('span', { class: 'chip accent', style: { marginLeft: '8px' } }, account) : null));
      prs.forEach((p) => body.append(prRow(p)));
    }

    function drawWatched() {
      const multi = data.accounts.length > 1;
      let shown = 0;
      for (const a of data.accounts) {
        for (const st of a.repoStats || []) {
          shown++;
          const base = `${a.webBase}/${st.repo}`;
          const link = (path, label, n, hot) => h('a', {
            class: 'chip chip-link' + (hot ? ' accent' : ''), href: `${base}/${path}`, target: '_blank', rel: 'noreferrer', title: `${base}/${path}`,
          }, n == null ? label : `${n} ${label}`);
          body.append(h('div', { class: 'gh-repo-row' },
            icon('github', 14),
            h('a', { class: 'gh-repo-link', href: base, target: '_blank', rel: 'noreferrer', title: base }, st.repo),
            multi ? h('span', { class: 'chip' }, a.name) : null,
            h('span', { class: 'grow' }),
            link('pulls', st.prs === 1 ? 'PR' : 'PRs', st.prs, st.prs > 0),
            link('issues', st.issues === 1 ? 'issue' : 'issues', st.issues, st.issues > 0)));
        }
      }
      if (!shown) {
        body.append(h('div', { class: 'empty' }, 'No watched repositories yet. ',
          h('a', { href: '#/settings', onclick: goSettings }, 'Add them in Settings'), ' (GitHub account → Watched repositories).'));
      }
    }
  }

  async function load(force) {
    if (loading) return;
    const { accounts } = (await getSettings()).github;
    if (!accounts.length) {
      data = null;
      draw(h('div', { class: 'empty' }, 'No GitHub account connected. ', h('a', { href: '#/settings', onclick: goSettings }, 'Add one in Settings'), '.'));
      return;
    }
    const cached = await cachedSummary();
    if (cached) { data = cached; draw(); }
    if (force || !cached || Date.now() - cached.at > 5 * 60e3 || cached.accounts.length !== accounts.length || cached.accounts.some((a) => !a.repoStats)) {
      loading = true;
      if (!cached) draw(h('div', { class: 'empty' }, 'Loading…'));
      try {
        data = await fetchSummary();
        draw();
      } catch (e) {
        draw(h('div', { class: 'err' }, e.message));
      }
      loading = false;
    }
  }

  draw();
  load(false);
  return h('section', { class: 'card compact gh-card' }, head, body);
}

/** Compact sprint summary; renders nothing until Jira is connected and a board is selected. */
function jiraCard(ctx) {
  const card = h('section', { class: 'card compact jira-card', hidden: true });
  let data = null;

  function draw() {
    clear(card);
    const b = data?.boards[0];
    if (!b) { card.hidden = true; return; }
    card.hidden = false;
    const sp = b.sprints[0];
    const issues = sp ? sp.issues : b.issues;
    const sum = summarize(issues);
    const mine = issues.filter((i) => i.assigneeId === data.me.accountId && i.cat !== 'done').slice(0, 4);
    card.append(...[
      cardHead('board', sp ? sp.name : b.name, h('a', { href: '#/jira', class: 'small', onclick: (e) => { e.preventDefault(); ctx.navigate('jira'); } }, 'Open ', icon('arrowRight', 12))),
      sp ? h('div', { class: 'muted small', style: { marginBottom: '8px' } }, `${b.name} · ${sprintTiming(sp)}`) : h('div', { class: 'muted small', style: { marginBottom: '8px' } }, 'No active sprint — unfinished issues'),
      b.error ? h('div', { class: 'err' }, b.error) : null,
      statusBar(sum), legend(sum),
      mine.length ? h('div', { class: 'gh-repo' }, 'Assigned to me') : null,
      ...mine.map((i) => h('a', { class: 'gh-pr', href: i.url, target: '_blank', rel: 'noreferrer' },
        h('span', { class: 'gh-num' }, i.key), h('span', { class: 'gh-title' }, i.summary), h('span', { class: 'chip status' }, i.status))),
    ].filter(Boolean));
  }

  (async () => {
    const { jira } = await getSettings();
    if (!jira?.site || !jira.boards?.length) return;
    data = await cachedJira();
    draw();
    if (!data || Date.now() - data.at > 5 * 60e3) {
      try { data = await fetchJira(); draw(); } catch (e) { if (!data) { card.hidden = false; clear(card).append(h('div', { class: 'err' }, e.message)); } }
    }
  })();
  return card;
}

const STICKY_COLORS = ['#fff3a3', '#ffd6a5', '#ffb8c6', '#d7c2ff', '#b8e0ff', '#b5f0d3', '#d9e2a9', '#e5e7eb'];

/** Google-Keep-style board of small coloured notes; autosaved under 'stickies'. */
function scratchCard() {
  let notes = [];
  const board = h('div', { class: 'stickies' });
  const save = debounce(() => set('stickies', notes), 400);

  function noteEl(n) {
    const area = h('textarea', { class: 'sticky-text', placeholder: 'Write something…', spellcheck: 'false', value: n.text,
      oninput: (e) => { n.text = e.target.value; save(); } });
    const el = h('div', { class: 'sticky', style: { background: n.color } }, area);
    const dots = STICKY_COLORS.map((c) => h('button', {
      class: 'sticky-dot' + (c === n.color ? ' on' : ''), title: 'Change color', 'aria-label': 'Change color', style: { background: c },
      onclick: () => { n.color = c; el.style.background = c; dots.forEach((d) => d.classList.toggle('on', d === dot(c))); set('stickies', notes); },
    }));
    const dot = (c) => dots[STICKY_COLORS.indexOf(c)];
    el.append(h('div', { class: 'sticky-foot' }, h('div', { class: 'sticky-dots' }, dots),
      iconBtn('trash', 'Delete note', () => { notes = notes.filter((x) => x !== n); el.remove(); set('stickies', notes); })));
    return el;
  }
  function draw() {
    clear(board);
    if (!notes.length) board.append(h('div', { class: 'muted small' }, 'No notes yet — click “New note”.'));
    notes.forEach((n) => board.append(noteEl(n)));
  }
  const add = () => {
    notes.unshift({ id: uid(), text: '', color: STICKY_COLORS[notes.length % STICKY_COLORS.length] });
    set('stickies', notes);
    draw();
    board.querySelector('.sticky-text')?.focus();
  };

  (async () => {
    notes = await get('stickies', null);
    if (!notes) { // migrate the old single-textarea scratchpad
      const old = await get('scratch', '');
      notes = old.trim() ? [{ id: uid(), text: old, color: STICKY_COLORS[0] }] : [];
    }
    draw();
  })();
  return h('section', { class: 'card compact scratch-card' },
    cardHead('notes', 'Scratchpad', h('button', { class: 'btn sm', onclick: add }, icon('plus', 13), 'New note')), board);
}

export async function render(root, ctx) {
  const clock = h('div', { class: 'clock' });
  const greet = h('h1', {});
  const date = h('p', { class: 'muted' });
  let name = readCached().name;
  const tick = () => {
    const d = new Date();
    clock.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const hr = d.getHours();
    const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    clear(greet);
    greet.append(hello);
    if (name.trim()) greet.append(', ', h('span', { class: 'grad-text' }, name.trim()));
    else greet.append(h('a', { class: 'hello-hint', href: '#/settings', title: 'Set your name in Settings' }, 'add your name'));
    date.textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  };
  tick();
  const iv = setInterval(tick, 20000);
  const setName = (a) => { name = a?.name || ''; tick(); };
  get('appearance').then((a) => a && setName(a));
  const offName = onChange('appearance', setName);

  const search = mountSearch({
    popover: true,
    placeholder: 'Search open tabs, or type a URL…',
    extra: (q) => [{ icon: 'sparkles', title: `Ask AI: ${q}`, sub: 'AI Chat', run: () => { sessionStorage.setItem('chatPrefill', q); ctx.navigate('chat'); } }],
  });
  const { features } = await getSettings();
  const todos = features.tasks ? createTodoPanel({ compact: true }) : null;
  const shortcuts = features.shortcuts ? shortcutsPanel() : null;
  const cards = [
    features.github ? githubCard(ctx) : null,
    features.jira ? jiraCard(ctx) : null,
    features.tasks ? h('section', { class: 'card compact tasks-card' },
      cardHead('tasks', "Today's tasks", h('a', { href: '#/tasks', class: 'small' }, 'View all ', icon('arrowRight', 12))),
      todos.el) : null,
    features.scratchpad ? scratchCard() : null,
  ].filter(Boolean);

  root.append(h('div', { class: 'home-layout' + (features.shortcuts ? '' : ' no-side') },
    h('div', { class: 'home-main' },
      h('div', { class: 'hero' }, h('div', {}, greet, date), clock),
      search.el,
      cards.length ? h('div', { class: 'grid' }, ...cards) : null),
    features.shortcuts ? h('aside', { class: 'card compact shortcuts-side' },
      cardHead('bookmark', 'Shortcuts', h('a', { href: '#/shortcuts', class: 'small' }, 'Manage')),
      shortcuts.el) : null));

  if (ctx.mode === 'tab') search.focus();
  return () => { clearInterval(iv); offName(); todos?.destroy(); shortcuts?.destroy(); };
}
