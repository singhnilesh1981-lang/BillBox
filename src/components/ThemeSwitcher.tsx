import React from 'react';
import { Check, Palette } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext';
import { AppThemeId, THEME_OPTIONS } from '../theme/themes';

interface ThemeSwitcherProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  variant = 'light',
  compact = false,
}) => {
  const { theme, setTheme } = useTheme();
  const isDark = variant === 'dark';

  if (compact) {
    return (
      <div
        className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 border ${
          isDark
            ? 'bg-slate-800 border-slate-700 text-slate-200'
            : 'bg-slate-100 border-slate-200 text-slate-800'
        }`}
      >
        <Palette
          className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}
          aria-hidden="true"
        />
        <select
          value={theme}
          onChange={(e) => setTheme(e.target.value as AppThemeId)}
          aria-label="Select application theme"
          className={`text-xs font-semibold bg-transparent focus:outline-none cursor-pointer pr-1 ${
            isDark ? 'text-slate-100' : 'text-slate-800'
          }`}
        >
          {THEME_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id} className="bg-white text-slate-900">
              {opt.name}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Select application theme"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
    >
      {THEME_OPTIONS.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(opt.id)}
            className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              active
                ? 'bg-teal-50 border-teal-600 text-slate-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                aria-hidden="true"
                className="w-10 h-10 rounded-lg border border-slate-300 overflow-hidden flex shrink-0"
                style={{ backgroundColor: opt.previewBg }}
              >
                <div className="w-3 h-full" style={{ backgroundColor: opt.previewSidebar }} />
                <div className="flex-1 flex items-center justify-center p-1">
                  <div
                    className="w-4 h-4 rounded-sm"
                    style={{ backgroundColor: opt.previewPrimary }}
                  />
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{opt.name}</div>
                <div className="text-[11px] text-slate-500">{opt.category} Theme</div>
              </div>
            </div>
            {active && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
          </button>
        );
      })}
    </div>
  );
};
