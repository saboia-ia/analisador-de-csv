import {
  CHART_PALETTE_DARK,
  CHART_PALETTE_LIGHT,
  THEME_STORAGE_KEY,
  dom,
  state
} from './state.js';

export function getCurrentTheme() {
  return document.documentElement?.getAttribute?.('data-theme') === 'dark' ? 'dark' : 'light';
}

export function initTheme() {
  applyTheme(getCurrentTheme(), false);
}

export function toggleTheme(onThemeChanged) {
  const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next, true, onThemeChanged);
}

export function applyTheme(theme, persist, onThemeChanged) {
  const isDark = theme === 'dark';
  document.documentElement?.setAttribute?.('data-theme', theme);

  if (dom['btn-tema']) {
    dom['btn-tema'].setAttribute('aria-pressed', String(isDark));
    dom['btn-tema'].setAttribute('aria-label', isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro');
  }
  if (dom['label-tema']) {
    dom['label-tema'].textContent = isDark ? 'Claro' : 'Escuro';
  }

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignora erro caso armazenamento local esteja desabilitado
    }
  }

  if (typeof onThemeChanged === 'function' && state.columns.length > 0 && state.chartInstance) {
    onThemeChanged();
  }
}

export function getChartThemeColors() {
  const isDark = getCurrentTheme() === 'dark';
  return isDark
    ? {
        palette: CHART_PALETTE_DARK,
        accent: '#2CC59E',
        accentFill: 'rgba(44, 197, 158, 0.72)',
        barFill: 'rgba(44, 197, 158, 0.85)',
        lineFill: 'rgba(44, 197, 158, 0.16)',
        surface: '#151C24',
        text: '#EEF2F6',
        muted: '#A6B3C2',
        grid: 'rgba(238, 242, 246, 0.1)'
      }
    : {
        palette: CHART_PALETTE_LIGHT,
        accent: '#0F5C4D',
        accentFill: 'rgba(15, 92, 77, 0.72)',
        barFill: 'rgba(15, 92, 77, 0.85)',
        lineFill: 'rgba(15, 92, 77, 0.14)',
        surface: '#FFFFFF',
        text: '#14191F',
        muted: '#4A5562',
        grid: 'rgba(20, 25, 31, 0.08)'
      };
}
