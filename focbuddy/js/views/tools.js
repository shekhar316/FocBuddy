import { h, clear, copy, toast } from '../lib/dom.js';
import { icon, iconBtn, pageHeader } from '../lib/ui.js';
import { get, set, uid } from '../lib/store.js';

// ---------- helpers ----------
const enc = new TextEncoder();
const dec = new TextDecoder();
const toB64 = (s) => { let b = ''; enc.encode(s).forEach((c) => { b += String.fromCharCode(c); }); return btoa(b); };
const fromB64 = (s) => {
  let t = s.trim().replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return dec.decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0)));
};
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = (alg) => async (s) => hex(await crypto.subtle.digest(alg, enc.encode(s)));
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);

function jwt(s) {
  const parts = s.trim().split('.');
  if (parts.length < 2) throw new Error('Not a JWT (expected header.payload.signature)');
  const header = JSON.parse(fromB64(parts[0]));
  const payload = JSON.parse(fromB64(parts[1]));
  const times = ['exp', 'iat', 'nbf'].filter((k) => typeof payload[k] === 'number')
    .map((k) => `${k}: ${new Date(payload[k] * 1000).toISOString()}${k === 'exp' ? (payload[k] * 1000 < Date.now() ? '  (EXPIRED)' : '  (valid)') : ''}`);
  return `HEADER\n${JSON.stringify(header, null, 2)}\n\nPAYLOAD\n${JSON.stringify(payload, null, 2)}${times.length ? `\n\n${times.join('\n')}` : ''}`;
}

function timestamp(s) {
  s = s.trim();
  if (!s) return `now: ${Date.now()} ms | ${Math.floor(Date.now() / 1000)} s | ${new Date().toISOString()}`;
  let d;
  if (/^-?\d+(\.\d+)?$/.test(s)) { const n = Number(s); d = new Date(Math.abs(n) < 1e11 ? n * 1000 : n); }
  else d = new Date(s);
  if (isNaN(d)) throw new Error('Unrecognised date / timestamp');
  return `ISO:    ${d.toISOString()}\nLocal:  ${d.toString()}\nEpoch s:  ${Math.floor(d / 1000)}\nEpoch ms: ${d.getTime()}`;
}

function k8sSecret(s) {
  const out = [];
  for (const line of s.split('\n')) {
    const m = line.match(/^\s*([\w.\-]+):\s*([A-Za-z0-9+/=]{4,})\s*$/);
    if (m) { try { out.push(`${m[1]}: ${fromB64(m[2])}`); } catch { /* skip non-base64 line */ } }
  }
  if (!out.length) throw new Error('No base64 "key: value" lines found');
  return out.join('\n');
}

function ioTool({ placeholder, actions, input = '' }) {
  const inp = h('textarea', { class: 'mono', placeholder, spellcheck: 'false', value: input });
  const out = h('textarea', { class: 'mono', placeholder: 'Output', readOnly: true });
  const err = h('div', { class: 'err' });
  const run = async (fn) => {
    err.textContent = '';
    try { out.value = await fn(inp.value); } catch (e) { err.textContent = e.message; }
  };
  return h('div', { class: 'io' },
    h('div', { class: 'row' }, actions.map((a) => h('button', { class: 'btn', onclick: () => run(a.fn) }, a.label)),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => { inp.value = out.value; } }, 'Use output as input'),
      h('button', { class: 'btn', onclick: () => copy(out.value) }, icon('copy', 14), 'Copy output')),
    h('div', { class: 'split' }, inp, out), err);
}

