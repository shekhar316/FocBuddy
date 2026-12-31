import { h } from '../lib/dom.js';
import { icon, pageHeader } from '../lib/ui.js';
import { shortcutsPanel } from '../lib/shortcuts-ui.js';

export async function render(root) {
  const panel = shortcutsPanel({ manage: true });
  root.append(
    pageHeader('Bookmarks', 'Pin your favorite links and organise them into groups. They also appear in the Home sidebar.',
      h('button', { class: 'btn primary', onclick: () => panel.add() }, icon('plus', 14), 'Add shortcut')),
    h('div', { class: 'card' }, panel.el));
  return panel.destroy;
}
