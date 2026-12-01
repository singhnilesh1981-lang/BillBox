import React, { useMemo, useState } from 'react';
import { Eye, MessageCircle, RotateCcw, Search, X } from 'lucide-react';
import { SaleInvoice, ShopSettings, UserRole } from '../types/shop';
import {
  buildWhatsAppInvoiceUrl,
  formatCurrency,
  formatDisplayDate,
  getMonthStartISO,
  getTodayISO,
} from '../services/storage';
import { useLanguage } from '../i18n/LanguageContext';

interface SalesHistoryViewProps {
  role: UserRole;
  settings: ShopSettings;
  sales: SaleInvoice[];
  onViewInvoice: (invoice: SaleInvoice) => void;
  onReturnInvoice: (invoiceId: string, reason: string) => void;
}

export const SalesHistoryView: React.FC<SalesHistoryViewProps> = ({
  role,
  settings,
  sales,
  onViewInvoice,
  onReturnInvoice,
}) => {
  const { t } = useLanguage();
  const sym = settings.currencySymbol;
  const isOwner = role === 'owner';
  const canReturn = isOwner || settings.staffPermissions.canProcessReturns;

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'month'>('all');
  const [returningInvoice, setReturningInvoice] = useState<SaleInvoice | null>(null);
  const [returnReason, setReturnReason] = useState('');

  const today = getTodayISO();
  const monthStart = getMonthStartISO();

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...sales]
      .filter((inv) => {
        if (dateFilter === 'today' && inv.date !== today) return false;
        if (dateFilter === 'month' && (inv.date < monthStart || inv.date > today)) return false;
        if (!q) return true;
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.paymentMode.toLowerCase().includes(q) ||
          inv.items.some((item) => item.productName.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  }, [sales, search, dateFilter, today, monthStart]);

  // Owner-only summary metrics (excludes returned invoices; never computed/rendered for Staff)
  const ownerSummary = useMemo(() => {
    if (!isOwner) return null;
    return filteredSales.reduce(
      (acc, inv) => {
        if (inv.status === 'returned') {
          acc.returnedCount += 1;
          return acc;
        }
        acc.activeCount += 1;
        acc.totalBilled += inv.grandTotal;
        acc.totalProfit += inv.profit;
        return acc;
      },
      { activeCount: 0, returnedCount: 0, totalBilled: 0, totalProfit: 0 }
    );
  }, [filteredSales, isOwner]);

  const handleConfirmReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningInvoice) return;
    onReturnInvoice(returningInvoice.id, returnReason.trim() || 'Customer Return');
    setReturningInvoice(null);
    setReturnReason('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('salesHistoryTitle')}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isOwner ? t('salesHistoryOwnerSub') : t('salesHistoryStaffSub')}
          </p>
        </div>

        {/* Owner-only inline summary */}
        {isOwner && ownerSummary && (
          <div className="flex flex-wrap items-center gap-4 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm">
            <div>
              <span className="text-slate-500">Active Bills: </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {ownerSummary.activeCount}
              </span>
              {ownerSummary.returnedCount > 0 && (
                <span className="text-xs text-red-600 ml-1">
                  ({ownerSummary.returnedCount} returned)
                </span>
              )}
            </div>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div>
              <span className="text-slate-500">Total Billed: </span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {formatCurrency(ownerSummary.totalBilled, sym)}
              </span>
            </div>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <div>
              <span className="text-slate-500">Profit Earned: </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  ownerSummary.totalProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {formatCurrency(ownerSummary.totalProfit, sym)}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, customer, payment mode, or item..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'all', label: t('allTime') },
                { id: 'today', label: t('today') },
                { id: 'month', label: t('thisMonth') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  dateFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filteredSales.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No invoices found for the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Items Sold</th>
                  <th className="py-3 px-4">Payment</th>
                  <th className="py-3 px-4 text-right">Total Amount</th>
                  {isOwner && <th className="py-3 px-4 text-right">Profit Earned</th>}
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredSales.map((inv) => {
                  const waUrl = buildWhatsAppInvoiceUrl(inv, settings);
                  const isReturned = inv.status === 'returned';
                  return (
                    <tr
                      key={inv.id}
                      className={`transition-colors align-top ${
                        isReturned ? 'bg-red-50/35 text-slate-500' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {formatDisplayDate(inv.date)}
                        </div>
                        {isReturned && (
                          <div className="text-[11px] font-semibold text-red-600 mt-0.5">
                            Returned{inv.returnReason ? ` · ${inv.returnReason}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {inv.customerName || 'Walk-in Customer'}
                        </div>
                        {inv.customerPhone && (
                          <div className="text-xs font-mono text-slate-500 mt-0.5">
                            {inv.customerPhone}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <ul className="space-y-0.5 text-xs text-slate-700">
                          {inv.items.map((item, idx) => (
                            <li key={`${item.productId}-${idx}`} className="tabular-nums">
                              <span className="font-medium text-slate-900">{item.productName}</span>{' '}
                              <span className="text-slate-500 font-mono">
                                ({item.quantity} × {formatCurrency(item.sellingPrice, sym)})
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-xs font-semibold text-slate-800">{inv.paymentMode}</div>
                        {!isReturned && inv.balanceDue > 0 && (
                          <div className="text-[11px] font-mono text-amber-700 mt-0.5 tabular-nums">
                            Due: {formatCurrency(inv.balanceDue, sym)}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          isReturned ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {formatCurrency(inv.grandTotal, sym)}
                      </td>
                      {isOwner && (
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            isReturned
                              ? 'text-slate-400 line-through'
                              : inv.profit >= 0
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          {formatCurrency(inv.profit, sym)}
                        </td>
                      )}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewInvoice(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Invoice
                          </button>
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Share ${inv.invoiceNumber} on WhatsApp`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WhatsApp
                          </a>
                          {canReturn && !isReturned && (
                            <button
                              type="button"
                              onClick={() => {
                                setReturningInvoice(inv);
                                setReturnReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Return
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Return / Cancel Bill Confirmation Modal */}
      {returningInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-red-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Return / Cancel {returningInvoice.invoiceNumber}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReturningInvoice(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReturn} className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Confirming this sales return will mark{' '}
                <strong className="font-mono text-slate-900">{returningInvoice.invoiceNumber}</strong>{' '}
                ({formatCurrency(returningInvoice.grandTotal, sym)}) as <strong>Returned</strong>,
                restore all sold item quantities back into inventory stock, and adjust any pending
                Udhar balance.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Return Reason (Optional)
                </label>
                <input
                  type="text"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="e.g. Defective unit / Customer exchanged"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReturningInvoice(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Keep Bill
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                >
                  Confirm Return &amp; Restore Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

