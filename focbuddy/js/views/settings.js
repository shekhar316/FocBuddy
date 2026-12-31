import { h, clear, toast, download } from '../lib/dom.js';
import { get, getSettings, saveSettings, uid, exportAll, importAll, remove, ensureHostPermission } from '../lib/store.js';
import { DEFAULT_APPEARANCE, FONTS, BACKGROUNDS, ACCENT_PRESETS, readCached, applyAppearance, saveAppearance } from '../lib/appearance.js';
import { saveSecret, loadSecret, hasSecret, deleteSecret } from '../lib/secrets.js';
import { PRESETS, complete, listModels } from '../lib/llm.js';
import { testToken, ghSecret } from '../lib/github.js';
import { JIRA_SECRET, testJira, listBoards } from '../lib/jira.js';
import { pageHeader, cardHead, icon, modal } from '../lib/ui.js';

const group = (label, el, hint) => h('div', { class: 'field' }, h('span', {}, label), el, hint ? h('small', { class: 'muted' }, hint) : null);
const field = (label, el, hint) => h('label', { class: 'field' }, h('span', {}, label), el, hint ? h('small', { class: 'muted' }, hint) : null);

export async function render(root) {
  let editing = null; // LLM provider id | 'new'
  let ghEditing = null; // GitHub account id | 'new'

  async function draw() {
    const s = await getSettings();
    if (editing == null) editing = s.activeProvider || s.providers[0]?.id || 'new';
    if (ghEditing == null) ghEditing = s.github.accounts[0]?.id || 'new';
    clear(root);
    root.append(
      pageHeader('Settings', 'Make FocBuddy yours, and connect your LLM providers and GitHub accounts. Secrets are encrypted and stay in this browser profile.'),
      h('div', { class: 'settings' }, await appearanceCard(), featuresCard(s), await llmCard(s), await githubCard(s), await jiraCard(s), generalCard(s)));
  }

  // ---------- Home / central features ----------
  function featuresCard(s) {
    const items = [
      ['github', 'GitHub', 'Pull requests, review requests and watched repos'],
      ['jira', 'Jira', 'Current sprint progress and assigned issues'],
      ['tasks', "Today's tasks", 'Quick task list on the Home dashboard'],
      ['scratchpad', 'Scratchpad', 'Sticky notes board on the Home dashboard'],
      ['shortcuts', 'Shortcuts sidebar', 'Pinned bookmarks panel on Home'],
      ['frequent', 'Frequently visited', 'Browser top sites section inside Shortcuts'],
    ];
    return h('section', { class: 'card' },
      cardHead('home', 'Home features', h('span', { class: 'muted small' }, 'Enable or disable sections on the Home dashboard')),
      h('div', { class: 'feature-list' }, items.map(([key, title, desc]) =>
        h('label', { class: 'feature-row' },
          h('span', {}, h('b', {}, title), h('small', {}, desc)),
          h('span', { class: 'switch' },
            h('input', {
              type: 'checkbox',
              checked: s.features[key] !== false,
              onchange: async (e) => {
                s.features = { ...s.features, [key]: e.target.checked };
                await saveSettings(s);
              },
            }),
            h('span', { class: 'switch-track' }))))));
  }

  // ---------- Profile & appearance (applied live, saved automatically) ----------
  async function appearanceCard() {
    const a = { ...DEFAULT_APPEARANCE, ...readCached(), ...(await get('appearance', {})) };
    let timer;
    const change = (patch) => {
      Object.assign(a, patch);
      applyAppearance(a);
      sync();
      clearTimeout(timer);
      timer = setTimeout(() => saveAppearance(a), 250);
    };

    const name = h('input', { value: a.name, placeholder: 'e.g. Shekhar', maxlength: 40, oninput: (e) => change({ name: e.target.value }) });
    const segOf = (opts, key) => h('div', { class: 'seg' }, opts.map(([v, label]) =>
      h('button', { class: 'seg-btn', 'data-v': v, onclick: () => change({ [key]: v }) }, label)));
    const theme = segOf([['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], 'theme');
    const swatches = h('div', { class: 'swatches' }, ACCENT_PRESETS.map(([c1, c2]) =>
      h('button', {
        class: 'swatch', title: `${c1} → ${c2}`, 'data-k': c1 + c2,
        style: { background: `linear-gradient(135deg, ${c1}, ${c2})` },
        onclick: () => change({ accent: c1, accent2: c2 }),
      })));
    const accent = h('input', { type: 'color', value: a.accent, title: 'Primary color', oninput: (e) => change({ accent: e.target.value }) });
    const accent2 = h('input', { type: 'color', value: a.accent2, title: 'Gradient end color', oninput: (e) => change({ accent2: e.target.value }) });
    const bg = h('select', { onchange: (e) => change({ background: e.target.value }) },
      Object.entries(BACKGROUNDS).map(([k, v]) => h('option', { value: k, selected: k === a.background }, v.label)));
    const font = h('select', { onchange: (e) => change({ font: e.target.value }) },
      [...Object.entries(FONTS).map(([k, v]) => [k, v.label]), ['custom', 'Custom (installed font)…']]
        .map(([k, l]) => h('option', { value: k, selected: k === a.font }, l)));
    const custom = h('input', { value: a.customFont, placeholder: 'Font family name, e.g. JetBrains Mono', spellcheck: 'false', oninput: (e) => change({ customFont: e.target.value }) });
    const sizeVal = h('b', {});
    const size = h('input', { type: 'range', min: 12, max: 18, step: 1, value: a.fontSize, oninput: (e) => change({ fontSize: +e.target.value }) });
    const glass = h('input', { type: 'range', min: 0, max: 100, step: 5, value: a.glass, oninput: (e) => change({ glass: +e.target.value }) });
    const preview = h('div', { class: 'font-preview' }, h('b', {}, 'The quick brown fox'), ' jumps over the lazy dog — 0123456789');

    function sync() {
      theme.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.v === a.theme));
      swatches.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('active', b.dataset.k === a.accent + a.accent2));
      custom.hidden = a.font !== 'custom';
      sizeVal.textContent = `${a.fontSize}px`;
    }
    sync();

    return h('section', { class: 'card' },
      cardHead('palette', 'Profile & appearance', h('span', { class: 'muted small' }, 'Changes apply instantly')),
      h('div', { class: 'form' },
        h('div', { class: 'field-row' },
          field('Your name', name, 'Used in the home greeting, e.g. “Good morning, Shekhar”.'),
          group('Theme', theme)),
        h('div', { class: 'field-row' },
          group('Accent colors', h('div', { class: 'row' }, swatches, accent, accent2), 'Pick a preset or choose your own start / end colors.'),
          field('Background', bg, '“Match accent” tints the glow with your colors.')),
        h('div', { class: 'field-row' },
          group('Font', h('div', { class: 'stack' }, font, custom)),
          h('label', { class: 'field' }, h('span', {}, 'Font size ', sizeVal), size)),
        h('label', { class: 'field' }, h('span', {}, 'Glass transparency'), glass),
        preview,
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async () => {
            change({ ...DEFAULT_APPEARANCE, name: a.name });
            clearTimeout(timer);
            await saveAppearance(a);
            draw();
          } }, 'Reset appearance'))));
  }

  // ---------- LLM providers ----------
  async function llmCard(s) {
    const existing = s.providers.find((p) => p.id === editing);
    const p = existing || { id: uid(), name: '', type: 'openai', baseUrl: '', model: '' };
    const saved = existing ? await hasSecret(`llm:${p.id}`) : false;

    const preset = h('select', { onchange: (e) => {
      const pr = PRESETS[e.target.value];
      if (!pr) return;
      type.value = pr.type; baseUrl.value = pr.baseUrl; model.value = pr.model;
      if (!name.value) name.value = pr.label.replace(/ \(.*\)/, '');
    } }, h('option', { value: '' }, 'Choose a preset…'), PRESETS.map((x, i) => h('option', { value: i }, x.label)));
    const name = h('input', { value: p.name, placeholder: 'e.g. Claude, LM Studio' });
    const type = h('select', {}, [['openai', 'OpenAI-compatible (OpenAI, LM Studio, Ollama, OpenRouter, vLLM…)'], ['anthropic', 'Anthropic (Claude)'], ['gemini', 'Google Gemini']]
      .map(([v, l]) => h('option', { value: v, selected: v === p.type }, l)));
    const baseUrl = h('input', { value: p.baseUrl, placeholder: 'https://api.openai.com/v1', spellcheck: 'false' });
    const model = h('input', { value: p.model, placeholder: 'gpt-4o-mini', list: 'model-list', spellcheck: 'false' });
    const models = h('datalist', { id: 'model-list' });
    const modelPick = h('select', { hidden: true, onchange: (e) => { if (e.target.value) model.value = e.target.value; } });
    const key = h('input', { type: 'password', autocomplete: 'off', placeholder: saved ? 'Saved — leave blank to keep' : 'API key (optional for local servers)' });

    const current = async () => ({
      id: p.id, name: name.value.trim(), type: type.value, baseUrl: baseUrl.value.trim(), model: model.value.trim(),
      apiKey: key.value || (existing ? await loadSecret(`llm:${p.id}`) : ''),
    });

    const save = async () => {
      const c = await current();
      if (!c.name || !c.baseUrl) return toast('Name and Base URL are required', 'err');
      try { await ensureHostPermission(c.baseUrl); } catch (e) { return toast(e.message, 'err'); }
      const { apiKey, ...rec } = c;
      const idx = s.providers.findIndex((x) => x.id === rec.id);
      if (idx >= 0) s.providers[idx] = rec; else s.providers.push(rec);
      if (!s.activeProvider) s.activeProvider = rec.id;
      await saveSettings(s);
      if (key.value) await saveSecret(`llm:${rec.id}`, key.value);
      editing = rec.id;
      toast('Provider saved');
      draw();
    };

    const defId = s.activeProvider || s.providers[0]?.id;
    const defSel = s.providers.length > 1 ? h('select', {
      class: 'sel-sm',
      title: 'Default provider for AI Chat and right-click menu',
      onchange: async (e) => { s.activeProvider = e.target.value; await saveSettings(s); toast('Default provider updated'); draw(); },
    }, s.providers.map((x) => h('option', { value: x.id, selected: x.id === defId }, `Default: ${x.name}`))) : null;

    return h('section', { class: 'card' },
      cardHead('sparkles', 'LLM providers', defSel, h('span', { class: 'muted small' }, 'Keys are AES-GCM encrypted with a non-extractable key')),
      h('div', { class: 'prov-layout' },
        h('div', { class: 'prov-list' },
          s.providers.map((x) => h('button', { class: 'note-item' + (x.id === editing ? ' active' : ''), onclick: () => { editing = x.id; draw(); } },
            h('b', {}, x.name), h('span', {}, x.id === (s.activeProvider || s.providers[0]?.id) ? h('span', { class: 'chip accent' }, 'Default') : null, ` ${x.model || x.type}`))),
          h('button', { class: 'btn', onclick: () => { editing = 'new'; draw(); } }, icon('plus', 14), 'Add provider')),
        h('div', { class: 'form' },
          field('Preset', preset), field('Name', name), field('API type', type),
          field('Base URL', baseUrl, 'OpenAI-compatible: include /v1 (e.g. http://localhost:1234/v1 for LM Studio)'),
          field('Model', h('div', { class: 'stack' },
            h('div', { class: 'row' }, model, models, h('button', { class: 'btn', onclick: async () => {
              try {
                const p = await current();
                await ensureHostPermission(p.baseUrl);
                const list = await listModels(p);
                clear(models).append(...list.map((m) => h('option', { value: m })));
                clear(modelPick).append(h('option', { value: '' }, `Select from ${list.length} fetched models…`),
                  ...list.map((m) => h('option', { value: m, selected: m === model.value }, m)));
                modelPick.hidden = !list.length;
                toast(`${list.length} models found`);
              } catch (e) { toast(e.message, 'err'); }
            } }, 'Fetch models')),
            modelPick)),
          field('API key', key),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: save }, 'Save'),
            h('button', { class: 'btn', onclick: async () => {
              const c = await current();
              toast('Testing…');
              try { await ensureHostPermission(c.baseUrl); const r = await complete(c, [{ role: 'user', content: 'Reply with the single word: pong' }]); toast(`Connected — ${r.slice(0, 60)}`); }
              catch (e) { toast(e.message, 'err'); }
            } }, 'Test connection'),
            existing && defId !== p.id ? h('button', { class: 'btn', onclick: async () => { s.activeProvider = p.id; await saveSettings(s); toast('Default provider updated'); draw(); } }, 'Make default') : null,
            existing ? h('button', { class: 'btn danger', onclick: async () => {
              if (!confirm(`Delete provider "${p.name}"?`)) return;
              s.providers = s.providers.filter((x) => x.id !== p.id);
              if (s.activeProvider === p.id) s.activeProvider = s.providers[0]?.id || null;
              await saveSettings(s); await deleteSecret(`llm:${p.id}`);
              editing = null; draw();
            } }, 'Delete') : null))));
  }

  // ---------- GitHub accounts ----------
  async function githubCard(s) {
    const accts = s.github.accounts;
    const existing = accts.find((a) => a.id === ghEditing);
    const a = existing || { id: uid(), name: '', apiBase: 'https://api.github.com', repos: [] };
    const saved = existing ? await hasSecret(ghSecret(a.id)) : false;

    const name = h('input', { value: a.name, placeholder: 'e.g. Work, Personal' });
    const token = h('input', { type: 'password', autocomplete: 'off', placeholder: saved ? 'Saved — leave blank to keep' : 'ghp_… / github_pat_…' });
    const apiBase = h('input', { value: a.apiBase, spellcheck: 'false' });
    const repos = h('textarea', { rows: 6, class: 'mono', placeholder: 'my-org/backend\nmy-org/frontend', spellcheck: 'false', value: a.repos.join('\n') });

    return h('section', { class: 'card' },
      cardHead('github', 'GitHub accounts', h('span', { class: 'muted small' }, 'Add several (e.g. work + personal, or GitHub Enterprise)')),
      h('div', { class: 'prov-layout' },
        h('div', { class: 'prov-list' },
          accts.map((x) => h('button', { class: 'note-item' + (x.id === ghEditing ? ' active' : ''), onclick: () => { ghEditing = x.id; draw(); } },
            h('b', {}, x.name), h('span', {}, `${x.repos.length} repo${x.repos.length === 1 ? '' : 's'} · ${x.apiBase.replace(/^https?:\/\//, '')}`))),
          h('button', { class: 'btn', onclick: () => { ghEditing = 'new'; draw(); } }, icon('plus', 14), 'Add account')),
        h('div', { class: 'form' },
          field('Account name', name, 'Shown next to PRs when you have more than one account'),
          field('Personal access token', token, 'Classic: repo scope. Fine-grained: Pull requests + Metadata (read).'),
          field('API base URL', apiBase, 'GitHub Enterprise: https://ghe.example.com/api/v3'),
          field('Watched repositories (one per line)', repos, 'My PRs and review requests are limited to these repos. Leave empty to search everywhere.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', onclick: async () => {
              const list = repos.value.split('\n').map((x) => x.trim()).filter(Boolean);
              const bad = list.find((r) => !/^[\w.-]+\/[\w.-]+$/.test(r));
              if (!name.value.trim()) return toast('Give the account a name', 'err');
              if (bad) return toast(`Invalid repo "${bad}" – use owner/name`, 'err');
              if (!saved && !token.value) return toast('A token is required', 'err');
              const rec = { id: a.id, name: name.value.trim(), apiBase: apiBase.value.trim() || 'https://api.github.com', repos: list };
              const idx = accts.findIndex((x) => x.id === rec.id);
              if (idx >= 0) accts[idx] = rec; else accts.push(rec);
              await saveSettings(s);
              if (token.value) await saveSecret(ghSecret(rec.id), token.value);
              await remove('cache:github');
              ghEditing = rec.id;
              toast('GitHub account saved');
              draw();
            } }, 'Save'),
            h('button', { class: 'btn', onclick: async () => {
              try {
                await ensureHostPermission(apiBase.value.trim());
                toast(`Authenticated as ${await testToken(apiBase.value.trim(), token.value || await loadSecret(ghSecret(a.id)))}`);
              }
              catch (e) { toast(e.message, 'err'); }
            } }, 'Test token'),
            existing ? h('button', { class: 'btn danger', onclick: async () => {
              if (!confirm(`Remove account "${a.name}"?`)) return;
              s.github.accounts = accts.filter((x) => x.id !== a.id);
              await saveSettings(s); await deleteSecret(ghSecret(a.id)); await remove('cache:github');
              ghEditing = null; draw();
            } }, 'Remove') : null))));
  }

  // ---------- Atlassian Cloud (Jira) ----------
  async function jiraCard(s) {
    const j = s.jira || { site: '', email: '', boards: [] };
    const saved = await hasSecret(JIRA_SECRET);
    let avail = [...j.boards]; // boards shown in the picker (saved ones until "Load boards")
    const selected = new Set(j.boards.map((b) => b.id));

    const site = h('input', { value: j.site, placeholder: 'yourcompany.atlassian.net', spellcheck: 'false' });
    const email = h('input', { value: j.email, placeholder: 'you@company.com', spellcheck: 'false', autocomplete: 'off' });
    const token = h('input', { type: 'password', autocomplete: 'off', placeholder: saved ? 'Saved — leave blank to keep' : 'Atlassian API token' });
    const list = h('div', { class: 'board-pick' });

    const cfg = () => ({ site: site.value.trim(), email: email.value.trim() });
    const tok = async () => token.value || (await loadSecret(JIRA_SECRET));
    const need = async () => {
      const c = cfg();
      const t = await tok();
      if (!c.site || !c.email || !t) { toast('Site, email and API token are required', 'err'); return null; }
      return { c, t };
    };

    function drawBoards() {
      clear(list);
      if (!avail.length) { list.append(h('div', { class: 'muted small' }, 'No boards selected yet — click “Load boards”, then tick the ones you want.')); return; }
      avail.forEach((b) => list.append(h('label', { class: 'board-opt' },
        h('input', { type: 'checkbox', checked: selected.has(b.id), onchange: (e) => (e.target.checked ? selected.add(b.id) : selected.delete(b.id)) }),
        h('span', { class: 'grow' }, b.name, b.project ? h('small', { class: 'muted' }, ` · ${b.project}`) : null),
        h('span', { class: 'chip' }, b.type))));
    }
    drawBoards();

    return h('section', { class: 'card' },
      cardHead('board', 'Atlassian Cloud (Jira)', h('span', { class: 'muted small' }, 'Current sprint, backlog and status')),
      h('div', { class: 'form' },
        h('div', { class: 'field-row' },
          field('Site', site, 'Your Jira Cloud address'),
          field('Account email', email)),
        field('API token', token, h('span', {}, 'Create one at id.atlassian.com → Security → API tokens. Stored encrypted; never exported.')),
        group('Boards', list, 'Pick the scrum / kanban boards to show on the Sprint page.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async () => {
            const n = await need(); if (!n) return;
            try {
              const siteUrl = /^https?:\/\//i.test(n.c.site) ? n.c.site : `https://${n.c.site}`;
              await ensureHostPermission(siteUrl);
              toast('Loading boards…');
              avail = await listBoards(n.c, n.t);
              drawBoards();
              toast(`${avail.length} boards found`);
            } catch (e) { toast(e.message, 'err'); }
          } }, 'Load boards'),
          h('button', { class: 'btn', onclick: async () => {
            const n = await need(); if (!n) return;
            try {
              const siteUrl = /^https?:\/\//i.test(n.c.site) ? n.c.site : `https://${n.c.site}`;
              await ensureHostPermission(siteUrl);
              toast(`Connected as ${await testJira(n.c, n.t)}`);
            } catch (e) { toast(e.message, 'err'); }
          } }, 'Test connection'),
          h('span', { class: 'grow' }),
          saved ? h('button', { class: 'btn danger', onclick: async () => {
            if (!confirm('Remove the Jira connection?')) return;
            s.jira = { site: '', email: '', boards: [] };
            await saveSettings(s); await deleteSecret(JIRA_SECRET); await remove('cache:jira');
            draw();
          } }, 'Remove') : null,
          h('button', { class: 'btn primary', onclick: async () => {
            const n = await need(); if (!n) return;
            s.jira = { ...n.c, boards: avail.filter((b) => selected.has(b.id)).map(({ id, name, type }) => ({ id, name, type })) };
            await saveSettings(s);
            if (token.value) await saveSecret(JIRA_SECRET, token.value);
            await remove('cache:jira');
            toast(s.jira.boards.length ? 'Jira saved' : 'Saved — now load and tick at least one board');
            draw();
          } }, 'Save'))));
  }

  // ---------- General / backup ----------
  function exportBackupModal() {
    const p1 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Enter a strong passphrase' });
    const p2 = h('input', { type: 'password', autocomplete: 'new-password', placeholder: 'Confirm passphrase' });
    const inc = h('input', { type: 'checkbox', checked: true });
    const go = async () => {
      if (p1.value.length < 6) return toast('Use at least 6 characters', 'err');
      if (p1.value !== p2.value) return toast('Passphrases do not match', 'err');
      const pkg = await exportAll({ passphrase: p1.value, includeSecrets: inc.checked });
      download(`focbuddy-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(pkg, null, 2));
      close();
      toast('Encrypted backup exported');
    };
    [p1, p2].forEach((i) => i.addEventListener('keydown', (e) => e.key === 'Enter' && go()));
    const close = modal('Export encrypted backup',
      h('div', { class: 'form' },
        field('Backup passphrase', p1, 'Encrypted with PBKDF2-SHA256 + AES-GCM-256. Required to restore on a new PC.'),
        field('Confirm passphrase', p2),
        h('label', { class: 'board-opt' }, inc, h('span', {}, 'Include encrypted API keys & tokens'))),
      [h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: go }, 'Export')]);
    p1.focus();
  }

  function importBackupModal(parsed) {
    const pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Backup passphrase' });
    const go = async () => {
      try {
        await importAll(parsed, pw.value);
        close();
        toast('Backup imported');
        draw();
      } catch (err) { toast(`Import failed: ${err.message}`, 'err'); }
    };
    pw.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    const close = modal('Unlock encrypted backup',
      h('div', { class: 'form' }, field('Passphrase', pw)),
      [h('span', { class: 'grow' }), h('button', { class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: go }, 'Import')]);
    pw.focus();
  }

  function generalCard(s) {
    const sys = h('textarea', { rows: 4, value: s.systemPrompt });
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (parsed?.__devdeckBackup === 1) { importBackupModal(parsed); return; }
        await importAll(parsed);
        toast('Backup imported'); draw();
      } catch (err) { toast(`Import failed: ${err.message}`, 'err'); }
    } });
    return h('section', { class: 'card' },
      cardHead('settings', 'General'),
      h('div', { class: 'form' },
        field('AI system prompt', sys, 'Used by AI Chat. The right-click writing assistant has its own built-in prompts.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', onclick: async () => { s.systemPrompt = sys.value; await saveSettings(s); toast('Saved'); } }, 'Save prompt'),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn', onclick: exportBackupModal }, 'Export backup'),
          h('button', { class: 'btn', onclick: () => file.click() }, 'Import backup'), file),
        h('small', { class: 'muted' }, 'All local data is AES-GCM encrypted at rest. Backups are encrypted with your passphrase (PBKDF2 + AES-GCM) so they can safely move to a new PC.')));
  }

  await draw();
}
