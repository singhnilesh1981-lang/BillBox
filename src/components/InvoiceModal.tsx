import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, MessageCircle, Printer, X } from 'lucide-react';
import { SaleInvoice, ShopSettings } from '../types/shop';
import {
  buildUpiPaymentUri,
  buildWhatsAppInvoiceText,
  buildWhatsAppInvoiceUrl,
  formatCurrency,
  formatDisplayDate,
} from '../services/storage';
import { resolveInvoiceTermsForLanguage } from '../constants/terms';
import { useLanguage } from '../i18n/LanguageContext';
import { AppLanguage, LANGUAGE_OPTIONS, TranslationKey, translate } from '../i18n/translations';

type PrintFormat = 'a4' | 'thermal-80' | 'thermal-58';

interface InvoiceModalProps {
  invoice: SaleInvoice;
  settings: ShopSettings;
  autoPrint?: boolean;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  invoice,
  settings,
  autoPrint = false,
  onClose,
}) => {
  const { language, t } = useLanguage();
  const [billLang, setBillLang] = useState<AppLanguage>(language);

  useEffect(() => {
    setBillLang(language);
  }, [language]);

  const bt = (key: TranslationKey) => translate(billLang, key);
  const [copied, setCopied] = useState(false);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('a4');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const autoPrintedIdRef = useRef<string | null>(null);
  const afterPrintCleanupRef = useRef<(() => void) | null>(null);
  const sym = settings.currencySymbol;
  const whatsappUrl = buildWhatsAppInvoiceUrl(invoice, settings);

  const billShopName = invoice.billShopName || settings.shopName;
  const billShopLogo =
    invoice.billShopLogo !== undefined ? invoice.billShopLogo : settings.shopLogo;
  const billAddress =
    invoice.billAddress !== undefined ? invoice.billAddress : settings.address;
  const billPhone = invoice.billPhone !== undefined ? invoice.billPhone : settings.phone;
  const billGstin = invoice.billGstin !== undefined ? invoice.billGstin : settings.gstin;
  const billUpiId = invoice.billUpiId !== undefined ? invoice.billUpiId : settings.upiId;
  const invoiceTerms = resolveInvoiceTermsForLanguage(settings.invoiceTerms, billLang);

  const qrAmount =
    invoice.paymentMode === 'Udhar' && invoice.balanceDue > 0
      ? invoice.balanceDue
      : invoice.grandTotal;

  // Generate scannable UPI QR Code when Shop UPI ID is set
  useEffect(() => {
    if (!billUpiId || invoice.status === 'returned') {
      setUpiQrDataUrl('');
      return;
    }
    const upiUri = buildUpiPaymentUri(
      billUpiId,
      billShopName,
      qrAmount,
      `Bill ${invoice.invoiceNumber}`
    );
    let active = true;
    QRCode.toDataURL(upiUri, { width: 140, margin: 1 })
      .then((url) => {
        if (active) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (active) setUpiQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [billUpiId, billShopName, qrAmount, invoice.invoiceNumber, invoice.status]);

  // Automatically trigger browser's native print dialog when generating a new bill
  useEffect(() => {
    if (!autoPrint) return;
    if (autoPrintedIdRef.current === invoice.id) return;
    autoPrintedIdRef.current = invoice.id;

    const rafId = window.requestAnimationFrame(() => {
      window.print();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [autoPrint, invoice.id]);

  useEffect(() => {
    return () => {
      if (afterPrintCleanupRef.current) {
        afterPrintCleanupRef.current();
      }
    };
  }, []);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppInvoiceText(invoice, settings));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handlePrintAndClose = () => {
    if (afterPrintCleanupRef.current) {
      afterPrintCleanupRef.current();
    }

    const onAfterPrint = () => {
      window.removeEventListener('afterprint', onAfterPrint);
      afterPrintCleanupRef.current = null;
      onClose();
    };

    window.addEventListener('afterprint', onAfterPrint);
    afterPrintCleanupRef.current = () => {
      window.removeEventListener('afterprint', onAfterPrint);
    };

    window.print();
  };

  const isThermal = printFormat !== 'a4';
  const thermalClass =
    printFormat === 'thermal-80'
      ? 'print-thermal-80 max-w-[340px] mx-auto font-mono text-xs'
      : printFormat === 'thermal-58'
      ? 'print-thermal-58 max-w-[260px] mx-auto font-mono text-[11px]'
      : '';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl overflow-hidden my-auto">
        {/* Modal Action Toolbar (Hidden when printing) */}
        <div className="no-print flex flex-col gap-3 px-5 py-3.5 bg-slate-50 border-b border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold text-slate-900">
              {t('customerInvoice')} · <span className="font-mono">{invoice.invoiceNumber}</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrintAndClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('printAndClose')}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {t('printSavePdf')}
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>

              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? t('copied') : t('copyText')}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Paper / Receipt Format & Bill Language Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
            <div className="flex items-center gap-2">
              <label
                htmlFor="invoice-bill-language"
                className="text-xs font-medium text-slate-500"
              >
                {t('billLanguage')}:
              </label>
              <select
                id="invoice-bill-language"
                value={billLang}
                onChange={(e) => setBillLang(e.target.value as AppLanguage)}
                className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 cursor-pointer"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.nativeName} ({opt.englishName})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">{t('printLayout')}:</span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
                {(
                  [
                    { id: 'a4', label: 'A4 Invoice' },
                    { id: 'thermal-80', label: '80mm Thermal' },
                    { id: 'thermal-58', label: '58mm Thermal' },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setPrintFormat(fmt.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      printFormat === fmt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Printable Customer Invoice Sheet */}
        <div
          id="printable-invoice"
          className={`bg-white text-slate-900 ${isThermal ? `p-4 border border-dashed border-slate-300 my-4 ${thermalClass}` : 'p-6 sm:p-8'}`}
        >
          {invoice.status === 'returned' && (
            <div className="mb-4 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-center text-xs font-bold text-red-700 uppercase tracking-wider">
              Returned / Cancelled Invoice {invoice.returnReason ? `— ${invoice.returnReason}` : ''}
            </div>
          )}

          {isThermal ? (
            /* Thermal Receipt Compact Layout */
            <div>
              <div className="text-center pb-3 border-b border-dashed border-slate-400">
                {billShopLogo && (
                  <div className="w-12 h-12 mx-auto mb-1.5 flex items-center justify-center overflow-hidden">
                    <img
                      src={billShopLogo}
                      alt={`${billShopName} logo`}
                      referrerPolicy="no-referrer"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                )}
                <div className="font-bold text-sm">{billShopName}</div>
                {billAddress && <div className="text-[10px] text-slate-600 mt-0.5">{billAddress}</div>}
                {billPhone && <div className="text-[10px] text-slate-600">Ph: {billPhone}</div>}
                {billGstin && <div className="text-[10px] text-slate-600">GSTIN: {billGstin}</div>}
              </div>

              <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[11px]">
                <div className="flex justify-between">
                  <span>Inv: {invoice.invoiceNumber}</span>
                  <span>{formatDisplayDate(invoice.date)}</span>
                </div>
                <div>Cust: {invoice.customerName || 'Walk-in Customer'}</div>
                <div>Mode: {invoice.paymentMode}</div>
              </div>

              <table className="w-full text-left border-collapse my-2">
                <thead>
                  <tr className="border-b border-dashed border-slate-400 text-[10px]">
                    <th className="py-1">Item</th>
                    <th className="py-1 text-right">Qty</th>
                    <th className="py-1 text-right">Amt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dotted divide-slate-300">
                  {invoice.items.map((item, idx) => (
                    <tr key={`${item.productId}-${idx}`}>
                      <td className="py-1 pr-1">
                        <div>{item.productName}</div>
                        <div className="text-[10px] text-slate-500">
                          @ {formatCurrency(item.sellingPrice, sym)}
                        </div>
                      </td>
                      <td className="py-1 text-right tabular-nums align-top">{item.quantity}</td>
                      <td className="py-1 text-right tabular-nums font-semibold align-top">
                        {formatCurrency(item.lineTotal, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="pt-2 border-t border-dashed border-slate-400 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatCurrency(invoice.subtotal, sym)}</span>
                </div>
                {invoice.discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span>-{formatCurrency(invoice.discountAmount, sym)}</span>
                  </div>
                )}
                {invoice.gstAmount > 0 && (
                  <div className="flex justify-between">
                    <span>GST ({invoice.gstRate}%)</span>
                    <span>+{formatCurrency(invoice.gstAmount, sym)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-dashed border-slate-400 font-bold text-sm">
                  <span>TOTAL</span>
                  <span>{formatCurrency(invoice.grandTotal, sym)}</span>
                </div>
                {invoice.balanceDue > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span>Paid</span>
                      <span>{formatCurrency(invoice.amountPaid, sym)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-red-700">
                      <span>Balance (Udhar)</span>
                      <span>{formatCurrency(invoice.balanceDue, sym)}</span>
                    </div>
                  </>
                )}
              </div>

              {upiQrDataUrl && (
                <div className="mt-3 pt-2 border-t border-dashed border-slate-400 text-center">
                  <div className="text-[10px] font-semibold mb-1">{bt('scanPayUpi')}</div>
                  <img
                    src={upiQrDataUrl}
                    alt="UPI Payment QR Code"
                    className="w-24 h-24 mx-auto border border-slate-200 p-1 bg-white"
                  />
                  <div className="text-[10px] text-slate-600 mt-1">{billUpiId}</div>
                </div>
              )}

              {invoiceTerms && (
                <div className="mt-3 pt-2 border-t border-dashed border-slate-400 text-[9px] text-slate-600 leading-snug">
                  <div className="font-bold uppercase tracking-wider text-slate-800 mb-0.5">
                    {bt('termsAndConditions')}
                  </div>
                  <div className="whitespace-pre-line">{invoiceTerms}</div>
                </div>
              )}

              <div className="mt-2.5 pt-2 border-t border-dashed border-slate-400 text-center text-[10px] text-slate-500">
                {bt('thankYouVisitAgain')}
              </div>
            </div>
          ) : (
            /* Standard A4 Tax Invoice Layout */
            <div>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="flex items-start gap-3.5">
                  {billShopLogo && (
                    <div className="w-16 h-16 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0 p-1">
                      <img
                        src={billShopLogo}
                        alt={`${billShopName} logo`}
                        referrerPolicy="no-referrer"
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                  )}
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">{billShopName}</h2>
                    {billAddress && <p className="text-xs text-slate-600 mt-1">{billAddress}</p>}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1">
                      {billPhone && <span>Ph: {billPhone}</span>}
                      {billPhone && billGstin && <span aria-hidden="true">·</span>}
                      {billGstin && <span className="font-mono">GSTIN: {billGstin}</span>}
                    </div>
                  </div>
                </div>

                <div className="sm:text-right shrink-0">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {bt('taxInvoice')}
                  </div>
                  <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                    {invoice.invoiceNumber}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {formatDisplayDate(invoice.date)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-b border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500">{bt('billedTo')}: </span>
                  <span className="font-semibold text-slate-900">
                    {invoice.customerName || bt('walkInCustomer')}
                  </span>
                  {invoice.customerPhone && (
                    <span className="text-slate-600 ml-2 font-mono">({invoice.customerPhone})</span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-slate-600">
                  <span>
                    {bt('paymentLabel')}: <strong className="text-slate-900">{invoice.paymentMode}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {bt('billedBy')}: <strong className="text-slate-800">{invoice.createdByName}</strong>
                  </span>
                </div>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 pr-3">#</th>
                      <th className="py-2.5 pr-3">{bt('itemDescription')}</th>
                      <th className="py-2.5 px-3 text-right">{bt('qtyShort')}</th>
                      <th className="py-2.5 px-3 text-right">{bt('rateLabel')}</th>
                      <th className="py-2.5 pl-3 text-right">{bt('amountLabel')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {invoice.items.map((item, index) => (
                      <tr key={`${item.productId}-${index}`}>
                        <td className="py-2.5 pr-3 text-xs text-slate-500 tabular-nums">
                          {index + 1}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{item.productName}</div>
                          <div className="text-xs font-mono text-slate-500">{item.sku}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {item.quantity}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(item.sellingPrice, sym)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(item.lineTotal, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                {upiQrDataUrl ? (
                  <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <img
                      src={upiQrDataUrl}
                      alt="UPI QR Code"
                      className="w-20 h-20 bg-white border border-slate-200 rounded p-1 shrink-0"
                    />
                    <div className="text-xs space-y-0.5">
                      <div className="font-bold text-slate-900">{bt('scanPayUpi')}</div>
                      <div className="font-mono text-slate-600">{billUpiId}</div>
                      <div className="font-mono font-semibold text-teal-800">
                        {formatCurrency(qrAmount, sym)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div />
                )}

                <div className="w-full sm:w-72 space-y-2 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>{bt('subtotal')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(invoice.subtotal, sym)}
                    </span>
                  </div>
                  {invoice.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>
                        {bt('discount')}{' '}
                        {invoice.discountType === 'percent' ? `(${invoice.discountValue}%)` : ''}
                      </span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrency(invoice.discountAmount, sym)}
                      </span>
                    </div>
                  )}
                  {invoice.gstAmount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>GST ({invoice.gstRate}%)</span>
                      <span className="font-mono tabular-nums">
                        +{formatCurrency(invoice.gstAmount, sym)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2.5 border-t border-slate-300 text-base font-bold text-slate-900">
                    <span>{bt('grandTotal')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(invoice.grandTotal, sym)}
                    </span>
                  </div>
                  {invoice.balanceDue > 0 && (
                    <>
                      <div className="flex justify-between text-xs text-slate-600">
                        <span>{bt('paidNow')}</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrency(invoice.amountPaid, sym)}
                        </span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-red-600">
                        <span>{bt('balanceDueUdhar')}</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrency(invoice.balanceDue, sym)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-8 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="flex-1 min-w-0">
                  {invoiceTerms && (
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                        {bt('termsAndConditions')}
                      </div>
                      <p className="text-xs text-slate-500 whitespace-pre-line leading-relaxed">
                        {invoiceTerms}
                      </p>
                    </div>
                  )}
                </div>
                <div className="sm:text-right shrink-0 text-xs text-slate-500">
                  <div className="font-semibold text-slate-700">{billShopName}</div>
                  <div className="mt-1">{bt('thankYouBusiness')}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
