export type ThemeMode = 'dark' | 'light';

export type NavSectionId =
  | 'plant'
  | 'parameters'
  | 'laws'
  | 'calculations'
  | 'diagram'
  | 'results';

export type ViewMode = 'realistic' | 'xray' | 'temperature';

export interface ThemePalette {
  bg: string;
  panel: string;
  panelRaised: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  accentInk: string;
  primaryBtnBg: string;
  primaryBtnInk: string;
  warningText: string;
  warningBg: string;
  dangerText: string;
  dangerBg: string;
}

/**
 * Dark graphite theme (near-black background, dark grey floating panels, one teal accent)
 * and accessible Light theme with dark-teal accent meeting WCAG AA contrast.
 */
export const THEME_PALETTES: Record<ThemeMode, ThemePalette> = {
  dark: {
    bg: '#0c1016',
    panel: '#131922',
    panelRaised: '#1a222e',
    border: '#283343',
    textPrimary: '#eef2f6',
    textMuted: '#98a4b5',
    accent: '#38bdf8',
    accentInk: '#061826',
    primaryBtnBg: '#eef2f6',
    primaryBtnInk: '#0c1016',
    warningText: '#fcd34d',
    warningBg: '#261f10',
    dangerText: '#fecaca',
    dangerBg: '#2d1215',
  },
  light: {
    bg: '#eae8e3',
    panel: '#fafaf8',
    panelRaised: '#f1f0ec',
    border: '#d6d3cc',
    textPrimary: '#14181f',
    textMuted: '#505864',
    accent: '#0c5e78',
    accentInk: '#ffffff',
    primaryBtnBg: '#14181f',
    primaryBtnInk: '#fafaf8',
    warningText: '#854d0e',
    warningBg: '#fef3c7',
    dangerText: '#991b1b',
    dangerBg: '#fee2e2',
  },
};

/**
 * Parses a 6-digit hex color string (#rrggbb) into [r, g, b] in 0..255.
 */
export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

/**
 * Computes WCAG 2.1 relative luminance L in [0, 1].
 */
export function relativeLuminance(hex: string): number {
  const [r8, g8, b8] = parseHexRgb(hex);
  const toLinear = (c8: number) => {
    const s = c8 / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(r8);
  const g = toLinear(g8);
  const b = toLinear(b8);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes WCAG 2.1 contrast ratio between two hex colors in [1, 21].
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}
