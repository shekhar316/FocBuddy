// User-configurable look & feel: name, theme, colors, font, glass, background.
// Stored in chrome.storage.local ('appearance') and mirrored to localStorage so pages paint correctly on first frame.

export const DEFAULT_APPEARANCE = {
  name: '',
  theme: 'auto', // auto | light | dark
  accent: '#6366f1',
  accent2: '#a855f7',
  background: 'auto', // key of BACKGROUNDS
  font: 'system', // key of FONTS | 'custom'
  customFont: '',
  fontSize: 14,
  glass: 60, // 0 (solid) … 100 (very transparent)
};

export const FONTS = {
  system: { label: 'System UI', stack: "Inter, 'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif" },
  humanist: { label: 'Humanist', stack: "'Segoe UI', Candara, Optima, 'Gill Sans', Calibri, sans-serif" },
  geometric: { label: 'Geometric', stack: "'Avenir Next', Avenir, Montserrat, 'Century Gothic', system-ui, sans-serif" },
  rounded: { label: 'Rounded', stack: "ui-rounded, 'SF Pro Rounded', Nunito, 'Varela Round', system-ui, sans-serif" },
  serif: { label: 'Serif', stack: "Georgia, 'Iowan Old Style', 'Times New Roman', serif" },
  mono: { label: 'Monospace', stack: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
};

// rgb triplets for the three background glows. 'auto' follows the accent colors.
export const BACKGROUNDS = {
  auto: { label: 'Match accent' },
  aurora: { label: 'Aurora', rgb: ['99 102 241', '168 85 247', '34 211 238'] },
  ocean: { label: 'Ocean', rgb: ['14 165 233', '20 184 166', '59 130 246'] },
  sunset: { label: 'Sunset', rgb: ['249 115 22', '236 72 153', '168 85 247'] },
  forest: { label: 'Forest', rgb: ['34 197 94', '20 184 166', '132 204 22'] },
  graphite: { label: 'Graphite', rgb: ['148 163 184', '100 116 139', '71 85 105'] },
};

export const ACCENT_PRESETS = [
  ['#6366f1', '#a855f7'], // indigo → violet
  ['#0ea5e9', '#14b8a6'], // sky → teal
  ['#f97316', '#ec4899'], // orange → pink
  ['#22c55e', '#06b6d4'], // green → cyan
  ['#ef4444', '#f59e0b'], // red → amber
  ['#64748b', '#94a3b8'], // slate
];

const HEX = /^#([0-9a-f]{6})$/i;
const rgbOf = (hex) => {
  const m = HEX.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function readCached() {
  try { return { ...DEFAULT_APPEARANCE, ...JSON.parse(localStorage.getItem('appearance') || '{}') }; } catch { return { ...DEFAULT_APPEARANCE }; }
}

export function applyAppearance(a) {
  const a1 = { ...DEFAULT_APPEARANCE, ...a };
  const root = document.documentElement;
  const st = root.style;

  if (a1.theme === 'auto') delete root.dataset.theme; else root.dataset.theme = a1.theme;

  const c1 = rgbOf(a1.accent) || rgbOf(DEFAULT_APPEARANCE.accent);
  const c2 = rgbOf(a1.accent2) || rgbOf(DEFAULT_APPEARANCE.accent2);
  st.setProperty('--accent', a1.accent);
  st.setProperty('--accent-2', a1.accent2);
  st.setProperty('--accent-rgb', c1.join(' '));
  st.setProperty('--accent-2-rgb', c2.join(' '));
  const lum = (0.299 * c1[0] + 0.587 * c1[1] + 0.114 * c1[2]) / 255;
  const lum2 = (0.299 * c2[0] + 0.587 * c2[1] + 0.114 * c2[2]) / 255;
  st.setProperty('--on-accent', (lum + lum2) / 2 > 0.62 ? '#10131a' : '#ffffff');

  const bg = BACKGROUNDS[a1.background]?.rgb || [c1.join(' '), c2.join(' '), c1.join(' ')];
  st.setProperty('--bg-a', bg[0]);
  st.setProperty('--bg-b', bg[1]);
  st.setProperty('--bg-c', bg[2]);

  const stack = a1.font === 'custom' && a1.customFont.trim()
    ? `'${a1.customFont.trim().replace(/['"\\;{}]/g, '')}', ${FONTS.system.stack}`
    : (FONTS[a1.font] || FONTS.system).stack;
  st.setProperty('--font', stack);
  st.setProperty('--fs', `${Math.min(18, Math.max(12, +a1.fontSize || 14))}px`);

  // glass: 0 → opaque panels, 100 → very see-through
  const g = Math.min(100, Math.max(0, +a1.glass));
  st.setProperty('--glass-a', (0.96 - g * 0.0058).toFixed(3));
  st.setProperty('--blur', `${Math.round(4 + g * 0.2)}px`);
}

export function saveAppearance(a) {
  localStorage.setItem('appearance', JSON.stringify(a));
  if (a.theme === 'auto') localStorage.removeItem('theme'); else localStorage.setItem('theme', a.theme);
  return chrome.storage.local.set({ appearance: a });
}

/** Paint from cache immediately, then reconcile with chrome.storage and follow changes made in other tabs. */
export function initAppearance() {
  applyAppearance(readCached());
  chrome.storage.local.get('appearance').then((r) => {
    if (r.appearance) {
      localStorage.setItem('appearance', JSON.stringify(r.appearance));
      applyAppearance(r.appearance);
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.appearance?.newValue) {
      localStorage.setItem('appearance', JSON.stringify(changes.appearance.newValue));
      applyAppearance(changes.appearance.newValue);
    }
  });
}