function regexTool() {
  const pat = h('input', { class: 'grow mono', placeholder: '(\\w+)@(\\w+)\\.com', spellcheck: 'false' });
  const flags = h('input', { class: 'mono', value: 'g', style: { width: '70px' }, title: 'flags' });
  const text = h('textarea', { class: 'mono', placeholder: 'Test text…', spellcheck: 'false' });
  const res = h('div', { class: 'regex-res' });
  const run = () => {
    clear(res);
    if (!pat.value) return;
    try {
      const f = flags.value.includes('g') ? flags.value : `${flags.value}g`;
      const ms = [...text.value.matchAll(new RegExp(pat.value, f))];
      res.append(h('div', { class: 'muted' }, `${ms.length} match${ms.length === 1 ? '' : 'es'}`));
      ms.slice(0, 200).forEach((m, i) => res.append(h('div', { class: 'match' },
        h('b', {}, `#${i + 1} @${m.index}: `), h('code', {}, m[0]),
        m.length > 1 ? h('div', { class: 'muted small' }, m.slice(1).map((g, j) => `$${j + 1}=${g}`).join('   ')) : null)));
    } catch (e) { res.append(h('div', { class: 'err' }, e.message)); }
  };
  [pat, flags, text].forEach((e) => e.addEventListener('input', run));
  return h('div', { class: 'io' }, h('div', { class: 'row' }, h('span', {}, '/'), pat, h('span', {}, '/'), flags), text, res);
}

const CHEATS = {
  kubectl: [
    ['kubectl get pods -A -o wide', 'List all pods in all namespaces'],
    ['kubectl describe pod <pod>', 'Pod details & events'],
    ['kubectl logs -f <pod> -c <container> --tail=200', 'Stream logs'],
    ['kubectl logs <pod> --previous', 'Logs of the crashed container'],
    ['kubectl exec -it <pod> -- sh', 'Shell into a pod'],
    ['kubectl port-forward svc/<svc> 8080:80', 'Forward local port to service'],
    ['kubectl apply -f deploy.yaml', 'Apply manifest'],
    ['kubectl rollout restart deploy/<name>', 'Restart a deployment'],
    ['kubectl rollout undo deploy/<name>', 'Roll back a deployment'],
    ['kubectl rollout status deploy/<name>', 'Wait for rollout'],
    ['kubectl scale deploy/<name> --replicas=3', 'Scale'],
    ['kubectl get events --sort-by=.lastTimestamp', 'Recent cluster events'],
    ['kubectl top pods', 'CPU / memory usage'],
    ['kubectl config get-contexts', 'List contexts'],
    ['kubectl config use-context <ctx>', 'Switch context'],
    ['kubectl config set-context --current --namespace=<ns>', 'Set default namespace'],
    ['kubectl get secret <name> -o jsonpath="{.data.<key>}" | base64 -d', 'Read a secret value'],
    ['kubectl delete pod <pod> --grace-period=0 --force', 'Force delete a pod'],
    ['kubectl auth can-i create pods', 'Check RBAC permission'],
  ],
  docker: [
    ['docker ps -a', 'List containers'],
    ['docker logs -f --tail 100 <c>', 'Follow container logs'],
    ['docker exec -it <c> sh', 'Shell into container'],
    ['docker build -t name:tag .', 'Build image'],
    ['docker run --rm -it -p 8080:8080 name:tag', 'Run & publish port'],
    ['docker compose up -d --build', 'Compose up (rebuild)'],
    ['docker compose logs -f <svc>', 'Compose logs'],
    ['docker compose down -v', 'Compose down incl. volumes'],
    ['docker system prune -af --volumes', 'Free disk space (destructive)'],
    ['docker image ls --format "{{.Repository}}:{{.Tag}} {{.Size}}"', 'Images with sizes'],
    ['docker stats --no-stream', 'Resource usage snapshot'],
    ['docker inspect <c> | jq ".[0].NetworkSettings"', 'Inspect networking'],
    ['docker buildx build --platform linux/amd64,linux/arm64 -t name:tag --push .', 'Multi-arch build'],
  ],
  'quarkus / maven': [
    ['./mvnw quarkus:dev', 'Dev mode (live reload)'],
    ['./mvnw clean package -DskipTests', 'Build jar without tests'],
    ['./mvnw package -Dnative -Dquarkus.native.container-build=true', 'Native build in container'],
    ['./mvnw quarkus:add-extension -Dextensions="rest-jackson"', 'Add extension'],
    ['./mvnw test -Dtest=MyTest#method', 'Run a single test'],
    ['./mvnw dependency:tree', 'Dependency tree'],
    ['./mvnw versions:display-dependency-updates', 'Check dependency updates'],
    ['quarkus dev', 'Quarkus CLI dev mode'],
    ['quarkus build --native', 'Quarkus CLI native build'],
    ['quarkus image build docker', 'Build container image'],
    ['curl localhost:8080/q/health', 'Health endpoint'],
    ['curl localhost:8080/q/metrics', 'Metrics endpoint'],
    ['open http://localhost:8080/q/dev-ui', 'Dev UI'],
  ],
  'java / jvm': [
    ['jcmd <pid> Thread.print', 'Thread dump'],
    ['jcmd <pid> GC.heap_info', 'Heap info'],
    ['jmap -dump:live,format=b,file=heap.hprof <pid>', 'Heap dump'],
    ['jps -lv', 'List JVMs'],
    ['java -XX:+UseG1GC -Xmx512m -jar app.jar', 'Run with G1 and heap limit'],
    ['/usr/libexec/java_home -V', 'List JDKs (macOS)'],
    ['sdk use java 21.0.2-tem', 'SDKMAN switch JDK'],
  ],
  'node / react': [
    ['npm ls --depth=0', 'Top-level dependencies'],
    ['npm outdated', 'Outdated packages'],
    ['npx npkill', 'Clean node_modules folders'],
    ['lsof -i :3000', 'What is using port 3000'],
    ['rm -rf node_modules package-lock.json && npm i', 'Clean reinstall'],
    ['npx vite --host', 'Vite dev server on LAN'],
  ],
  git: [
    ['git log --oneline --graph --decorate -20', 'Compact log graph'],
    ['git switch -c feature/x', 'New branch'],
    ['git commit --amend --no-edit', 'Amend last commit'],
    ['git rebase -i HEAD~5', 'Interactive rebase'],
    ['git stash push -m "msg" && git stash pop', 'Stash / pop'],
    ['git reflog', 'Recover lost commits'],
    ['git restore --staged <file>', 'Unstage a file'],
    ['git branch --merged | grep -v main | xargs git branch -d', 'Delete merged branches'],
    ['git push --force-with-lease', 'Safer force push'],
    ['git cherry-pick <sha>', 'Cherry-pick'],
    ['gh pr create --fill', 'Create PR via GitHub CLI'],
    ['gh pr checkout <n>', 'Checkout a PR'],
    ['gh pr list --author @me', 'My PRs'],
  ],
};

