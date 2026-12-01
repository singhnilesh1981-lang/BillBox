import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppThemeId, THEME_OPTIONS, ThemeDefinition, getThemeDefinition } from './themes';

const THEME_STORAGE_KEY = 'billbox_theme_v1';

interface ThemeContextValue {
  theme: AppThemeId;
  themeDef: ThemeDefinition;
  setTheme: (next: AppThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'teal-classic',
  themeDef: THEME_OPTIONS[0],
  setTheme: () => {},
});

function isValidThemeId(val: string | null): val is AppThemeId {
  return Boolean(val && THEME_OPTIONS.some((t) => t.id === val));
}

function loadInitialTheme(): AppThemeId {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(saved)) {
      return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return 'teal-classic';
}

function applyThemeToDocument(themeId: AppThemeId) {
  const def = getThemeDefinition(themeId);
  document.documentElement.dataset.theme = def.id;
  document.documentElement.dataset.themeMode = def.mode;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<AppThemeId>(() => {
    const initial = loadInitialTheme();
    if (typeof document !== 'undefined') {
      applyThemeToDocument(initial);
    }
    return initial;
  });

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const setTheme = useCallback((next: AppThemeId) => {
    setThemeState(next);
    applyThemeToDocument(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage write issues
    }
  }, []);

  const themeDef = getThemeDefinition(theme);

  return (
    <ThemeContext.Provider value={{ theme, themeDef, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
