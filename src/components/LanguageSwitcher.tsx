import React from 'react';
import { Check, Languages } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { AppLanguage, LANGUAGE_OPTIONS } from '../i18n/translations';

interface LanguageSwitcherProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  variant = 'light',
  compact = false,
}) => {
  const { language, setLanguage } = useLanguage();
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
        <Languages
          className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}
          aria-hidden="true"
        />
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as AppLanguage)}
          aria-label="Select application language"
          className={`text-xs font-semibold bg-transparent focus:outline-none cursor-pointer pr-1 ${
            isDark ? 'text-slate-100' : 'text-slate-800'
          }`}
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option
              key={opt.id}
              value={opt.id}
              className="bg-white text-slate-900"
            >
              {opt.nativeName}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Select application language"
      className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5"
    >
      {LANGUAGE_OPTIONS.map((opt) => {
        const active = language === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setLanguage(opt.id)}
            className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
              active
                ? 'bg-teal-50 border-teal-600 text-teal-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{opt.nativeName}</div>
              <div className="text-[11px] text-slate-500 truncate">{opt.englishName}</div>
            </div>
            {active && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
          </button>
        );
      })}
    </div>
  );
};