function cheatTool() {
  let custom = []; // [{id, cat, cmd, desc}] persisted under 'customCheats'
  let userCats = []; // categories created by the user (kept even when empty), under 'customCheatCats'
  const allCats = () => [...new Set([...Object.keys(CHEATS), ...userCats, ...custom.map((x) => x.cat)])];
  const q = h('input', { class: 'add-input', placeholder: 'Filter commands… (click a row to copy)' });
  const list = h('div', { class: 'cheats' });
  const cat = h('select', { title: 'Category' });
  const refreshCats = (pick = cat.value) => {
    clear(cat).append(...allCats().map((c) => h('option', { value: c }, c)));
    if (allCats().includes(pick)) cat.value = pick;
  };
  const saveAll = () => Promise.all([set('customCheats', custom), set('customCheatCats', userCats)]);
  const draw = () => {
    clear(list);
    const f = q.value.toLowerCase();
    const groups = {};
    for (const [c, rows] of Object.entries(CHEATS)) groups[c] = rows.map(([cmd, d]) => ({ c: cmd, d }));
    for (const c of userCats) groups[c] ||= [];
    for (const x of custom) (groups[x.cat] ||= []).push({ c: x.cmd, d: x.desc, id: x.id });
    for (const [name, rows] of Object.entries(groups)) {
      const shown = rows.filter(({ c, d }) => !f || `${name} ${c} ${d}`.toLowerCase().includes(f));
      if (!shown.length && f) continue;
      list.append(h('div', { class: 'gh-repo cheat-head' }, name, h('span', { class: 'grow' }),
        name in CHEATS ? null : iconBtn('trash', 'Delete category', async () => {
          const n = custom.filter((x) => x.cat === name).length;
          if (!confirm(`Delete category "${name}"${n ? ` and its ${n} command${n === 1 ? '' : 's'}` : ''}?`)) return;
          userCats = userCats.filter((c) => c !== name);
          custom = custom.filter((x) => x.cat !== name);
          await saveAll();
          refreshCats();
          draw();
        }, 'danger-hover')));
      if (!shown.length) list.append(h('div', { class: 'muted small cheat-empty' }, 'No commands yet — add one above.'));
      shown.forEach(({ c, d, id }) => list.append(h('div', { class: 'cheat', onclick: () => copy(c) },
        h('code', {}, c), h('span', { class: 'muted' }, d),
        id ? iconBtn('trash', 'Delete custom entry', async (e) => {
          e.stopPropagation();
          custom = custom.filter((x) => x.id !== id);
          await saveAll();
          refreshCats();
          draw();
        }, 'danger-hover') : null)));
    }
  };
  const cmd = h('input', { placeholder: 'Command / snippet' });
  const desc = h('input', { placeholder: 'Description (optional)' });
  const add = async () => {
    if (!cat.value || !cmd.value.trim()) return toast('Category and command are required', 'err');
    custom.push({ id: uid(), cat: cat.value, cmd: cmd.value.trim(), desc: desc.value.trim() });
    await saveAll();
    cmd.value = desc.value = '';
    draw();
  };
  [cmd, desc].forEach((e) => e.addEventListener('keydown', (ev) => ev.key === 'Enter' && add()));

  const newName = h('input', { placeholder: 'New category name (e.g. helm, terraform)' });
  const newRow = h('div', { class: 'row', hidden: true });
  const closeNew = () => { newRow.hidden = true; newName.value = ''; };
  const create = async () => {
    const name = newName.value.trim();
    if (!name) return;
    const existing = allCats().find((c) => c.toLowerCase() === name.toLowerCase());
    if (existing) { toast(`Category "${existing}" already exists`); refreshCats(existing); }
    else { userCats.push(name); await saveAll(); refreshCats(name); draw(); }
    closeNew();
    cmd.focus();
  };
  newName.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') create(); else if (ev.key === 'Escape') closeNew(); });
  newRow.append(newName,
    h('button', { class: 'btn primary sm', onclick: create }, 'Create category'),
    h('button', { class: 'btn sm', onclick: closeNew }, 'Cancel'));

  q.addEventListener('input', draw);
  refreshCats();
  draw();
  Promise.all([get('customCheats', []), get('customCheatCats', [])]).then(([c, u]) => { custom = c; userCats = u; refreshCats(); draw(); });
  return h('div', {}, q,
    h('div', { class: 'row' }, cat,
      h('button', { class: 'btn sm', title: 'Create your own category', onclick: () => { newRow.hidden = false; newName.focus(); } }, icon('plus', 14), 'New category'),
      cmd, desc, h('button', { class: 'btn primary sm', onclick: add }, icon('plus', 14), 'Add command')),
    newRow, list);
}

