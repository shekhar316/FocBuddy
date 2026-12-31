import { createNotesPanel } from '../lib/planner-ui.js';
import { pageHeader } from '../lib/ui.js';

export async function render(root) {
  const notes = createNotesPanel();
  root.append(pageHeader('Notes', 'Autosaved locally in your browser.'), notes.el);
  return () => notes.destroy();
}
