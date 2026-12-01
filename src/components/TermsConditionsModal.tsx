import React, { useEffect } from 'react';
import { FileText, ShieldCheck, Store, X } from 'lucide-react';
import { APP_BRAND } from '../constants/branding';
import { resolveInvoiceTermsForLanguage } from '../constants/terms';
import { useLanguage } from '../i18n/LanguageContext';
import { TERMS_MODAL_CONTENT } from '../i18n/termsTranslations';

interface TermsConditionsModalProps {
  isOpen: boolean;
  shopName: string;
  invoiceTerms?: string;
  onClose: () => void;
}

export const TermsConditionsModal: React.FC<TermsConditionsModalProps> = ({
  isOpen,
  shopName,
  invoiceTerms,
  onClose,
}) => {
  const { language, t } = useLanguage();
  const localeContent = TERMS_MODAL_CONTENT[language] ?? TERMS_MODAL_CONTENT.en;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeInvoiceTerms = resolveInvoiceTermsForLanguage(invoiceTerms, language);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto print:hidden"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-auto shadow-xl"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="terms-modal-title" className="text-base font-bold text-slate-900 truncate">
                {t('termsAndConditions')}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {APP_BRAND.name} · {t('usageAndPrivacySubtitle')} {shopName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div
          dir={language === 'ur' ? 'rtl' : 'ltr'}
          className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-sm text-slate-700 leading-relaxed"
        >
          <section className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Store className="w-4 h-4 text-teal-700 shrink-0" />
              <h3>{localeContent.usageHeading}</h3>
            </div>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              {localeContent.usageRules.map((rule) => (
                <li key={rule.title}>
                  <strong className="text-slate-800">{rule.title}:</strong> {rule.body}
                </li>
              ))}
            </ul>
          </section>

          {activeInvoiceTerms && (
            <section className="space-y-2 pt-4 border-t border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">
                {localeContent.invoiceHeading} ({shopName})
              </h3>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 whitespace-pre-line">
                {activeInvoiceTerms}
              </div>
            </section>
          )}

          <section className="space-y-2 pt-4 border-t border-slate-100">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
              <h3>
                {activeInvoiceTerms ? '3.' : '2.'} {localeContent.privacyHeading}
              </h3>
            </div>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              {localeContent.privacyRules.map((rule) => (
                <li key={rule.title}>
                  <strong className="text-slate-800">{rule.title}:</strong> {rule.body}
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            {t('close')}
          </button>
        </div>
      </div>
    </div>
  );
};