// ---------- YAML (js-yaml, loaded on first use) ----------
let yamlLib;
const yamlFn = (fn) => async (s) => {
  if (!s.trim()) throw new Error('Paste some YAML first');
  yamlLib ??= await import('../vendor/js-yaml.mjs');
  try { return fn(yamlLib, s); } catch (e) {
    throw e.mark ? new Error(`Line ${e.mark.line + 1}, column ${e.mark.column + 1}: ${e.reason}\n\n${e.mark.snippet || ''}`) : e;
  }
};
const dumpDocs = (y, docs, opts = {}) => docs.map((d) => y.dump(d, { indent: 2, lineWidth: -1, noRefs: true, ...opts })).join('---\n');

// ---------- Text compare ----------
function diffLines(a, b, key) {
  const A = a.split('\n'), B = b.split('\n');
  const ka = A.map(key), kb = B.map(key);
  let s = 0;
  while (s < A.length && s < B.length && ka[s] === kb[s]) s++;
  let ea = A.length, eb = B.length;
  while (ea > s && eb > s && ka[ea - 1] === kb[eb - 1]) { ea--; eb--; }
  const n = ea - s, m = eb - s;
  if (n * m > 16e6) return null;
  // LCS table over the differing middle section
  const w = m + 1, t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    t[i * w + j] = ka[s + i] === kb[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  }
  const ops = [];
  for (let i = 0; i < s; i++) ops.push({ t: 'same', text: A[i], a: i + 1, b: i + 1 });
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && ka[s + i] === kb[s + j]) { ops.push({ t: 'same', text: A[s + i], a: s + i + 1, b: s + j + 1 }); i++; j++; }
    else if (i < n && (j === m || t[(i + 1) * w + j] >= t[i * w + j + 1])) { ops.push({ t: 'del', text: A[s + i], a: s + i + 1 }); i++; }
    else { ops.push({ t: 'add', text: B[s + j], b: s + j + 1 }); j++; }
  }
  for (let k = ea; k < A.length; k++) ops.push({ t: 'same', text: A[k], a: k + 1, b: eb + (k - ea) + 1 });
  return ops;
}

