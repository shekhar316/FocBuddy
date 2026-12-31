import { h, clear, copy, toast, debounce } from '../lib/dom.js';
import { get, set, uid, ensureHostPermission } from '../lib/store.js';
import { icon, iconBtn, modal } from '../lib/ui.js';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

// Legacy requests stored headers as "Name: value" lines.
function parseHeaders(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const l = line.trim();
    if (!l || l.startsWith('#')) continue;
    const i = l.indexOf(':');
    if (i > 0) out.push({ k: l.slice(0, i).trim(), v: l.slice(i + 1).trim(), on: true });
  }
  return out;
}

// Variables are stored as "KEY=value" lines (disabled ones as "# KEY=value").
const parseEnvRows = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean).flatMap((l) => {
  const on = !l.startsWith('#');
  const s = on ? l : l.replace(/^#\s*/, '');
  const i = s.indexOf('=');
  return i > 0 ? [{ k: s.slice(0, i).trim(), v: s.slice(i + 1).trim(), on }] : [];
});
const envToText = (rows) => rows.filter((r) => r.k.trim()).map((r) => `${r.on ? '' : '# '}${r.k.trim()}=${r.v}`).join('\n');

const shq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const looksJson = (s) => /^\s*[[{]/.test(s);
const live = (rows) => rows.filter((r) => r.on && r.k.trim());

function parseHttpieCollection(json) {
  const entry = json.entry;
  const colName = (entry.name || '').trim() || 'Imported Collection';
  const parseAuth = (a) => {
    const src = !a || a.type === 'inherited' ? entry.auth : a;
    if (src?.type === 'bearer') return { type: 'bearer', token: src.credentials?.token || src.token || '', user: '', pass: '' };
    if (src?.type === 'basic') return { type: 'basic', token: '', user: src.credentials?.username || src.username || '', pass: src.credentials?.password || src.password || '' };
    return { type: 'none', token: '', user: '', pass: '' };
  };
  const requests = (entry.requests || []).map((req) => {
    const m = String(req.method || 'GET').toUpperCase();
    const method = METHODS.includes(m) ? m : 'GET';
    const url = req.url || '';
    const params = Array.isArray(req.queryParams)
      ? req.queryParams.map((q) => ({ k: q.name || '', v: q.value || '', on: q.enabled !== false }))
      : [];
    const headers = Array.isArray(req.headers)
      ? req.headers.map((hd) => ({ k: hd.name || '', v: hd.value || '', on: hd.enabled !== false }))
      : [];
    let body = '';
    let bodyType = 'none';
    if (req.body?.type === 'text' && req.body.text?.value) {
      body = req.body.text.value;
      bodyType = req.body.text.format?.includes('json') || looksJson(body) ? 'json' : 'text';
    } else if (req.body?.type === 'form' && Array.isArray(req.body.form?.fields) && req.body.form.fields.length) {
      body = req.body.form.fields.filter((f) => f.enabled !== false).map((f) => `${encodeURIComponent(f.name || '')}=${encodeURIComponent(f.value || '')}`).join('&');
      bodyType = body ? 'text' : 'none';
    } else if (req.body?.type === 'graphql' && req.body.graphql?.query) {
      body = JSON.stringify({ query: req.body.graphql.query, variables: req.body.graphql.variables || undefined }, null, 2);
      bodyType = 'json';
    }
    return {
      id: uid(),
      name: req.name || `${method} ${url}`,
      method, url, params, headers, bodyType, body,
      auth: parseAuth(req.auth),
    };
  });
  return { name: colName, requests, variables: [] };
}

function parseCollectionImport(json) {
  if (json?.meta?.format === 'httpie' && json.entry) return parseHttpieCollection(json);
  if (!json || !Array.isArray(json.item)) throw new Error('Expected a Postman (v2.0/v2.1) or HTTPie collection JSON');
  const colName = (json.info?.name || '').trim() || 'Imported Collection';
  const attr = (arr, key) => (Array.isArray(arr) ? arr.find((x) => x.key === key)?.value || '' : '');
  const parseAuth = (a) => {
    if (a?.type === 'bearer') return { type: 'bearer', token: attr(a.bearer, 'token'), user: '', pass: '' };
    if (a?.type === 'basic') return { type: 'basic', token: '', user: attr(a.basic, 'username'), pass: attr(a.basic, 'password') };
    return { type: 'none', token: '', user: '', pass: '' };
  };
  const requests = [];
  function walk(items, prefix = '') {
    for (const it of items) {
      if (Array.isArray(it.item)) { walk(it.item, prefix ? `${prefix} / ${it.name}` : it.name); continue; }
      if (!it.request) continue;
      const req = typeof it.request === 'string' ? { method: 'GET', url: it.request } : it.request;
      const m = String(req.method || 'GET').toUpperCase();
      const method = METHODS.includes(m) ? m : 'GET';
      let url = '';
      let params = [];
      if (typeof req.url === 'string') {
        url = req.url;
      } else if (req.url && typeof req.url === 'object') {
        const raw = req.url.raw || '';
        if (Array.isArray(req.url.query) && req.url.query.length) {
          params = req.url.query.map((q) => ({ k: q.key || '', v: q.value || '', on: !q.disabled }));
          url = raw ? raw.split('?')[0] : '';
        } else {
          url = raw;
        }
        if (!url && (req.url.host || req.url.path)) {
          const proto = req.url.protocol ? `${req.url.protocol}://` : 'https://';
          const host = Array.isArray(req.url.host) ? req.url.host.join('.') : (req.url.host || '');
          const path = Array.isArray(req.url.path) ? req.url.path.join('/') : (req.url.path || '');
          url = `${proto}${host}${path ? `/${path.replace(/^\/+/, '')}` : ''}`;
        }
      }
      const headers = Array.isArray(req.header)
        ? req.header.map((hd) => ({ k: hd.key || '', v: hd.value || '', on: !hd.disabled }))
        : [];
      let body = '';
      let bodyType = 'none';
      if (req.body?.mode === 'raw') {
        body = req.body.raw || '';
        bodyType = req.body.options?.raw?.language === 'json' || looksJson(body) ? 'json' : 'text';
      } else if (req.body?.mode === 'urlencoded' && Array.isArray(req.body.urlencoded)) {
        body = req.body.urlencoded.filter((x) => !x.disabled).map((x) => `${encodeURIComponent(x.key || '')}=${encodeURIComponent(x.value || '')}`).join('&');
        bodyType = body ? 'text' : 'none';
      }
      const name = prefix ? `${prefix} / ${it.name || url}` : (it.name || `${method} ${url}`);
      requests.push({ id: uid(), name, method, url, params, headers, bodyType, body, auth: parseAuth(req.auth || json.auth) });
    }
  }
  walk(json.item);
  const variables = Array.isArray(json.variable)
    ? json.variable.filter((v) => v.key).map((v) => ({ k: String(v.key), v: String(v.value ?? ''), on: !v.disabled }))
    : [];
  return { name: colName, requests, variables };
}

/** Lightweight JSON syntax highlighting (DOM nodes only, no innerHTML). */
function highlight(text) {
  const frag = document.createDocumentFragment();
  if (text.length > 200000) { frag.append(text); return frag; }
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    const cls = m[1] ? (m[2] ? 'j-key' : 'j-str') : m[3] ? 'j-lit' : 'j-num';
    frag.append(h('span', { class: cls }, m[1] || m[0]));
    if (m[2]) frag.append(m[2]);
    last = re.lastIndex;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

/** Postman-style key/value table with enable checkboxes and an always-present blank last row. */
function kvEditor(onChange, ph = ['Key', 'Value'], cls = '') {
  const el = h('div', { class: `kv ${cls}`.trim() });
  let rows = [];
  const blank = () => ({ k: '', v: '', on: true });

  function rowEl(r) {
    const row = h('div', { class: 'kv-row' + (r.on ? '' : ' off') });
    row.append(
      h('input', { type: 'checkbox', checked: r.on, onchange: (e) => { r.on = e.target.checked; row.classList.toggle('off', !r.on); onChange(); } }),
      h('input', { value: r.k, placeholder: ph[0], spellcheck: 'false', oninput: (e) => { r.k = e.target.value; grow(r); onChange(); } }),
      h('input', { value: r.v, placeholder: ph[1], spellcheck: 'false', oninput: (e) => { r.v = e.target.value; grow(r); onChange(); } }),
      iconBtn('x', 'Remove', () => { rows.splice(rows.indexOf(r), 1); if (!rows.length) rows.push(blank()); draw(); onChange(); }));
    return row;
  }
  function grow(r) {
    if (r === rows[rows.length - 1] && (r.k || r.v)) { const b = blank(); rows.push(b); el.append(rowEl(b)); }
  }
  function draw() {
    clear(el);
    el.append(h('div', { class: 'kv-head' }, h('span'), h('span', {}, ph[0]), h('span', {}, ph[1]), h('span')));
    rows.forEach((r) => el.append(rowEl(r)));
  }
  return {
    el,
    get: () => rows.filter((r) => r.k.trim() || r.v).map((r) => ({ ...r })),
    set(list) { rows = (list || []).map((r) => ({ k: r.k, v: r.v, on: r.on !== false })); rows.push(blank()); draw(); },
    count: () => live(rows).length,
    focusLast: () => el.querySelector('.kv-row:last-child input:nth-child(2)')?.focus(),
  };
}

export async function render(root) {
  let cols = await get('collections', []);
  let history = await get('reqHistory', []);
  const cur = { id: null, name: '' };
  let side = 'collections';

  // ---------- request builder ----------
  const method = h('select', { class: 'method', onchange: () => { paintMethod(); paintTitle(); } }, METHODS.map((m) => h('option', { value: m }, m)));
  const url = h('input', { class: 'url-input', placeholder: 'Enter request URL — supports {{VAR}}', spellcheck: 'false' });
  const sendBtn = h('button', { class: 'btn primary send', onclick: send }, icon('play', 13), 'Send');
  const title = h('div', { class: 'pm-name' });

  const params = kvEditor(() => paintCounts(), ['Query parameter', 'Value']);
  const headers = kvEditor(() => paintCounts(), ['Header', 'Value']);
  const bodyType = h('select', { class: 'sel-sm', onchange: () => paintBody() },
    [['none', 'None'], ['json', 'JSON'], ['text', 'Text']].map(([v, l]) => h('option', { value: v }, l)));
  const body = h('textarea', { class: 'mono code-area', rows: 10, placeholder: '{ "json": true }', spellcheck: 'false' });
  const beautify = h('button', { class: 'btn sm', onclick: () => {
    try { body.value = JSON.stringify(JSON.parse(body.value), null, 2); } catch { toast('Body is not valid JSON', 'err'); }
  } }, icon('braces', 13), 'Beautify');
  const bodyBar = h('div', { class: 'row pane-bar' }, h('span', { class: 'muted small' }, 'Content'), bodyType, h('span', { class: 'grow' }), beautify);
  const authType = h('select', { class: 'sel-sm', onchange: () => paintAuth() },
    [['none', 'No auth'], ['bearer', 'Bearer token'], ['basic', 'Basic auth']].map(([v, l]) => h('option', { value: v }, l)));
  const token = h('input', { placeholder: 'Token  ({{TOKEN}} works)', spellcheck: 'false' });
  const user = h('input', { placeholder: 'Username', spellcheck: 'false' });
  const pass = h('input', { type: 'password', placeholder: 'Password', autocomplete: 'off' });
  const authFields = h('div', { class: 'form auth-form' });

  const panes = {
    params: params.el,
    headers: headers.el,
    body: h('div', {}, bodyBar, body),
    auth: h('div', {}, h('div', { class: 'row pane-bar' }, h('span', { class: 'muted small' }, 'Type'), authType), authFields),
  };
  const tabBtns = {};
  let reqTab = 'params';
  const reqTabs = h('div', { class: 'tabs' }, [['params', 'Params'], ['headers', 'Headers'], ['body', 'Body'], ['auth', 'Auth']].map(([k, l]) =>
    (tabBtns[k] = h('button', { class: 'tab', onclick: () => { reqTab = k; paintTabs(); } }, l))));

  function paintTabs() {
    for (const [k, el] of Object.entries(panes)) el.hidden = k !== reqTab;
    for (const [k, b] of Object.entries(tabBtns)) b.classList.toggle('active', k === reqTab);
  }
  function paintCounts() {
    const badge = (n) => (n ? [' ', h('span', { class: 'badge' }, n)] : []);
    tabBtns.params.replaceChildren('Params', ...badge(params.count()));
    tabBtns.headers.replaceChildren('Headers', ...badge(headers.count()));
    tabBtns.body.replaceChildren('Body', ...(bodyType.value !== 'none' ? [h('i', { class: 'tab-dot' })] : []));
    tabBtns.auth.replaceChildren('Auth', ...(authType.value !== 'none' ? [h('i', { class: 'tab-dot' })] : []));
  }
  function paintMethod() { method.dataset.m = method.value; }
  function paintBody() { body.hidden = bodyType.value === 'none'; beautify.hidden = bodyType.value !== 'json'; paintCounts(); }
  function paintAuth() {
    clear(authFields);
    if (authType.value === 'bearer') authFields.append(h('label', { class: 'field' }, h('span', {}, 'Token'), token));
    if (authType.value === 'basic') authFields.append(h('label', { class: 'field' }, h('span', {}, 'Username'), user), h('label', { class: 'field' }, h('span', {}, 'Password'), pass));
    if (authType.value === 'none') authFields.append(h('div', { class: 'muted small' }, 'This request does not use any authorization.'));
    paintCounts();
  }
  function paintTitle() {
    clear(title);
    title.append(h('span', { class: `m m-${method.value}` }, method.value), h('b', {}, cur.name || 'Untitled request'));
    if (cur.id) title.append(h('span', { class: 'chip accent' }, 'Saved'));
  }

  // ---------- environments (each holds its own set of variables) ----------
  let envs = [{ id: 'default', name: 'Default', text: '' }];
  let activeEnv = 'default';
  const curEnv = () => envs.find((e) => e.id === activeEnv) || envs[0];
  const persistEnvs = () => set('envs', { list: envs, active: activeEnv });
  const saveEnv = debounce(() => { curEnv().text = envToText(env.get()); persistEnvs(); }, 400);
  const env = kvEditor(saveEnv, ['Variable', 'Value'], 'kv-vars');
  env.set([]);
  (async () => {
    const saved = await get('envs', null);
    if (saved?.list?.length) { envs = saved.list; activeEnv = saved.active; } else envs[0].text = await get('envVars', '');
    env.set(parseEnvRows(curEnv().text));
    drawSide();
  })();
  function switchEnv(id) {
    curEnv().text = envToText(env.get());
    activeEnv = id;
    env.set(parseEnvRows(curEnv().text));
    persistEnvs();
    drawSide();
  }
  function interp(s) {
    const vars = Object.fromEntries(live(env.get()).map((r) => [r.k.trim(), r.v]));
    return s.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  }

  // ---------- form <-> request ----------
  const form = () => ({
    method: method.value, url: url.value.trim(), params: params.get(), headers: headers.get(),
    bodyType: bodyType.value, body: body.value, auth: { type: authType.value, token: token.value, user: user.value, pass: pass.value },
  });
  function load(r, name = '') {
    method.value = r.method || 'GET';
    url.value = r.url || '';
    params.set(r.params);
    headers.set(Array.isArray(r.headers) ? r.headers : parseHeaders(r.headers || ''));
    body.value = r.body || '';
    bodyType.value = r.bodyType || (r.body && r.body.trim() ? (looksJson(r.body) ? 'json' : 'text') : 'none');
    authType.value = r.auth?.type || 'none';
    token.value = r.auth?.token || '';
    user.value = r.auth?.user || '';
    pass.value = r.auth?.pass || '';
    cur.name = name;
    paintMethod(); paintBody(); paintAuth(); paintTitle();
  }

  function build() {
    const f = form();
    const hdrs = {};
    live(f.headers).forEach((r) => { hdrs[interp(r.k).trim()] = interp(r.v); });
    const has = (n) => Object.keys(hdrs).some((k) => k.toLowerCase() === n);
    let u = interp(f.url);
    const q = live(f.params).map((r) => `${encodeURIComponent(interp(r.k))}=${encodeURIComponent(interp(r.v))}`).join('&');
    if (q) u += (u.includes('?') ? '&' : '?') + q;
    if (f.auth.type === 'bearer' && f.auth.token && !has('authorization')) hdrs.Authorization = `Bearer ${interp(f.auth.token)}`;
    if (f.auth.type === 'basic' && !has('authorization')) hdrs.Authorization = `Basic ${btoa(unescape(encodeURIComponent(`${interp(f.auth.user)}:${interp(f.auth.pass)}`)))}`;
    const hasBody = f.bodyType !== 'none' && f.body.trim() && !['GET', 'HEAD'].includes(f.method);
    const payload = hasBody ? interp(f.body) : undefined;
    if (hasBody && !has('content-type') && (f.bodyType === 'json' || looksJson(payload))) hdrs['Content-Type'] = 'application/json';
    return { method: f.method, url: u, headers: hdrs, body: payload };
  }

  // ---------- response ----------
  const resStatus = h('div', { class: 'res-meta' });
  const resBody = h('pre', { class: 'res-body mono' });
  const resHeaders = h('pre', { class: 'res-body mono', hidden: true });
  const resEmpty = h('div', { class: 'res-empty' }, icon('play', 22), h('div', {}, 'Hit ', h('b', {}, 'Send'), ' to get a response'), h('small', { class: 'muted' }, 'Ctrl/⌘ + Enter'));
  let resTab = 'body';
  let lastText = '';
  let ctl = null;
  const resTabBtns = {
    body: h('button', { class: 'tab active', onclick: () => { resTab = 'body'; paintRes(); } }, 'Body'),
    headers: h('button', { class: 'tab', onclick: () => { resTab = 'headers'; paintRes(); } }, 'Headers'),
  };
  function paintRes() {
    const has = !!resStatus.childNodes.length;
    resEmpty.hidden = has;
    resBody.hidden = !has || resTab !== 'body';
    resHeaders.hidden = !has || resTab !== 'headers';
    for (const [k, b] of Object.entries(resTabBtns)) b.classList.toggle('active', k === resTab);
  }

  async function send() {
    if (ctl) { ctl.abort(); return; }
    const r = build();
    if (!/^https?:\/\//i.test(r.url)) { toast('URL must start with http:// or https://', 'err'); return; }
    ctl = new AbortController();
    sendBtn.replaceChildren(h('span', { class: 'spin' }), 'Cancel');
    sendBtn.classList.add('busy');
    clear(resStatus).append(h('span', { class: 'muted' }, 'Sending…'));
    resBody.textContent = '';
    resHeaders.textContent = '';
    paintRes();
    const t0 = performance.now();
    try {
      await ensureHostPermission(r.url);
      const res = await fetch(r.url, { method: r.method, headers: r.headers, body: r.body, signal: ctl.signal });
      const buf = await res.arrayBuffer();
      const ms = Math.round(performance.now() - t0);
      let text = new TextDecoder().decode(buf);
      let json = false;
      try { text = JSON.stringify(JSON.parse(text), null, 2); json = true; } catch { /* not JSON */ }
      lastText = text;
      const cls = res.status < 300 ? 'ok' : res.status < 400 ? 'warn' : 'bad';
      clear(resStatus).append(
        h('span', { class: `pill-status ${cls}` }, `${res.status} ${res.statusText}`),
        h('span', { class: 'stat' }, 'Time ', h('b', {}, `${ms} ms`)),
        h('span', { class: 'stat' }, 'Size ', h('b', {}, buf.byteLength < 1024 ? `${buf.byteLength} B` : `${(buf.byteLength / 1024).toFixed(1)} KB`)));
      clear(resBody).append(json ? highlight(text) : text);
      resHeaders.textContent = [...res.headers].map(([k, v]) => `${k}: ${v}`).join('\n');
      resTabBtns.headers.replaceChildren('Headers ', h('span', { class: 'badge' }, [...res.headers].length));
      pushHistory(form());
    } catch (e) {
      lastText = '';
      clear(resStatus).append(h('span', { class: 'pill-status bad' }, e.name === 'AbortError' ? 'Cancelled' : 'Error'));
      resBody.textContent = e.name === 'AbortError' ? '' : `${e.message}\n\nCommon causes: server not running, invalid URL, mixed-content/TLS error, CORS, or the browser forbids a header you set.`;
    }
    ctl = null;
    sendBtn.classList.remove('busy');
    sendBtn.replaceChildren(icon('play', 13), 'Send');
    paintRes();
  }

  // ---------- history / collections ----------
  async function pushHistory(f) {
    history = [{ ...f, at: Date.now() }, ...history.filter((x) => !(x.method === f.method && x.url === f.url))].slice(0, 30);
    await set('reqHistory', history);
    drawSide();
  }

  function saveAs() {
    const f = form();
    const name = h('input', { value: cur.name || `${f.method} ${f.url.replace(/^https?:\/\//, '').slice(0, 40)}`, placeholder: 'Request name' });
    const col = h('input', { value: cols[0]?.name || 'My Collection', list: 'col-list', placeholder: 'Collection (pick or type a new one)' });
    const done = async () => {
      if (!name.value.trim() || !col.value.trim()) return toast('Name and collection are required', 'err');
      let c = cols.find((x) => x.name === col.value.trim());
      if (!c) { c = { id: uid(), name: col.value.trim(), requests: [] }; cols.push(c); }
      cur.id = uid();
      cur.name = name.value.trim();
      c.requests.push({ id: cur.id, name: cur.name, ...form() });
      await set('collections', cols);
      close();
      toast('Saved to collection');
      paintTitle(); drawSide();
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
    col.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
    const close = modal('Save request',
      h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', {}, 'Request name'), name),
        h('label', { class: 'field' }, h('span', {}, 'Collection'), col, h('datalist', { id: 'col-list' }, cols.map((c) => h('option', { value: c.name }))))),
      [h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: done }, 'Save')]);
    name.focus(); name.select();
  }

  async function save() {
    const f = form();
    if (!f.url) return toast('Enter a URL first', 'err');
    if (!cur.id) return saveAs();
    for (const c of cols) { const r = c.requests.find((x) => x.id === cur.id); if (r) Object.assign(r, f); }
    await set('collections', cols);
    toast('Saved');
    drawSide();
  }

  function curl() {
    const r = build();
    let s = `curl -X ${r.method} ${shq(r.url)}`;
    for (const [k, v] of Object.entries(r.headers)) s += ` \\\n  -H ${shq(`${k}: ${v}`)}`;
    if (r.body) s += ` \\\n  --data-raw ${shq(r.body)}`;
    copy(s);
  }

  // ---------- sidebar ----------
  const sidebar = h('aside', { class: 'card pm-side' });
  function drawSide() {
    clear(sidebar);
    const tabs = [['collections', 'folder', 'Collections'], ['history', 'history', 'History'], ['vars', 'braces', 'Variables']];
    sidebar.append(h('div', { class: 'tabs side-tabs' }, tabs.map(([k, ic, l]) =>
      h('button', { class: 'tab' + (side === k ? ' active' : ''), title: l, onclick: () => { side = k; drawSide(); } }, icon(ic, 14), h('span', {}, l)))));
    const pane = h('div', { class: 'side-pane' });
    sidebar.append(pane);

    if (side === 'collections') {
      const importFile = h('input', {
        type: 'file', accept: '.json,application/json', hidden: true,
        onchange: async (e) => {
          const f = e.target.files[0];
          e.target.value = '';
          if (!f) return;
          try {
            const { name, requests, variables } = parseCollectionImport(JSON.parse(await f.text()));
            cols.push({ id: uid(), name, requests });
            await set('collections', cols);
            if (variables.length) {
              const envRec = { id: uid(), name, text: envToText(variables) };
              envs.push(envRec);
              await persistEnvs();
            }
            if (!cur.id && requests[0]) { cur.id = requests[0].id; load(requests[0], requests[0].name); }
            drawSide();
            toast(`Imported "${name}" (${requests.length} request${requests.length === 1 ? '' : 's'}${variables.length ? `, ${variables.length} vars` : ''})`);
          } catch (err) { toast(`Import failed: ${err.message}`, 'err'); }
        },
      });
      pane.append(h('div', { class: 'row side-bar' }, h('span', { class: 'muted small grow' }, `${cols.length} collection${cols.length === 1 ? '' : 's'}`),
        h('button', { class: 'btn sm', title: 'Import Postman or HTTPie Collection JSON', onclick: () => importFile.click() }, 'Import'), importFile,
        iconBtn('plus', 'New collection', () => {
          const n = h('input', { placeholder: 'Collection name' });
          const go = async () => {
            if (!n.value.trim()) return;
            cols.push({ id: uid(), name: n.value.trim(), requests: [] });
            await set('collections', cols); close(); drawSide();
          };
          n.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
          const close = modal('New collection', h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', {}, 'Name'), n)),
            [h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: go }, 'Create')]);
          n.focus();
        })));
      if (!cols.length) pane.append(h('div', { class: 'empty small' }, 'Save a request to create your first collection.'));
      cols.forEach((c) => pane.append(h('details', { open: true },
        h('summary', {}, icon('folder', 14), h('span', { class: 'grow' }, c.name), h('span', { class: 'badge' }, c.requests.length), iconBtn('trash', 'Delete collection', async (e) => {
          e.preventDefault();
          if (!confirm(`Delete collection "${c.name}"?`)) return;
          cols = cols.filter((x) => x.id !== c.id); await set('collections', cols); drawSide();
        })),
        c.requests.map((r) => h('div', { class: 'req' + (cur.id === r.id ? ' active' : ''), onclick: () => { cur.id = r.id; load(r, r.name); drawSide(); } },
          h('span', { class: `m m-${r.method}` }, r.method), h('span', { class: 'req-name' }, r.name),
          iconBtn('x', 'Delete request', async (e) => {
            e.stopPropagation();
            c.requests = c.requests.filter((x) => x.id !== r.id);
            if (cur.id === r.id) { cur.id = null; paintTitle(); }
            await set('collections', cols); drawSide();
          }))))));
    } else if (side === 'history') {
      pane.append(h('div', { class: 'row side-bar' }, h('span', { class: 'muted small grow' }, `${history.length} recent`),
        history.length ? h('button', { class: 'btn sm', onclick: async () => { history = []; await set('reqHistory', history); drawSide(); } }, 'Clear') : null));
      if (!history.length) pane.append(h('div', { class: 'empty small' }, 'Sent requests show up here.'));
      history.forEach((r) => pane.append(h('div', { class: 'req', onclick: () => { cur.id = null; load(r); drawSide(); } },
        h('span', { class: `m m-${r.method}` }, r.method), h('span', { class: 'req-name' }, r.url.replace(/^https?:\/\//, '')))));
    } else {
      const newEnv = () => {
        const n = h('input', { placeholder: 'Environment name (e.g. Dev, Staging, Prod)' });
        const go = () => {
          if (!n.value.trim()) return;
          const e = { id: uid(), name: n.value.trim(), text: '' };
          envs.push(e); close(); switchEnv(e.id);
        };
        n.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        const close = modal('New environment', h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', {}, 'Name'), n)),
          [h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: go }, 'Create')]);
        n.focus();
      };
      const delEnv = () => {
        if (!confirm(`Delete environment "${curEnv().name}"?`)) return;
        envs = envs.filter((e) => e.id !== activeEnv);
        activeEnv = envs[0].id;
        env.set(parseEnvRows(curEnv().text));
        persistEnvs(); drawSide();
      };
      pane.append(
        h('div', { class: 'row side-bar' },
          h('select', { class: 'sel-sm grow', title: 'Environment', onchange: (e) => switchEnv(e.target.value) },
            envs.map((e) => h('option', { value: e.id, selected: e.id === activeEnv }, e.name))),
          iconBtn('plus', 'New environment', newEnv),
          envs.length > 1 ? iconBtn('trash', 'Delete environment', delEnv) : null),
        env.el,
        h('button', { class: 'btn sm', style: { marginTop: '8px' }, onclick: () => env.focusLast() }, icon('plus', 13), 'Add variable'),
        h('div', { class: 'muted small', style: { marginTop: '8px' } }, 'Variables of the selected environment are used. Use {{Variable}} in URL, params, headers, body and auth. Untick a row to disable it.'));
    }
  }

  // ---------- layout ----------
  const resHead = h('div', { class: 'res-head' },
    h('div', { class: 'tabs' }, h('span', { class: 'res-title' }, 'Response'), resTabBtns.body, resTabBtns.headers),
    h('span', { class: 'grow' }), resStatus,
    h('button', { class: 'btn sm', onclick: () => lastText && copy(lastText) }, icon('copy', 13), 'Copy'));

  root.append(h('div', { class: 'pm' }, sidebar,
    h('div', { class: 'pm-main' },
      h('section', { class: 'card pm-req' },
        h('div', { class: 'pm-top' }, title, h('span', { class: 'grow' }),
          h('button', { class: 'btn sm', onclick: () => { cur.id = null; load({ method: 'GET' }); drawSide(); } }, icon('plus', 13), 'New'),
          h('button', { class: 'btn sm', onclick: curl, title: 'Copy as cURL' }, icon('terminal', 13), 'cURL'),
          h('button', { class: 'btn sm', onclick: save, title: 'Save to collection' }, icon('save', 13), 'Save')),
        h('div', { class: 'urlbar' }, method, url, sendBtn),
        reqTabs, h('div', { class: 'pane' }, panes.params, panes.headers, panes.body, panes.auth)),
      h('section', { class: 'card pm-res' }, resHead, h('div', { class: 'res-wrap' }, resEmpty, resBody, resHeaders)))));

  url.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
  root.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') send(); });
  load({ method: 'GET' });
  paintTabs(); paintRes(); drawSide();
  return () => ctl?.abort();
}
