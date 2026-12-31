import { h } from '../lib/dom.js';
import { createTodoPanel } from '../lib/planner-ui.js';
import { pageHeader } from '../lib/ui.js';

export async function render(root) {
  const todos = createTodoPanel();
  root.append(
    pageHeader('Tasks', 'Plan your day. Unfinished tasks carry over — move them to today or push them forward.'),
    h('section', { class: 'card' }, todos.el));
  return () => todos.destroy();
}
