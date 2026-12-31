import { getSettings, get, set, assertHttpsUrl } from './store.js';
import { loadSecret } from './secrets.js';

/** Secret name for an account's token ('default' keeps the pre-multi-account name). */
export const ghSecret = (id) => (id === 'default' ? 'github' : `github:${id}`);

async function gh(apiBase, token, path) {
  const url = assertHttpsUrl(apiBase.replace(/\/+$/, '') + path);
  const r = await fetch(url, {
    headers: {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!r.ok) {
    const t = await r.text();
    throw new Error(`GitHub ${r.status}: ${t.slice(0, 160)}`);
  }
  return r.json();
}

export async function testToken(apiBase, token) {
  const u = await gh(apiBase, token, '/user');
  return u.login;
}

const mapItem = (i) => ({
  repo: i.repository_url.split('/repos/')[1],
  number: i.number,
  title: i.title,
  url: i.html_url,
  draft: !!i.draft,
  author: i.user?.login,
  comments: i.comments,
  updated: i.updated_at,
});

/** Browser URL base for an API base: api.github.com -> github.com, GitHub Enterprise https://host/api/v3 -> https://host. */
function webBase(apiBase) {
  try {
    const u = new URL(apiBase);
    return u.hostname === 'api.github.com' ? 'https://github.com' : u.origin;
  } catch {
    return 'https://github.com';
  }
}

async function fetchAccount(a) {
  const token = await loadSecret(ghSecret(a.id));
  if (!token) throw new Error('No token saved');
  const repoQ = a.repos.map((r) => `repo:${r}`).join(' ');
  const search = (q) =>
    gh(a.apiBase, token, `/search/issues?q=${encodeURIComponent(`is:pr is:open ${q} ${repoQ}`)}&sort=updated&per_page=50`);
  // Watched repos: exact open-PR count per repo (search total_count) and open issues (open_issues_count includes PRs).
  const repoStats = Promise.all(a.repos.map(async (repo) => {
    const [prs, info] = await Promise.allSettled([
      gh(a.apiBase, token, `/search/issues?q=${encodeURIComponent(`is:pr is:open repo:${repo}`)}&per_page=1`),
      gh(a.apiBase, token, `/repos/${repo}`),
    ]);
    const pr = prs.status === 'fulfilled' ? prs.value.total_count : null;
    const issues = info.status === 'fulfilled' && pr != null ? Math.max(0, info.value.open_issues_count - pr) : null;
    return { repo, prs: pr, issues };
  }));
  const [mine, review, stats] = await Promise.all([search('author:@me'), search('review-requested:@me'), repoStats]);
  return { mine: mine.items.map(mapItem), review: review.items.map(mapItem), repos: a.repos, repoStats: stats, webBase: webBase(a.apiBase) };
}

/**
 * Fetches, for every configured account: my open PRs, PRs awaiting my review, and all open PRs in the watched repos.
 * One account failing does not break the others. Result is cached in storage.
 */
export async function fetchSummary() {
  const { accounts } = (await getSettings()).github;
  const results = await Promise.all(accounts.map(async (a) => {
    try {
      return { id: a.id, name: a.name, ...(await fetchAccount(a)) };
    } catch (e) {
      return { id: a.id, name: a.name, error: e.message, mine: [], review: [], repos: [], repoStats: [], webBase: '' };
    }
  }));
  const data = { at: Date.now(), accounts: results };
  await set('cache:github', data);
  return data;
}

export async function cachedSummary() {
  const c = await get('cache:github');
  return c?.accounts ? c : null; // ignore the old single-account cache shape
}
