import React, { useEffect, useState } from 'react';
import { Cloud, KeyRound, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import {
  hasLocalDeveloperPin,
  setLocalDeveloperPin,
  verifyLocalDeveloperPin,
} from '../services/developerControl';
import { DEVELOPER_EMAIL } from '../services/firebase';

interface DeveloperPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGoogleDeveloperLogin: () => Promise<void>;
  onLocalDeveloperLogin: () => void;
}

export const DeveloperPortalModal: React.FC<DeveloperPortalModalProps> = ({
  isOpen,
  onClose,
  onGoogleDeveloperLogin,
  onLocalDeveloperLogin,
}) => {
  const [pinConfigured, setPinConfigured] = useState<boolean>(() => hasLocalDeveloperPin());
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [error, setError] = useState('');
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [loadingPin, setLoadingPin] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPinConfigured(hasLocalDeveloperPin());
      setPinInput('');
      setConfirmPinInput('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleGoogleDevSignIn = async () => {
    setError('');
    setLoadingCloud(true);
    try {
      await onGoogleDeveloperLogin();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google Developer sign-in failed. Only the authorized developer account can open the global console.'
      );
    } finally {
      setLoadingCloud(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoadingPin(true);
    try {
      if (!pinConfigured) {
        if (pinInput.trim().length < 6) {
          setError('Choose a Developer Master PIN with at least 6 characters.');
          return;
        }
        if (pinInput.trim() !== confirmPinInput.trim()) {
          setError('PIN and confirmation do not match.');
          return;
        }
        await setLocalDeveloperPin(pinInput);
        setPinConfigured(true);
        onLocalDeveloperLogin();
        onClose();
        return;
      }

      const valid = await verifyLocalDeveloperPin(pinInput);
      if (!valid) {
        setError('Incorrect Developer Master PIN.');
        return;
      }
      onLocalDeveloperLogin();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify Developer PIN.');
    } finally {
      setLoadingPin(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dev-portal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 id="dev-portal-title" className="text-sm font-bold text-slate-900">
                Web App Developer Control Portal
              </h2>
              <p className="text-xs text-slate-500">
                Manage app locks, modules &amp; product category blocks
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close developer portal dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Cloud Verified Developer Google Auth */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Global Cloud Developer Sign-In
            </div>
            <button
              type="button"
              disabled={loadingCloud}
              onClick={handleGoogleDevSignIn}
              className="w-full py-2.5 px-4 inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <Cloud className="w-4 h-4 text-teal-400" />
              {loadingCloud ? 'Verifying Developer Account...' : 'Sign in as Developer (Google)'}
            </button>
            <p className="text-[11px] text-slate-500">
              Syncs kill-switches and category blocks globally across devices for{' '}
              <span className="font-mono text-slate-700">{DEVELOPER_EMAIL}</span>.
            </p>
          </div>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              or local device access
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Local Salted PIN Claim / Unlock */}
          <form onSubmit={handlePinSubmit} className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {pinConfigured ? 'Unlock with Developer Master PIN' : 'First-Time Setup: Claim Developer PIN'}
              </span>
              {!pinConfigured && (
                <span className="text-[11px] font-medium text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
                  Not Set Yet
                </span>
              )}
            </div>

            {!pinConfigured && (
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Set a private Developer Master PIN (min. 6 characters) for offline control on this
                  browser. Stored only as a salted SHA-256 hash.
                </span>
              </div>
            )}

            <div>
              <label htmlFor="dev-pin-input" className="sr-only">
                Developer Master PIN
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="dev-pin-input"
                  type="password"
                  autoComplete="off"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder={
                    pinConfigured
                      ? 'Enter Developer Master PIN'
                      : 'Create Developer Master PIN (min 6 chars)'
                  }
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  required
                />
              </div>
            </div>

            {!pinConfigured && (
              <div>
                <label htmlFor="dev-pin-confirm" className="sr-only">
                  Confirm Developer Master PIN
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="dev-pin-confirm"
                    type="password"
                    autoComplete="off"
                    value={confirmPinInput}
                    onChange={(e) => setConfirmPinInput(e.target.value)}
                    placeholder="Confirm Developer Master PIN"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loadingPin}
              className="w-full py-2 px-4 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {loadingPin
                ? 'Verifying...'
                : pinConfigured
                ? 'Open Developer Console'
                : 'Set PIN & Open Developer Console'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