function compareTool() {
  const left = h('textarea', { class: 'mono', placeholder: 'Original text…', spellcheck: 'false' });
  const right = h('textarea', { class: 'mono', placeholder: 'Changed text…', spellcheck: 'false' });
  const ws = h('input', { type: 'checkbox', class: 'check' });
  const cs = h('input', { type: 'checkbox', class: 'check' });
  const out = h('div', {});
  const run = () => {
    clear(out);
    if (!left.value && !right.value) return;
    const key = (l) => { let k = l; if (ws.checked) k = k.replace(/\s+/g, ' ').trim(); if (cs.checked) k = k.toLowerCase(); return k; };
    const ops = diffLines(left.value, right.value, key);
    if (!ops) { out.append(h('div', { class: 'err' }, 'Inputs are too large to compare line by line.')); return; }
    const add = ops.filter((o) => o.t === 'add').length, del = ops.filter((o) => o.t === 'del').length;
    out.append(
      h('div', { class: 'diff-sum' }, add || del
        ? [h('span', { class: 'diff-add-n' }, `+${add} added`), h('span', { class: 'diff-del-n' }, `−${del} removed`), h('span', { class: 'muted' }, `${ops.length - add - del} unchanged`)]
        : h('span', { class: 'chip accent' }, '✓ Texts are identical')),
      h('div', { class: 'diff mono' }, ops.map((o) => h('div', { class: `diff-row ${o.t}` },
        h('span', { class: 'ln' }, o.a ?? ''), h('span', { class: 'ln' }, o.b ?? ''),
        h('span', { class: 'sg' }, o.t === 'add' ? '+' : o.t === 'del' ? '−' : ''), h('span', { class: 'tx' }, o.text || ' ')))));
  };
  [left, right, ws, cs].forEach((e) => e.addEventListener('input', run));
  return h('div', { class: 'io' },
    h('div', { class: 'row' },
      h('label', { class: 'check-label' }, ws, 'Ignore whitespace'), h('label', { class: 'check-label' }, cs, 'Ignore case'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => { [left.value, right.value] = [right.value, left.value]; run(); } }, 'Swap'),
      h('button', { class: 'btn', onclick: () => { left.value = ''; right.value = ''; run(); } }, 'Clear')),
    h('div', { class: 'split' }, left, right), out);
}

// ---------- Word & character count ----------
function countTool() {
  const inp = h('textarea', { class: 'mono', placeholder: 'Type or paste text…', spellcheck: 'false' });
  const grid = h('div', { class: 'stat-grid' });
  const run = () => {
    const s = inp.value, t = s.trim();
    const words = t ? t.split(/\s+/).length : 0;
    const stats = [
      ['Characters', [...s].length], ['Without spaces', [...s.replace(/\s/g, '')].length], ['Words', words],
      ['Lines', s ? s.split('\n').length : 0], ['Sentences', s.split(/[.!?]+(?:\s|$)/).filter((x) => x.trim()).length],
      ['Paragraphs', s.split(/\n\s*\n/).filter((x) => x.trim()).length], ['Bytes (UTF-8)', enc.encode(s).length],
      ['Reading time', words ? `${Math.max(1, Math.ceil(words / 200))} min` : '0 min'],
    ];
    clear(grid).append(...stats.map(([k, v]) => h('div', { class: 'stat' }, h('b', {}, typeof v === 'number' ? v.toLocaleString() : v), h('span', { class: 'muted small' }, k))));
  };
  inp.addEventListener('input', run);
  run();
  return h('div', { class: 'io' }, grid, inp);
}

