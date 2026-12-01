export type AppThemeId =
  | 'teal-classic'
  | 'midnight-dark'
  | 'obsidian-gold'
  | 'royal-indigo'
  | 'emerald-bazaar'
  | 'saffron-retail'
  | 'crimson-rose'
  | 'ocean-cobalt'
  | 'high-contrast';

export type ThemeMode = 'light' | 'dark' | 'contrast';

export interface ThemeDefinition {
  id: AppThemeId;
  name: string;
  category: 'Light' | 'Dark' | 'High Contrast';
  mode: ThemeMode;
  previewPrimary: string;
  previewSidebar: string;
  previewBg: string;
}

export const THEME_OPTIONS: ThemeDefinition[] = [
  {
    id: 'teal-classic',
    name: 'Teal Slate (Default)',
    category: 'Light',
    mode: 'light',
    previewPrimary: '#0f766e',
    previewSidebar: '#0f172a',
    previewBg: '#f8fafc',
  },
  {
    id: 'midnight-dark',
    name: 'Midnight Dark',
    category: 'Dark',
    mode: 'dark',
    previewPrimary: '#14b8a6',
    previewSidebar: '#090d16',
    previewBg: '#0b1120',
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian & Gold',
    category: 'Dark',
    mode: 'dark',
    previewPrimary: '#d97706',
    previewSidebar: '#111113',
    previewBg: '#18181b',
  },
  {
    id: 'royal-indigo',
    name: 'Royal Indigo',
    category: 'Light',
    mode: 'light',
    previewPrimary: '#4338ca',
    previewSidebar: '#1e1b4b',
    previewBg: '#f8fafc',
  },
  {
    id: 'emerald-bazaar',
    name: 'Emerald Bazaar',
    category: 'Light',
    mode: 'light',
    previewPrimary: '#047857',
    previewSidebar: '#064e3b',
    previewBg: '#f8fafc',
  },
  {
    id: 'saffron-retail',
    name: 'Saffron Heritage',
    category: 'Light',
    mode: 'light',
    previewPrimary: '#c2410c',
    previewSidebar: '#292524',
    previewBg: '#fafaf9',
  },
  {
    id: 'crimson-rose',
    name: 'Crimson Ruby',
    category: 'Light',
    mode: 'light',
    previewPrimary: '#be123c',
    previewSidebar: '#1f1218',
    previewBg: '#f8fafc',
  },
  {
    id: 'ocean-cobalt',
    name: 'Ocean Blue',
    category: 'Light',
    mode: 'light',
    previewPrimary: '#1d4ed8',
    previewSidebar: '#0f172a',
    previewBg: '#f8fafc',
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    category: 'High Contrast',
    mode: 'contrast',
    previewPrimary: '#000000',
    previewSidebar: '#000000',
    previewBg: '#ffffff',
  },
];

export function getThemeDefinition(id: AppThemeId): ThemeDefinition {
  return THEME_OPTIONS.find((t) => t.id === id) ?? THEME_OPTIONS[0];
}
