import { mountSearch } from './js/lib/search-ui.js';
import { initTheme } from './js/lib/ui.js';

initTheme();

const search = mountSearch({ onDone: () => window.close() });
document.getElementById('search').append(search.el);
search.focus();

document.getElementById('open-deck').onclick = async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
  window.close();
};
document.getElementById('open-panel').onclick = async () => {
  try {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
    window.close();
  } catch (e) {
    console.warn(e);
  }
};
