import { h, clear, debounce, toast } from './dom.js';
import { get, set, onChange, uid, dateStr, addDays } from './store.js';
import { icon, iconBtn, modal, renderMarkdown } from './ui.js';


const mutateTodos = async (fn) => {
  const t = await get('todos', []);
  fn(t);
  await set('todos', t);
};

const PRIORITIES = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const RANK = { high: 3, medium: 2, low: 1 };
// Older tasks only had `text` and priority '' | 'high'.
const norm = (t) => ({
  ...t,
  title: t.title ?? t.text ?? '',
  description: t.description || '',
  priority: t.priority === 'high' || t.priority === 'low' ? t.priority : 'medium',
});

function dateLabel(date, today) {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  if (date === addDays(today, -1)) return 'Yesterday';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Create / edit dialog. `task` null = new. `defaults` pre-fills a new task. */
function openTaskModal(task, defaults = {}) {
  const t = task ? norm(task) : { title: '', description: '', date: dateStr(), priority: 'medium', ...defaults };
  let priority = t.priority;
  const title = h('input', { value: t.title, placeholder: 'What needs to be done?', maxlength: 200 });
  const desc = h('textarea', { rows: 4, placeholder: 'Add details, links, notes…', value: t.description });
  const date = h('input', { type: 'date', value: t.date });
  const seg = h('div', { class: 'seg pri-seg' }, PRIORITIES.map(([v, label]) =>
    h('button', {
      type: 'button', class: `seg-btn pri-${v}` + (v === priority ? ' active' : ''),
      onclick: (e) => { priority = v; seg.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === e.currentTarget)); },
    }, h('i', { class: 'dot' }), label)));

  const save = async () => {
    const ttl = title.value.trim();
    if (!ttl) { toast('Give the task a title', 'err'); title.focus(); return; }
    const fields = { title: ttl, description: desc.value.trim(), date: date.value || dateStr(), priority };
    if (task) {
      await mutateTodos((a) => { const x = a.find((i) => i.id === task.id); if (x) { Object.assign(x, fields); delete x.text; } });
    } else {
      await mutateTodos((a) => a.push({ id: uid(), ...fields, done: false, created: Date.now() }));
    }
    close();
  };
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  desc.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') save(); });

  const close = modal(task ? 'Edit task' : 'New task',
    h('div', { class: 'form' },
      h('label', { class: 'field' }, h('span', {}, 'Title'), title),
      h('label', { class: 'field' }, h('span', {}, 'Description'), desc),
      h('div', { class: 'field-row' },
        h('label', { class: 'field' }, h('span', {}, 'Due date'), date),
        h('div', { class: 'field' }, h('span', {}, 'Priority'), seg))),
    [
      task ? h('button', { class: 'btn danger', onclick: async () => {
        await mutateTodos((a) => { const i = a.findIndex((x) => x.id === task.id); if (i >= 0) a.splice(i, 1); });
        close();
      } }, icon('trash', 14), 'Delete') : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: save }, task ? 'Save changes' : 'Add task'),
    ]);
  title.focus();
  title.select();
}

