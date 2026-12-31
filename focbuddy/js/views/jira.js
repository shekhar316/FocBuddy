import { h, clear, ago } from '../lib/dom.js';
import { getSettings } from '../lib/store.js';
import { fetchJira, cachedJira, boardUrl, summarize, daysLeft } from '../lib/jira.js';
import { icon, iconBtn, pageHeader } from '../lib/ui.js';

const CATS = [['new', 'To Do'], ['indeterminate', 'In Progress'], ['done', 'Done']];
const fmt = (d) => new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric' });
const initials = (n) => n.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();

export const statusBar = (sum) => h('div', { class: 'statusbar', title: `${sum.todo} to do · ${sum.doing} in progress · ${sum.done} done` },
  h('i', { class: 'sb-done', style: { width: `${sum.total ? (sum.done / sum.total) * 100 : 0}%` } }),
  h('i', { class: 'sb-doing', style: { width: `${sum.total ? (sum.doing / sum.total) * 100 : 0}%` } }));

export const legend = (sum) => h('div', { class: 'sb-legend' },
  h('span', {}, h('i', { class: 'lg lg-todo' }), `To do ${sum.todo}`),
  h('span', {}, h('i', { class: 'lg lg-doing' }), `In progress ${sum.doing}`),
  h('span', {}, h('i', { class: 'lg lg-done' }), `Done ${sum.done}`),
  h('b', {}, `${sum.pct}% complete`));

export const sprintTiming = (s) => {
  const left = daysLeft(s.end);
  const range = s.start && s.end ? `${fmt(s.start)} – ${fmt(s.end)}` : '';
  const when = left == null ? '' : left < 0 ? `ended ${-left}d ago` : left === 0 ? 'ends today' : `${left} day${left === 1 ? '' : 's'} left`;
  return [range, when].filter(Boolean).join(' · ');
};

function issueCard(i, me) {
  return h('a', { class: `issue cat-${i.cat}`, href: i.url, target: '_blank', rel: 'noreferrer', title: `${i.key} · ${i.status}` },
    h('div', { class: 'issue-top' }, h('span', { class: 'issue-key' }, i.key), h('span', { class: 'grow' }),
      i.priority ? h('span', { class: `chip prio prio-${i.priority.toLowerCase().replace(/\W/g, '')}` }, i.priority) : null),
    h('div', { class: 'issue-sum' }, i.summary),
    h('div', { class: 'issue-meta' },
      h('span', { class: 'chip' }, i.type || 'Issue'),
      h('span', { class: 'chip status' }, i.status),
      h('span', { class: 'grow' }),
      i.assignee ? h('span', { class: 'avatar-sm' + (i.assigneeId === me?.accountId ? ' me' : ''), title: i.assignee }, initials(i.assignee)) : h('span', { class: 'avatar-sm none', title: 'Unassigned' }, '–')));
}

const columns = (issues, me) => h('div', { class: 'jira-cols' }, CATS.map(([cat, label]) => {
  const items = issues.filter((i) => (cat === 'indeterminate' ? i.cat !== 'new' && i.cat !== 'done' : i.cat === cat));
  return h('div', { class: `jira-col col-${cat}` },
    h('div', { class: 'jira-col-head' }, h('i', { class: 'dot' }), label, h('span', { class: 'badge' }, items.length)),
    h('div', { class: 'jira-col-body' }, items.length ? items.map((i) => issueCard(i, me)) : h('div', { class: 'empty small' }, 'Nothing here')));
}));

