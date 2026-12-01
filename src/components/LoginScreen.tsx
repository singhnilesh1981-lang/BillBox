import React, { useState } from 'react';
import { Cloud, Lock, ShieldAlert, ShieldCheck, User } from 'lucide-react';
import { AuthUser, DeveloperControlPolicy, StaffAccount } from '../types/shop';
import { APP_BRAND } from '../constants/branding';
import { useLanguage } from '../i18n/LanguageContext';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';

interface LoginScreenProps {
  activeShopName: string;
  staffAccounts: StaffAccount[];
  developerPolicy: DeveloperControlPolicy;
  onLogin: (user: AuthUser) => void;
  onGoogleCloudLogin: () => Promise<void>;
  onOpenTerms: () => void;
  onOpenDeveloperPortal: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  activeShopName,
  staffAccounts,
  developerPolicy,
  onLogin,
  onGoogleCloudLogin,
  onOpenTerms,
  onOpenDeveloperPortal,
}) => {
  const { t } = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [cloudLoading, setCloudLoading] = useState(false);

  const ownerBlocked = Boolean(developerPolicy.blockOwnerApp);
  const staffBlocked = Boolean(developerPolicy.blockStaffApp);
  const blockNotice =
    developerPolicy.blockReason ||
    'Access has been temporarily suspended by the Web App Developer.';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const key = username.trim().toLowerCase();

    if (key === 'admin' && password === '1234') {
      if (ownerBlocked) {
        setError(`Owner access is blocked by the Web App Developer: ${blockNotice}`);
        return;
      }
      setError('');
      onLogin({
        username: 'admin',
        role: 'owner',
        displayName: 'Shop Owner',
      });
      return;
    }

    const matchedStaff = staffAccounts.find(
      (s) => s.username.trim().toLowerCase() === key && s.pinCode === password
    );

    if (matchedStaff) {
      if (staffBlocked) {
        setError(`Staff access is blocked by the Web App Developer: ${blockNotice}`);
        return;
      }
      if (!matchedStaff.active) {
        setError('This staff account is currently deactivated. Contact the Shop Owner.');
        return;
      }
      setError('');
      onLogin({
        username: matchedStaff.username,
        role: 'staff',
        displayName: matchedStaff.displayName,
      });
      return;
    }

    setError('Invalid username or password. Please check your role credentials.');
  };

  const quickLogin = (role: 'owner' | 'staff') => {
    if (role === 'owner') {
      if (ownerBlocked) {
        setError(`Owner access is blocked by the Web App Developer: ${blockNotice}`);
        return;
      }
      setUsername('admin');
      setPassword('1234');
      setError('');
      onLogin({
        username: 'admin',
        role: 'owner',
        displayName: 'Shop Owner',
      });
      return;
    }

    if (staffBlocked) {
      setError(`Staff access is blocked by the Web App Developer: ${blockNotice}`);
      return;
    }

    const activeStaff =
      staffAccounts.find((s) => s.username.toLowerCase() === 'staff' && s.active) ??
      staffAccounts.find((s) => s.active);

    if (!activeStaff) {
      setError('No active staff account found. Sign in as Owner to enable a staff account.');
      return;
    }

    setUsername(activeStaff.username);
    setPassword(activeStaff.pinCode);
    setError('');
    onLogin({
      username: activeStaff.username,
      role: 'staff',
      displayName: activeStaff.displayName,
    });
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setCloudLoading(true);
    try {
      await onGoogleCloudLogin();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google Cloud Sign-In failed. Please try again.'
      );
    } finally {
      setCloudLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex flex-wrap items-center justify-end gap-2 mb-3">
          <ThemeSwitcher compact />
          <LanguageSwitcher compact />
        </div>

        {/* Locked Application Branding */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-44 h-24 rounded-xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center mb-3">
            <img
              src={APP_BRAND.logoUrl}
              alt={APP_BRAND.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.75]"
            />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{APP_BRAND.name}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t('appTagline')} · {t('activeShop')}:{' '}
            <span className="font-medium text-slate-700">{activeShopName}</span>
          </p>
        </div>

        {(ownerBlocked || staffBlocked) && (
          <div
            role="status"
            className="mb-4 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
          >
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {ownerBlocked && staffBlocked
                  ? 'Web App Blocked by Developer'
                  : ownerBlocked
                  ? 'Owner Portal Blocked by Developer'
                  : 'Staff POS Blocked by Developer'}
              </div>
              <div className="mt-0.5 text-red-700">{blockNotice}</div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t('loginUsername')}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('loginUsernamePlaceholder')}
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 mb-1.5">
              {t('loginPassword')}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('loginPasswordPlaceholder')}
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                required
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 px-4 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {t('signIn')}
          </button>
        </form>

        {/* Cloud Sync Google Sign-In */}
        <div className="mt-4">
          <button
            type="button"
            disabled={cloudLoading}
            onClick={handleGoogleSignIn}
            className="w-full py-2.5 px-4 inline-flex items-center justify-center gap-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
          >
            <Cloud className="w-4 h-4 text-teal-700" />
            {cloudLoading ? t('connectingCloudSync') : t('signInWithGoogle')}
          </button>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-500 mb-3">{t('quickRoleSignIn')}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => quickLogin('owner')}
              className={`flex flex-col items-start p-3 rounded-lg border transition-colors text-left cursor-pointer ${
                ownerBlocked
                  ? 'border-red-200 bg-red-50/50 opacity-75'
                  : 'border-slate-200 hover:border-teal-700 hover:bg-teal-50/40'
              }`}
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                {t('roleOwner')}
              </span>
              <span className="text-xs font-mono text-slate-500 mt-1">
                {ownerBlocked ? 'Blocked by Developer' : 'admin / 1234'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => quickLogin('staff')}
              className={`flex flex-col items-start p-3 rounded-lg border transition-colors text-left cursor-pointer ${
                staffBlocked
                  ? 'border-red-200 bg-red-50/50 opacity-75'
                  : 'border-slate-200 hover:border-slate-400 hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <User className="w-4 h-4 text-slate-600 shrink-0" />
                {t('roleStaff')}
              </span>
              <span className="text-xs font-mono text-slate-500 mt-1">
                {staffBlocked ? 'Blocked by Developer' : 'staff / 1234'}
              </span>
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-3 leading-relaxed">
            {t('loginRoleSummary')}
          </p>
        </div>
      </div>

      <footer className="mt-6 text-center text-xs text-slate-500 flex flex-wrap items-center justify-center gap-2">
        <span>{APP_BRAND.name} · {t('appTagline')}</span>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={onOpenTerms}
          className="font-medium text-slate-700 hover:text-teal-700 underline underline-offset-2 cursor-pointer"
        >
          {t('termsAndConditions')}
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={onOpenDeveloperPortal}
          className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
        >
          Developer Portal
        </button>
      </footer>
    </div>
  );
};
