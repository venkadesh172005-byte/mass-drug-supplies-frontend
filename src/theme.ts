import db from './db';

export interface ThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  sidebar: string;
  header: string;
  button: string;
  buttonText: string;
  cardBackground: string;
  tableHeader: string;
  tableRow: string;
  text: string;
  border: string;
  hover: string;
  activeMenu: string;
}

export type ThemePresetId = 'pink' | 'blue' | 'green' | 'purple' | 'light' | 'dark' | 'custom';

export const THEME_PRESETS: Record<Exclude<ThemePresetId, 'custom'>, { label: string; colors: ThemeColors }> = {
  pink: {
    label: 'Pink (Logo Rose & Indigo)',
    colors: {
      primary: '#be185d',
      secondary: '#9d174d',
      accent: '#0d6fa6',
      background: '#fdf2f6',
      sidebar: '#4c1030',
      header: '#ffffff',
      button: '#be185d',
      buttonText: '#ffffff',
      cardBackground: '#ffffff',
      tableHeader: '#fce7f0',
      tableRow: '#ffffff',
      text: '#1f1720',
      border: '#f3d5e2',
      hover: '#fdf2f6',
      activeMenu: '#831843',
    },
  },
  light: {
    label: 'Light (Logo Blue & Indigo)',
    colors: {
      primary: '#0d6fa6',
      secondary: '#292884',
      accent: '#e5c0c9',
      background: '#f4f8fc',
      sidebar: '#1e2268',
      header: '#ffffff',
      button: '#0d6fa6',
      buttonText: '#ffffff',
      cardBackground: '#ffffff',
      tableHeader: '#eef5fb',
      tableRow: '#ffffff',
      text: '#141b2d',
      border: '#dce8f3',
      hover: '#f0f7fc',
      activeMenu: '#0d6fa6',
    },
  },
  dark: {
    label: 'Dark (Midnight Indigo & Rose)',
    colors: {
      primary: '#f472b6',
      secondary: '#38bdf8',
      accent: '#91c5ea',
      background: '#0d101b',
      sidebar: '#131729',
      header: '#161b2e',
      button: '#db2777',
      buttonText: '#ffffff',
      cardBackground: '#161b2e',
      tableHeader: '#1e253e',
      tableRow: '#161b2e',
      text: '#f1f5f9',
      border: '#28314d',
      hover: '#1e253e',
      activeMenu: '#831843',
    },
  },
  blue: {
    label: 'Corporate Blue',
    colors: {
      primary: '#1d4ed8',
      secondary: '#1e40af',
      accent: '#2563eb',
      background: '#f1f5f9',
      sidebar: '#0f172a',
      header: '#ffffff',
      button: '#1d4ed8',
      buttonText: '#ffffff',
      cardBackground: '#ffffff',
      tableHeader: '#eff6ff',
      tableRow: '#ffffff',
      text: '#0f172a',
      border: '#dbeafe',
      hover: '#f8fafc',
      activeMenu: '#1e3a8a',
    },
  },
  green: {
    label: 'Classic Pharma Green',
    colors: {
      primary: '#157b58',
      secondary: '#106447',
      accent: '#157b58',
      background: '#f5f7f6',
      sidebar: '#18392c',
      header: '#ffffff',
      button: '#157b58',
      buttonText: '#ffffff',
      cardBackground: '#ffffff',
      tableHeader: '#f8faf9',
      tableRow: '#ffffff',
      text: '#17231f',
      border: '#e8eeea',
      hover: '#f6f9f7',
      activeMenu: '#2a5a43',
    },
  },
  purple: {
    label: 'Royal Purple',
    colors: {
      primary: '#7e22ce',
      secondary: '#6b21a8',
      accent: '#9333ea',
      background: '#faf5ff',
      sidebar: '#3b0764',
      header: '#ffffff',
      button: '#7e22ce',
      buttonText: '#ffffff',
      cardBackground: '#ffffff',
      tableHeader: '#f3e8ff',
      tableRow: '#ffffff',
      text: '#1e1b2e',
      border: '#e9d5ff',
      hover: '#faf5ff',
      activeMenu: '#581c87',
    },
  },
};

const STORAGE_KEY = 'medledger.custom-theme-v2';

export interface SavedThemeConfig {
  preset: ThemePresetId;
  colors: ThemeColors;
}

export function getSavedThemeConfig(): SavedThemeConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedThemeConfig>;
      if (parsed.colors) {
        return {
          preset: parsed.preset ?? 'pink',
          colors: { ...THEME_PRESETS.pink.colors, ...parsed.colors },
        };
      }
    }
  } catch {
    // ignore
  }
  return { preset: 'pink', colors: { ...THEME_PRESETS.pink.colors } };
}

export function applyThemeColors(colors: ThemeColors, preset: ThemePresetId = 'pink') {
  const root = document.documentElement;
  root.dataset.theme = preset === 'dark' ? 'dark' : 'light';
  root.style.setProperty('--green', colors.primary);
  root.style.setProperty('--green-dark', colors.secondary);
  root.style.setProperty('--accent', colors.accent);
  root.style.setProperty('--page', colors.background);
  root.style.setProperty('--sidebar-bg', colors.sidebar);
  root.style.setProperty('--header-bg', colors.header);
  root.style.setProperty('--btn-bg', colors.button);
  root.style.setProperty('--btn-text', colors.buttonText);
  root.style.setProperty('--surface', colors.cardBackground);
  root.style.setProperty('--surface-soft', colors.tableHeader);
  root.style.setProperty('--table-row-bg', colors.tableRow);
  root.style.setProperty('--ink', colors.text);
  root.style.setProperty('--line', colors.border);
  root.style.setProperty('--hover-bg', colors.hover);
  root.style.setProperty('--active-menu-bg', colors.activeMenu);
}

export async function saveThemeConfig(config: SavedThemeConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  applyThemeColors(config.colors, config.preset);
  await db.appSettings.put({
    key: 'theme_config',
    value: JSON.stringify(config),
    updated_at: new Date().toISOString(),
  });
}

export async function loadAndApplyThemeFromDb() {
  const local = getSavedThemeConfig();
  applyThemeColors(local.colors, local.preset);
  try {
    const row = await db.appSettings.get('theme_config');
    if (row?.value) {
      const parsed = JSON.parse(row.value) as SavedThemeConfig;
      if (parsed?.colors) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        applyThemeColors(parsed.colors, parsed.preset);
      }
    }
  } catch {
    // fallback to local
  }
}