/** Day-wise todo list with smart views. compact=true: today + overdue (for the dashboard widget). */
export function createTodoPanel({ compact = false } = {}) {
  const st = { view: 'day', date: dateStr(), calMonth: dateStr().slice(0, 7), todos: [] };
  const toolbar = h('div', { class: 'todo-toolbar' });
  const banner = h('div');
  const progress = h('div', { class: 'progress-wrap' });
  const list = h('div', { class: 'todo-list' });
  const input = h('input', {
    class: 'add-input', placeholder: 'Quick add — press Enter  (prefix with ! for high priority)',
    onkeydown: (e) => { if (e.key === 'Enter') add(); },
  });
  const currentDate = () => (compact ? dateStr() : (st.view === 'day' || st.view === 'calendar') ? st.date : dateStr());
  const el = h('div', { class: 'todo-panel' },
    compact ? null : toolbar,
    h('div', { class: 'add-box' }, icon('plus', 16), input,
      h('button', { class: 'btn sm', title: 'Add with title, description, date and priority', onclick: () => {
        const v = input.value.trim();
        input.value = '';
        openTaskModal(null, { date: currentDate(), title: v.replace(/^!/, ''), priority: v.startsWith('!') ? 'high' : 'medium' });
      } }, icon('pen', 13), 'Details')),
    banner, progress, list);

  function add() {
    let title = input.value.trim();
    if (!title) return;
    let priority = 'medium';
    if (title.startsWith('!')) { priority = 'high'; title = title.slice(1).trim(); }
    const date = currentDate();
    input.value = '';
    mutateTodos((t) => t.push({ id: uid(), title, description: '', date, done: false, priority, created: Date.now() }));
  }

  const patch = (id, fn) => mutateTodos((t) => { const x = t.find((i) => i.id === id); if (x) fn(x); });

  function visible(today) {
    const t = st.todos;
    switch (st.view) {
      case 'day': return t.filter((x) => x.date === st.date);
      case 'overdue': return t.filter((x) => !x.done && x.date < today);
      case 'upcoming': return t.filter((x) => !x.done && x.date > today);
      case 'done': return t.filter((x) => x.done);
      default: return t;
    }
  }

  function row(raw, today, showDate) {
    const t = norm(raw);
    const late = !t.done && t.date < today;
    return h('div', { class: `todo pri-${t.priority}` + (t.done ? ' is-done' : ''), ondblclick: (e) => { if (!e.target.closest('button,input')) openTaskModal(raw); } },
      h('input', {
        type: 'checkbox', class: 'check', checked: t.done, title: t.done ? 'Mark as not done' : 'Mark as done',
        onchange: (e) => patch(t.id, (x) => { x.done = e.target.checked; x.doneAt = x.done ? Date.now() : null; }),
      }),
      h('div', { class: 't-main' },
        h('div', { class: 't-title' }, t.title),
        t.description ? h('div', { class: 't-desc' }, t.description) : null,
        h('div', { class: 't-meta' },
          h('span', { class: `pill pri-${t.priority}` }, h('i', { class: 'dot' }), PRIORITIES.find(([v]) => v === t.priority)[1]),
          showDate ? h('span', { class: 'pill' + (late ? ' late' : '') }, icon('calendar', 11), dateLabel(t.date, today)) : null)),
      h('div', { class: 'todo-actions' },
        iconBtn('pen', 'Edit task', () => openTaskModal(raw)),
        t.done ? null : iconBtn('arrowRight', 'Push to next day', () => patch(t.id, (x) => { x.date = addDays(x.date, 1); })),
        iconBtn('trash', 'Delete', () => mutateTodos((a) => { const i = a.findIndex((x) => x.id === t.id); if (i >= 0) a.splice(i, 1); }), 'danger-hover')));
  }

  function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function renderCalendar(today) {
    const [y, m] = st.calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const startOffset = first.getDay();
    const startDate = dateStr(new Date(y, m - 1, 1 - startOffset));
    const byDate = new Map();
    for (const t of st.todos) {
      if (!byDate.has(t.date)) byDate.set(t.date, []);
      byDate.get(t.date).push(t);
    }
    const grid = h('div', { class: 'cal-grid' },
      ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => h('div', { class: 'cal-dow' }, d)));
    for (let i = 0; i < 42; i++) {
      const ds = addDays(startDate, i);
      const inMonth = ds.startsWith(st.calMonth);
      const dayTasks = (byDate.get(ds) || []).slice().sort((a, b) => (a.done - b.done) || (RANK[norm(b).priority] - RANK[norm(a).priority]));
      const dayNum = +ds.slice(8);
      grid.append(h('div', {
        class: 'cal-day' + (inMonth ? '' : ' dim') + (ds === today ? ' today' : '') + (ds === st.date ? ' sel' : ''),
        onclick: () => { st.date = ds; if (!inMonth) st.calMonth = ds.slice(0, 7); render(); },
      },
      h('div', { class: 'cal-day-head' },
        h('span', { class: 'cal-num' }, dayNum),
        iconBtn('plus', `Add task for ${ds}`, (e) => { e.stopPropagation(); openTaskModal(null, { date: ds }); })),
      h('div', { class: 'cal-tasks' },
        dayTasks.slice(0, 3).map((raw) => {
          const t = norm(raw);
          const late = !t.done && t.date < today;
          return h('button', {
            class: `cal-task pri-${t.priority}` + (t.done ? ' is-done' : '') + (late ? ' late' : ''),
            title: t.title,
            onclick: (e) => { e.stopPropagation(); openTaskModal(raw); },
          }, t.title);
        }),
        dayTasks.length > 3 ? h('div', { class: 'cal-more' }, `+${dayTasks.length - 3} more`) : null)));
    }
    list.append(grid);
    const selTasks = (byDate.get(st.date) || []).slice().sort((a, b) => (a.done - b.done) || (RANK[norm(b).priority] - RANK[norm(a).priority]));
    list.append(h('div', { class: 'cal-sel-head' },
      h('b', {}, dateLabel(st.date, today)),
      h('span', { class: 'muted small' }, `${selTasks.length} task${selTasks.length === 1 ? '' : 's'}`)));
    if (!selTasks.length) list.append(h('div', { class: 'empty small' }, 'No tasks on this day.'));
    selTasks.forEach((t) => list.append(row(t, today, false)));
  }

  function render() {
    const today = dateStr();
    const overdue = st.todos.filter((x) => !x.done && x.date < today).length;
    const upcoming = st.todos.filter((x) => !x.done && x.date > today).length;

    if (!compact) {
      clear(toolbar);
      const views = [['day', 'Day', 0], ['calendar', 'Calendar', 0], ['overdue', 'Overdue', overdue], ['upcoming', 'Upcoming', upcoming], ['done', 'Done', 0], ['all', 'All', 0]];
      toolbar.append(h('div', { class: 'seg' }, views.map(([v, label, n]) =>
        h('button', { class: 'seg-btn' + (st.view === v ? ' active' : ''), onclick: () => { st.view = v; render(); } },
          label, n ? h('span', { class: 'badge' }, n) : null))));
      if (st.view === 'day') {
        toolbar.append(h('div', { class: 'row' },
          iconBtn('chevL', 'Previous day', () => { st.date = addDays(st.date, -1); render(); }),
          h('input', { type: 'date', value: st.date, onchange: (e) => { if (e.target.value) { st.date = e.target.value; render(); } } }),
          iconBtn('chevR', 'Next day', () => { st.date = addDays(st.date, 1); render(); }),
          h('button', { class: 'btn sm', onclick: () => { st.date = today; render(); } }, 'Today')));
      } else if (st.view === 'calendar') {
        const [y, m] = st.calMonth.split('-').map(Number);
        const label = new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' });
        toolbar.append(h('div', { class: 'row' },
          iconBtn('chevL', 'Previous month', () => { st.calMonth = shiftMonth(st.calMonth, -1); render(); }),
          h('b', { class: 'cal-month-label' }, label),
          iconBtn('chevR', 'Next month', () => { st.calMonth = shiftMonth(st.calMonth, 1); render(); }),
          h('button', { class: 'btn sm', onclick: () => { st.date = today; st.calMonth = today.slice(0, 7); render(); } }, 'Today')));
      }
      toolbar.append(h('span', { class: 'grow' }),
        h('button', { class: 'btn primary', onclick: () => openTaskModal(null, { date: currentDate() }) }, icon('plus', 14), 'New task'));
    }

    clear(banner);
    if ((compact || (st.view === 'day' && st.date === today)) && overdue) {
      banner.append(h('div', { class: 'banner' }, h('span', { class: 'grow' }, `${overdue} overdue task${overdue > 1 ? 's' : ''}`),
        h('button', { class: 'btn sm', onclick: () => mutateTodos((a) => a.forEach((x) => { if (!x.done && x.date < today) x.date = today; })) }, 'Move to today'),
        compact ? null : h('button', { class: 'btn sm', onclick: () => { st.view = 'overdue'; render(); } }, 'Review')));
    }

    clear(progress);
    clear(list);

    if (!compact && st.view === 'calendar') {
      renderCalendar(today);
      return;
    }

    const baseItems = compact ? st.todos.filter((x) => x.date === today || (!x.done && x.date < today)) : visible(today);
    const showDate = compact ? baseItems.some((x) => x.date < today) : st.view !== 'day';
    const items = baseItems.slice().sort((a, b) =>
      (a.done - b.done) || (st.view === 'done' ? (b.doneAt || 0) - (a.doneAt || 0) : 0) ||
      (showDate ? a.date.localeCompare(b.date) : 0) ||
      (RANK[norm(b).priority] - RANK[norm(a).priority]) || (a.created || 0) - (b.created || 0));

    if (items.length && (compact || st.view === 'day')) {
      const n = items.filter((x) => x.done).length;
      progress.append(h('div', { class: 'progress-label' }, h('span', {}, `${n} of ${items.length} done`), h('span', {}, `${Math.round((n / items.length) * 100)}%`)),
        h('div', { class: 'progress' }, h('i', { style: { width: `${(n / items.length) * 100}%` } })));
    }

    if (!items.length) list.append(h('div', { class: 'empty' }, st.view === 'day' || compact ? 'Nothing due today.' : 'Nothing here.'));
    items.forEach((t) => list.append(row(t, today, showDate)));
  }

  const off = onChange('todos', (v) => { st.todos = v || []; render(); });
  get('todos', []).then((t) => { st.todos = t; render(); });
  return { el, destroy: off };
}