export async function render(root, ctx) {
  const st = { data: null, board: null, tab: 'sprint', mine: false, loading: false };
  const body = h('div', {});
  const actions = h('div', { class: 'page-actions' });
  const head = h('div', {});

  function noConfig() {
    clear(body).append(h('div', { class: 'card' }, h('div', { class: 'empty' }, 'Jira is not connected yet. ',
      h('a', { href: '#/settings', onclick: (e) => { e.preventDefault(); ctx.navigate('settings'); } }, 'Add your Atlassian site, email and API token in Settings'), '.')));
  }

  function draw() {
    clear(head).append(pageHeader('Sprint', 'Current sprint, backlog and status from Jira.', actions));
    clear(actions);
    const d = st.data;
    if (!d) return;
    const b = d.boards.find((x) => x.id === st.board) || d.boards[0];
    if (!b) { clear(body).append(h('div', { class: 'card empty' }, 'No boards selected. Load and tick boards in Settings → Atlassian Cloud.')); return; }
    st.board = b.id;

    if (d.boards.length > 1) {
      actions.append(h('select', { onchange: (e) => { st.board = +e.target.value; draw(); } }, d.boards.map((x) => h('option', { value: x.id, selected: x.id === b.id }, x.name))));
    }
    actions.append(
      h('div', { class: 'seg' }, [['sprint', b.sprints.length || b.type !== 'kanban' ? 'Sprint' : 'Board'], ['backlog', `Backlog${b.backlogTotal ? ` (${b.backlogTotal})` : ''}`]]
        .filter(([id]) => id === 'sprint' || b.type !== 'kanban')
        .map(([id, label]) => h('button', { class: 'seg-btn' + (st.tab === id ? ' active' : ''), onclick: () => { st.tab = id; draw(); } }, label))),
      h('button', { class: 'btn' + (st.mine ? ' on' : ''), onclick: () => { st.mine = !st.mine; draw(); } }, icon('user', 14), 'Only mine'),
      h('a', { class: 'btn', href: boardUrl(d.site, b.id, st.tab === 'backlog' ? 'planning' : ''), target: '_blank', rel: 'noreferrer' }, 'Open in Jira'),
      iconBtn('refresh', 'Refresh', () => load(true)),
      h('span', { class: 'muted small' }, `Updated ${ago(d.at)}`));

    clear(body);
    if (b.error) body.append(h('div', { class: 'err' }, `${b.name}: ${b.error}`));
    const pick = (list) => (st.mine ? list.filter((i) => i.assigneeId === d.me.accountId) : list);

    if (st.tab === 'backlog' && b.type !== 'kanban') {
      const items = pick(b.backlog);
      body.append(h('section', { class: 'card' },
        h('div', { class: 'card-head' }, h('h3', {}, icon('tasks', 16), 'Backlog'),
          h('span', { class: 'muted small' }, `Showing ${items.length}${b.backlogTotal > b.backlog.length ? ` of ${b.backlogTotal}` : ''} · ranked as in Jira`)),
        items.length ? h('div', { class: 'backlog' }, items.map((i) => h('a', { class: 'backlog-row', href: i.url, target: '_blank', rel: 'noreferrer' },
          h('span', { class: 'issue-key' }, i.key), h('span', { class: 'gh-title' }, i.summary),
          h('span', { class: 'chip' }, i.type), h('span', { class: 'chip status' }, i.status),
          i.assignee ? h('span', { class: 'avatar-sm' + (i.assigneeId === d.me.accountId ? ' me' : ''), title: i.assignee }, initials(i.assignee)) : h('span', { class: 'avatar-sm none' }, '–'))))
          : h('div', { class: 'empty' }, st.mine && b.backlog.length ? 'None of the loaded backlog items are assigned to you.' : 'Backlog is empty.')));
      return;
    }

    const sections = b.sprints.length ? b.sprints : [{ name: b.name, goal: '', issues: b.issues, board: true }];
    if (!b.sprints.length && b.type !== 'kanban' && !b.error) {
      body.append(h('div', { class: 'banner' }, 'No active sprint on this board — showing its unfinished issues.'));
    }
    sections.forEach((sp) => {
      const sum = summarize(sp.issues); // overall sprint status, ignoring the "mine" filter
      const items = pick(sp.issues);
      body.append(h('section', { class: 'card sprint-card' },
        h('div', { class: 'card-head' },
          h('h3', {}, icon('board', 16), sp.name, sp.board ? null : h('span', { class: 'chip accent' }, 'Active')),
          h('span', { class: 'muted small' }, sprintTiming(sp))),
        sp.goal ? h('div', { class: 'sprint-goal' }, h('b', {}, 'Goal '), sp.goal) : null,
        statusBar(sum), legend(sum)));
      body.append(columns(items, d.me));
    });
  }

  async function load(force) {
    if (st.loading) return;
    const { jira } = await getSettings();
    if (!jira?.site || !jira.email) { st.data = null; draw(); noConfig(); return; }
    const cached = await cachedJira();
    if (cached) { st.data = cached; draw(); }
    if (force || !cached || Date.now() - cached.at > 5 * 60e3) {
      st.loading = true;
      if (!cached) clear(body).append(h('div', { class: 'empty' }, 'Loading from Jira…'));
      try {
        st.data = await fetchJira();
        draw();
      } catch (e) {
        if (!cached) clear(body);
        body.prepend(h('div', { class: 'err' }, e.message));
      }
      st.loading = false;
    }
  }

  root.append(head, body);
  draw();
  load(false);
}
