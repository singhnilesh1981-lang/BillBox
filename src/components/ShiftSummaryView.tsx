import React, { useMemo, useState } from 'react';
import { Banknote, CreditCard, Printer, QrCode, Receipt, RotateCcw, Wallet } from 'lucide-react';
import { AuthUser, CustomerAccount, SaleInvoice, ShopSettings } from '../types/shop';
import { formatCurrency, formatDisplayDate, getTodayISO } from '../services/storage';
import { useLanguage } from '../i18n/LanguageContext';

interface ShiftSummaryViewProps {
  user: AuthUser;
  settings: ShopSettings;
  sales: SaleInvoice[];
  customers: CustomerAccount[];
}

export const ShiftSummaryView: React.FC<ShiftSummaryViewProps> = ({
  user,
  settings,
  sales,
  customers,
}) => {
  const { t } = useLanguage();
  const sym = settings.currencySymbol;
  const isOwner = user.role === 'owner';

  const [selectedDate, setSelectedDate] = useState(getTodayISO());
  const [cashierFilter, setCashierFilter] = useState<string>('ALL');

  const cashierOptions = useMemo(() => {
    const names = new Set<string>();
    for (const s of sales) {
      if (s.createdByName) names.add(s.createdByName);
    }
    return Array.from(names).sort();
  }, [sales]);

  // Strict RBAC: Staff sees ONLY bills & collections handled by their own counter user
  const shiftSales = useMemo(() => {
    return sales.filter((inv) => {
      if (inv.date !== selectedDate) return false;
      if (!isOwner) {
        return inv.createdByName === user.displayName;
      }
      if (cashierFilter !== 'ALL') {
        return inv.createdByName === cashierFilter;
      }
      return true;
    });
  }, [sales, selectedDate, isOwner, user.displayName, cashierFilter]);

  const shiftKhataCollections = useMemo(() => {
    const list: {
      id: string;
      customerName: string;
      amount: number;
      mode: 'Cash' | 'UPI' | 'Card';
      receivedBy: string;
      note: string;
    }[] = [];

    for (const c of customers) {
      for (const pay of c.payments) {
        if (pay.date !== selectedDate) continue;
        if (!isOwner && pay.receivedBy !== user.displayName) continue;
        if (isOwner && cashierFilter !== 'ALL' && pay.receivedBy !== cashierFilter) continue;
        list.push({
          id: pay.id,
          customerName: c.name,
          amount: pay.amount,
          mode: pay.mode,
          receivedBy: pay.receivedBy,
          note: pay.note,
        });
      }
    }
    return list;
  }, [customers, selectedDate, isOwner, user.displayName, cashierFilter]);

  const metrics = useMemo(() => {
    const completed = shiftSales.filter((s) => s.status !== 'returned');
    const returned = shiftSales.filter((s) => s.status === 'returned');

    let cashFromBills = 0;
    let upiFromBills = 0;
    let cardFromBills = 0;
    let newUdharDue = 0;
    let totalBilled = 0;

    for (const inv of completed) {
      totalBilled += inv.grandTotal;
      if (inv.paymentMode === 'Cash') {
        cashFromBills += inv.amountPaid;
      } else if (inv.paymentMode === 'UPI') {
        upiFromBills += inv.amountPaid;
      } else if (inv.paymentMode === 'Card') {
        cardFromBills += inv.amountPaid;
      } else if (inv.paymentMode === 'Udhar') {
        // Any upfront partial payment during an Udhar bill is counted in Cash drawer
        cashFromBills += inv.amountPaid;
        newUdharDue += inv.balanceDue;
      }
    }

    let khataCash = 0;
    let khataUpi = 0;
    let khataCard = 0;
    for (const pay of shiftKhataCollections) {
      if (pay.mode === 'Cash') khataCash += pay.amount;
      if (pay.mode === 'UPI') khataUpi += pay.amount;
      if (pay.mode === 'Card') khataCard += pay.amount;
    }

    const totalCash = Math.round((cashFromBills + khataCash) * 100) / 100;
    const totalUpi = Math.round((upiFromBills + khataUpi) * 100) / 100;
    const totalCard = Math.round((cardFromBills + khataCard) * 100) / 100;
    const totalDrawerCollection = Math.round((totalCash + totalUpi + totalCard) * 100) / 100;

    return {
      completedCount: completed.length,
      returnedCount: returned.length,
      totalBilled,
      totalCash,
      totalUpi,
      totalCard,
      newUdharDue,
      totalDrawerCollection,
    };
  }, [shiftSales, shiftKhataCollections]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('shiftTitle')}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isOwner
              ? `Counter cash, UPI, card, and Udhar reconciliation · ${formatDisplayDate(selectedDate)}`
              : `Your counter shift reconciliation (${user.displayName}) · ${formatDisplayDate(selectedDate)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />

          {isOwner && (
            <select
              value={cashierFilter}
              onChange={(e) => setCashierFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            >
              <option value="ALL">All Cashiers</option>
              {cashierOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer print:hidden"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('printShiftReport')}
          </button>
        </div>
      </div>

      {/* Counter Reconciliation Cards (Zero Purchase/Profit exposure) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-slate-900 text-white rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-300">
            <span>Total Collected</span>
            <Wallet className="w-4 h-4 text-teal-400" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1.5">
            {formatCurrency(metrics.totalDrawerCollection, sym)}
          </div>
          <div className="text-xs text-slate-400 mt-1.5">
            {metrics.completedCount} {metrics.completedCount === 1 ? 'bill' : 'bills'} ·{' '}
            {shiftKhataCollections.length} khata receipts
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Cash in Drawer</span>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(metrics.totalCash, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">Cash bills + cash khata</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>UPI Received</span>
            <QrCode className="w-4 h-4 text-teal-700" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(metrics.totalUpi, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">QR &amp; UPI transfers</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Card Payments</span>
            <CreditCard className="w-4 h-4 text-slate-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(metrics.totalCard, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">POS card swipes</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>New Udhar Credit</span>
            <RotateCcw className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1.5">
            {formatCurrency(metrics.newUdharDue, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {metrics.returnedCount} returned{' '}
            {metrics.returnedCount === 1 ? 'bill' : 'bills'} in shift
          </div>
        </div>
      </div>

      {/* Shift Bills & Khata Receipts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-slate-500" />
              <h2 className="text-base font-bold text-slate-900">Shift Invoices</h2>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              Billed: {formatCurrency(metrics.totalBilled, sym)}
            </span>
          </div>

          {shiftSales.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No invoices recorded for this shift date.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Invoice</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Cashier</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4 text-right">Paid</th>
                    <th className="py-2.5 px-4 text-right">Bill Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {shiftSales.map((inv) => {
                    const isReturned = inv.status === 'returned';
                    return (
                      <tr
                        key={inv.id}
                        className={isReturned ? 'bg-red-50/40 text-slate-500' : 'hover:bg-slate-50/60'}
                      >
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {inv.invoiceNumber}
                          {isReturned && (
                            <span className="text-[11px] font-sans font-semibold text-red-600">
                              {' '}
                              · Returned
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700">
                          {inv.customerName || 'Walk-in Customer'}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">
                          {inv.createdByName}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-medium text-slate-700">
                          {inv.paymentMode}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-emerald-700">
                          {isReturned ? '—' : formatCurrency(inv.amountPaid, sym)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(inv.grandTotal, sym)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Khata Payments Received</h2>
          </div>
          {shiftKhataCollections.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No Udhar repayments received in this shift.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {shiftKhataCollections.map((item) => (
                <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {item.customerName}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {item.mode} · {item.receivedBy}
                      {item.note ? ` · ${item.note}` : ''}
                    </div>
                  </div>
                  <div className="font-mono text-xs font-bold text-emerald-700 tabular-nums shrink-0">
                    +{formatCurrency(item.amount, sym)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