/** Notes: searchable list + editor with debounced autosave. */
export function createNotesPanel() {
  const st = { notes: [], id: null, q: '', dirty: false, preview: true };
  const filter = h('input', { placeholder: 'Search notes…', class: 'grow', oninput: (e) => { st.q = e.target.value.toLowerCase(); drawList(); } });
  const list = h('div', { class: 'note-list' });
  const status = h('span', {}, '');
  const title = h('input', { class: 'note-title', placeholder: 'Untitled', oninput: () => touch() });
  const body = h('textarea', { class: 'note-body', placeholder: 'Start writing… plain text or markdown', spellcheck: 'false', hidden: true, oninput: () => touch() });
  const previewEl = h('div', { class: 'note-preview' });
  const prevBtn = h('button', { class: 'btn sm on', onclick: () => togglePreview() }, icon('pen', 14), 'Edit');
  function togglePreview(force) {
    st.preview = force !== undefined ? force : !st.preview;
    body.hidden = st.preview;
    previewEl.hidden = !st.preview;
    prevBtn.classList.toggle('on', st.preview);
    prevBtn.replaceChildren(icon(st.preview ? 'pen' : 'eye', 14), st.preview ? 'Edit' : 'Preview');
    if (st.preview) {
      clear(previewEl).append(body.value.trim() ? renderMarkdown(body.value) : h('div', { class: 'muted small' }, 'Nothing to preview.'));
    } else {
      body.focus();
    }
  }
  const editor = h('div', { class: 'note-editor' },
    h('div', { class: 'note-head' }, title, prevBtn,
      h('button', { class: 'btn sm danger', onclick: del }, icon('trash', 14), 'Delete')),
    body, previewEl,
    h('div', { class: 'note-foot' }, status));
  const empty = h('div', { class: 'empty' }, 'No note selected.', h('div', { style: { marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: create }, icon('plus', 14), 'New note')));
  const el = h('div', { class: 'notes-layout' },
    h('section', { class: 'card notes-side' }, h('div', { class: 'row' }, filter, iconBtn('plus', 'New note', create)), list),
    h('section', { class: 'card notes-main' }, editor, empty));

  async function save() {
    if (!st.dirty || !st.id) return;
    st.dirty = false;
    const arr = await get('notes', []);
    const n = arr.find((x) => x.id === st.id);
    if (!n) return;
    n.title = title.value.trim() || 'Untitled';
    n.body = body.value;
    n.updated = Date.now();
    await set('notes', arr);
    st.notes = arr;
    status.textContent = 'Saved';
    drawList();
  }
  const autosave = debounce(save, 400);
  function touch() { st.dirty = true; status.textContent = 'Saving…'; autosave(); }

  function select(id) {
    save();
    st.id = id;
    const n = st.notes.find((x) => x.id === id);
    title.value = n?.title === 'Untitled' ? '' : n?.title || '';
    body.value = n?.body || '';
    status.textContent = n ? `Edited ${new Date(n.updated).toLocaleString()}` : '';
    editor.hidden = !n;
    empty.hidden = !!n;
    if (st.preview) togglePreview(true);
    drawList();
  }

  function drawList() {
    clear(list);
    const shown = st.notes.filter((n) => !st.q || `${n.title} ${n.body}`.toLowerCase().includes(st.q))
      .sort((a, b) => b.updated - a.updated);
    if (!shown.length) list.append(h('div', { class: 'empty' }, st.notes.length ? 'No matching notes.' : 'No notes yet.'));
    shown.forEach((n) => list.append(h('button', { class: 'note-item' + (n.id === st.id ? ' active' : ''), onclick: () => select(n.id) },
      h('b', {}, n.title || 'Untitled'),
      h('span', {}, `${new Date(n.updated).toLocaleDateString()} · ${(n.body || '').replace(/\s+/g, ' ').slice(0, 60) || 'Empty'}`))));
  }

  async function create() {
    await save();
    const arr = await get('notes', []);
    const n = { id: uid(), title: 'Untitled', body: '', updated: Date.now() };
    arr.push(n);
    await set('notes', arr);
    st.notes = arr;
    select(n.id);
    togglePreview(false);
    title.focus();
  }

  async function del() {
    if (!st.id || !confirm('Delete this note?')) return;
    st.dirty = false;
    const arr = (await get('notes', [])).filter((x) => x.id !== st.id);
    await set('notes', arr);
    st.notes = arr;
    select(arr.slice().sort((a, b) => b.updated - a.updated)[0]?.id ?? null);
    toast('Note deleted');
  }

  get('notes', []).then((n) => {
    st.notes = n;
    const openId = sessionStorage.getItem('openNoteId');
    if (openId) sessionStorage.removeItem('openNoteId');
    const target = openId && n.find((x) => x.id === openId) ? openId : n.slice().sort((a, b) => b.updated - a.updated)[0]?.id ?? null;
    select(target);
  });
  return { el, destroy: () => { save(); } };
}
