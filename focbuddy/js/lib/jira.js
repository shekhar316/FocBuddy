import { getSettings, get, set, assertHttpsUrl } from './store.js';
import { loadSecret } from './secrets.js';

// Atlassian Cloud (Jira Software) via REST + Agile API, authenticated with email + API token.
// Config lives in settings.jira = { site, email, boards: [{id, name, type}] }; the token is the encrypted secret 'jira'.
export const JIRA_SECRET = 'jira';

const FIELDS = 'summary,status,assignee,priority,issuetype';
const PAGE = 50;

export function siteUrl(site) {
  let s = (site || '').trim().replace(/\/+$/, '');
  if (s && !/^https?:\/\//i.test(s)) s = `https://${s}`;
  return s;
}

async function jr(cfg, token, path) {
  const url = assertHttpsUrl(siteUrl(cfg.site) + path);
  const r = await fetch(url, {
    headers: {
      accept: 'application/json',
      authorization: `Basic ${btoa(unescape(encodeURIComponent(`${cfg.email}:${token}`)))}`,
      'x-atlassian-token': 'no-check',
    },
  });
  if (!r.ok) {
    const t = await r.text();
    if (r.status === 401) throw new Error('Jira 401: check the email and API token');
    if (r.status === 404) throw new Error(`Jira 404: ${path.split('?')[0]} not found (check the site URL / board access)`);
    throw new Error(`Jira ${r.status}: ${t.slice(0, 200)}`);
  }
  return r.json();
}

export async function testJira(cfg, token) {
  const me = await jr(cfg, token, '/rest/api/3/myself');
  return me.displayName || me.emailAddress || 'OK';
}

/** All boards the user can see (scrum / kanban / simple). */
export async function listBoards(cfg, token) {
  const out = [];
  for (let startAt = 0; startAt < 400;) {
    const j = await jr(cfg, token, `/rest/agile/1.0/board?startAt=${startAt}&maxResults=50`);
    out.push(...(j.values || []).map((b) => ({ id: b.id, name: b.name, type: b.type, project: b.location?.projectName || '' })));
    startAt += (j.values || []).length;
    if (j.isLast || !(j.values || []).length) break;
  }
  return out;
}

const mapIssue = (base) => (i) => {
  const f = i.fields || {};
  return {
    key: i.key,
    summary: f.summary || '',
    status: f.status?.name || '',
    cat: f.status?.statusCategory?.key || 'new', // new = To Do, indeterminate = In Progress, done = Done
    assignee: f.assignee?.displayName || null,
    assigneeId: f.assignee?.accountId || null,
    priority: f.priority?.name || '',
    type: f.issuetype?.name || '',
    url: `${base}/browse/${i.key}`,
  };
};

async function pageIssues(cfg, token, path, cap) {
  const base = siteUrl(cfg.site);
  const issues = [];
  let total = 0;
  for (let startAt = 0; startAt < cap;) {
    const sep = path.includes('?') ? '&' : '?';
    const j = await jr(cfg, token, `${path}${sep}startAt=${startAt}&maxResults=${PAGE}&fields=${FIELDS}`);
    total = j.total ?? 0;
    const got = j.issues || [];
    issues.push(...got.map(mapIssue(base)));
    startAt += got.length;
    if (!got.length || startAt >= total) break;
  }
  return { issues, total };
}

async function fetchBoard(cfg, token, b) {
  const out = { id: b.id, name: b.name, type: b.type, sprints: [], issues: [], backlog: [], backlogTotal: 0 };
  let sprints = null;
  if (b.type !== 'kanban') {
    try {
      sprints = (await jr(cfg, token, `/rest/agile/1.0/board/${b.id}/sprint?state=active`)).values || [];
    } catch {
      sprints = null; // board without sprints enabled
    }
  }
  if (sprints) {
    for (const s of sprints) {
      const r = await pageIssues(cfg, token, `/rest/agile/1.0/sprint/${s.id}/issue`, 300);
      out.sprints.push({ id: s.id, name: s.name, goal: s.goal || '', start: s.startDate || null, end: s.endDate || null, issues: r.issues });
    }
    const bl = await pageIssues(cfg, token, `/rest/agile/1.0/board/${b.id}/backlog`, PAGE);
    out.backlog = bl.issues;
    out.backlogTotal = bl.total;
  } else {
    // Kanban (or no sprints): show the board's unfinished issues
    const r = await pageIssues(cfg, token, `/rest/agile/1.0/board/${b.id}/issue?jql=${encodeURIComponent('statusCategory != Done ORDER BY updated DESC')}`, 100);
    out.issues = r.issues;
  }
  return out;
}

/** Fetches the active sprint(s) + backlog of every configured board. One failing board doesn't break the rest. Cached. */
export async function fetchJira() {
  const { jira } = await getSettings();
  const token = await loadSecret(JIRA_SECRET);
  if (!jira?.site || !jira.email || !token) throw new Error('Jira is not configured');
  const me = await jr(jira, token, '/rest/api/3/myself');
  const boards = await Promise.all((jira.boards || []).map(async (b) => {
    try {
      return await fetchBoard(jira, token, b);
    } catch (e) {
      return { id: b.id, name: b.name, type: b.type, sprints: [], issues: [], backlog: [], backlogTotal: 0, error: e.message };
    }
  }));
  const data = { at: Date.now(), site: siteUrl(jira.site), me: { accountId: me.accountId, name: me.displayName }, boards };
  await set('cache:jira', data);
  return data;
}

export async function cachedJira() {
  const c = await get('cache:jira');
  return c?.boards ? c : null;
}

export const boardUrl = (site, id, view = '') => `${site}/secure/RapidBoard.jspa?rapidView=${id}${view ? `&view=${view}` : ''}`;

/** { todo, doing, done } counts + completion percentage for a list of issues. */
export function summarize(issues) {
  const todo = issues.filter((i) => i.cat === 'new').length;
  const done = issues.filter((i) => i.cat === 'done').length;
  const doing = issues.length - todo - done;
  return { todo, doing, done, total: issues.length, pct: issues.length ? Math.round((done / issues.length) * 100) : 0 };
}

export function daysLeft(end) {
  if (!end) return null;
  return Math.ceil((new Date(end) - Date.now()) / 864e5);
}
