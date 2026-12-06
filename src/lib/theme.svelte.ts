export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'lulelo.theme';

function read(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

export const theme = $state({ pref: read() });

export function applyTheme() {
  const el = document.documentElement;
  if (theme.pref === 'system') el.removeAttribute('data-theme');
  else el.setAttribute('data-theme', theme.pref);
  localStorage.setItem(KEY, theme.pref);
}

export function cycleTheme() {
  theme.pref = theme.pref === 'system' ? 'light' : theme.pref === 'light' ? 'dark' : 'system';
  applyTheme();
}