const TOOLS = [
  ['JSON', () => ioTool({ placeholder: 'Paste JSON…', actions: [
    { label: 'Format', fn: (s) => JSON.stringify(JSON.parse(s), null, 2) },
    { label: 'Minify', fn: (s) => JSON.stringify(JSON.parse(s)) },
    { label: 'Sort keys', fn: (s) => JSON.stringify(sortKeys(JSON.parse(s)), null, 2) },
    { label: 'Validate', fn: (s) => { JSON.parse(s); return '✅ Valid JSON'; } },
  ] })],
  ['YAML', () => ioTool({ placeholder: 'Paste YAML… (Format re-serialises the document, so comments are dropped)', actions: [
    { label: 'Format', fn: yamlFn((y, s) => dumpDocs(y, y.loadAll(s))) },
    { label: 'Validate', fn: yamlFn((y, s) => { const n = y.loadAll(s).length; return `✅ Valid YAML (${n} document${n === 1 ? '' : 's'})`; }) },
    { label: 'Sort keys', fn: yamlFn((y, s) => dumpDocs(y, y.loadAll(s), { sortKeys: true })) },
    { label: 'YAML → JSON', fn: yamlFn((y, s) => { const d = y.loadAll(s); return JSON.stringify(d.length === 1 ? d[0] : d, null, 2); }) },
    { label: 'JSON → YAML', fn: yamlFn((y, s) => y.dump(JSON.parse(s), { indent: 2, lineWidth: -1, noRefs: true })) },
  ] })],
  ['Base64', () => ioTool({ placeholder: 'Text or base64…', actions: [
    { label: 'Encode', fn: toB64 },
    { label: 'Decode', fn: fromB64 },
    { label: 'K8s Secret YAML → decode', fn: k8sSecret },
  ] })],
  ['URL', () => ioTool({ placeholder: 'Text or URL…', actions: [
    { label: 'Encode', fn: encodeURIComponent },
    { label: 'Decode', fn: decodeURIComponent },
    { label: 'Parse URL', fn: (s) => {
      const u = new URL(s.trim());
      return JSON.stringify({ protocol: u.protocol, host: u.host, path: u.pathname, hash: u.hash, query: Object.fromEntries(u.searchParams) }, null, 2);
    } },
  ] })],
  ['JWT', () => ioTool({ placeholder: 'Paste a JWT (decoded locally, never sent anywhere)…', actions: [{ label: 'Decode', fn: jwt }] })],
  ['Hash', () => ioTool({ placeholder: 'Text to hash…', actions: ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].map((a) => ({ label: a, fn: sha(a) })) })],
  ['UUID', () => ioTool({ placeholder: 'How many? (default 5)', input: '5', actions: [
    { label: 'UUID v4', fn: (s) => Array.from({ length: Math.min(+s || 5, 500) }, () => crypto.randomUUID()).join('\n') },
    { label: 'Random hex (32 bytes)', fn: (s) => Array.from({ length: Math.min(+s || 5, 500) }, () => hex(crypto.getRandomValues(new Uint8Array(32)))).join('\n') },
  ] })],
  ['Timestamp', () => ioTool({ placeholder: 'Epoch (s/ms) or date string; empty = now', actions: [{ label: 'Convert', fn: timestamp }] })],
  ['Regex', regexTool],
  ['Compare', compareTool],
  ['Word count', countTool],
  ['Cheat sheets', cheatTool],
];

export async function render(root) {
  const pane = h('div', { class: 'tool-pane' });
  const bar = h('div', { class: 'seg tool-bar' });
  const show = (i) => {
    [...bar.children].forEach((b, j) => b.classList.toggle('active', i === j));
    clear(pane).append(TOOLS[i][1]());
  };
  TOOLS.forEach(([name], i) => bar.append(h('button', { class: 'seg-btn', onclick: () => show(i) }, name)));
  root.append(pageHeader('Dev Tools', 'Everything runs locally in your browser — nothing is uploaded.'), h('div', { class: 'card' }, bar, pane));
  show(0);
}
