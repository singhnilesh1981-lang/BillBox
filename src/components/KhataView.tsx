import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  IndianRupee,
  MessageCircle,
  Search,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { CustomerAccount, SaleInvoice, ShopSettings } from '../types/shop';
import { formatCurrency, formatDisplayDate, getTodayISO } from '../services/storage';
import { useLanguage } from '../i18n/LanguageContext';

interface KhataViewProps {
  settings: ShopSettings;
  customers: CustomerAccount[];
  sales: SaleInvoice[];
  onRecordPayment: (
    customerId: string,
    payload: {
      amount: number;
      mode: 'Cash' | 'UPI' | 'Card';
      date: string;
      note: string;
    }
  ) => void;
}

export const KhataView: React.FC<KhataViewProps> = ({
  settings,
  customers,
  sales,
  onRecordPayment,
}) => {
  const { t } = useLanguage();
  const sym = settings.currencySymbol;
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'pending'>('pending');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [payingCustomer, setPayingCustomer] = useState<CustomerAccount | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');

  const summary = useMemo(() => {
    const activeCustomers = customers.filter((c) => c.totalBilled > 0 || c.balanceDue > 0);
    const pendingCount = activeCustomers.filter((c) => c.balanceDue > 0).length;
    const totalPending = activeCustomers.reduce((acc, c) => acc + c.balanceDue, 0);
    const totalRecovered = activeCustomers.reduce((acc, c) => acc + c.totalPaid, 0);
    return {
      totalCount: activeCustomers.length,
      pendingCount,
      totalPending,
      totalRecovered,
    };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...customers]
      .filter((c) => {
        if (filterMode === 'pending' && c.balanceDue <= 0) return false;
        if (!q) return true;
        return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
      })
      .sort((a, b) => b.balanceDue - a.balanceDue || b.updatedAt.localeCompare(a.updatedAt));
  }, [customers, search, filterMode]);

  const openPaymentModal = (customer: CustomerAccount) => {
    setPayingCustomer(customer);
    setPayAmount(customer.balanceDue.toFixed(2));
    setPayMode('Cash');
    setPayDate(getTodayISO());
    setPayNote('');
    setPayError('');
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCustomer) return;
    const amt = Math.round((Number(payAmount) || 0) * 100) / 100;
    if (amt <= 0) {
      setPayError('Enter a valid payment amount greater than zero.');
      return;
    }
    if (amt > payingCustomer.balanceDue + 0.01) {
      setPayError(
        `Amount cannot exceed pending balance of ${formatCurrency(payingCustomer.balanceDue, sym)}.`
      );
      return;
    }

    onRecordPayment(payingCustomer.id, {
      amount: Math.min(amt, payingCustomer.balanceDue),
      mode: payMode,
      date: payDate,
      note: payNote.trim(),
    });
    setPayingCustomer(null);
  };

  const buildReminderUrl = (customer: CustomerAccount): string => {
    const lines = [
      `Hello ${customer.name},`,
      `This is a gentle reminder from *${settings.shopName}* regarding your pending Udhar balance of *${formatCurrency(customer.balanceDue, sym)}*.`,
      settings.upiId ? `You can pay via UPI: ${settings.upiId}` : '',
      'Thank you!',
    ].filter(Boolean);
    const text = encodeURIComponent(lines.join('\n'));
    const cleaned = customer.phone.replace(/\D/g, '');
    if (cleaned.length >= 10) {
      const phone = cleaned.length === 10 ? `91${cleaned}` : cleaned;
      return `https://wa.me/${phone}?text=${text}`;
    }
    return `https://wa.me/?text=${text}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('khataTitle')}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t('khataSubtitle')}</p>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('totalPendingUdhar')}</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              summary.totalPending > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {formatCurrency(summary.totalPending, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            Across {summary.pendingCount} {summary.pendingCount === 1 ? 'customer' : 'customers'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('totalPaymentsCollected')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
            {formatCurrency(summary.totalRecovered, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">Recorded from credit accounts</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('creditAccounts')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {summary.totalCount}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">Active &amp; settled khata ledgers</div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer name or phone..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setFilterMode('pending')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                filterMode === 'pending'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pending Balance Only
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Customers
            </button>
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-10 text-center">
            <UserCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-medium text-slate-700">
              {filterMode === 'pending'
                ? 'No pending Udhar balances found'
                : 'No credit customer accounts recorded yet'}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Select &quot;Udhar&quot; as the payment mode while generating a bill to track customer credit.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredCustomers.map((customer) => {
              const isExpanded = expandedId === customer.id;
              const customerInvoices = sales.filter(
                (s) =>
                  s.status !== 'returned' &&
                  (s.customerId === customer.id ||
                    (s.paymentMode === 'Udhar' &&
                      s.customerName.trim().toLowerCase() === customer.name.trim().toLowerCase()))
              );

              return (
                <div key={customer.id} className="hover:bg-slate-50/50 transition-colors">
                  <div className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{customer.name}</span>
                        {customer.phone && (
                          <span className="text-xs font-mono text-slate-500">
                            · {customer.phone}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                        <span>
                          Total Billed:{' '}
                          <strong className="font-mono text-slate-700">
                            {formatCurrency(customer.totalBilled, sym)}
                          </strong>
                        </span>
                        <span>
                          Paid:{' '}
                          <strong className="font-mono text-emerald-700">
                            {formatCurrency(customer.totalPaid, sym)}
                          </strong>
                        </span>
                        <span>
                          Payments Logged:{' '}
                          <strong className="font-mono text-slate-700">
                            {customer.payments.length}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="text-left lg:text-right mr-2">
                        <div className="text-[11px] font-medium text-slate-500">Balance Due</div>
                        <div
                          className={`text-base font-bold font-mono tabular-nums ${
                            customer.balanceDue > 0 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {customer.balanceDue > 0
                            ? formatCurrency(customer.balanceDue, sym)
                            : 'Settled'}
                        </div>
                      </div>

                      {customer.balanceDue > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => openPaymentModal(customer)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <IndianRupee className="w-3.5 h-3.5" />
                            Receive Payment
                          </button>
                          <a
                            href={buildReminderUrl(customer)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Remind
                          </a>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : customer.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        History
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-5 pb-4 pt-1 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/70 border-t border-slate-100">
                      <div>
                        <div className="text-xs font-semibold text-slate-700 mb-2">
                          Payment Receipts ({customer.payments.length})
                        </div>
                        {customer.payments.length === 0 ? (
                          <div className="text-xs text-slate-500">No payments recorded yet.</div>
                        ) : (
                          <div className="space-y-1.5">
                            {customer.payments.map((pay) => (
                              <div
                                key={pay.id}
                                className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-900">
                                    {formatDisplayDate(pay.date)} · {pay.mode}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    By {pay.receivedBy}
                                    {pay.note ? ` · ${pay.note}` : ''}
                                  </div>
                                </div>
                                <div className="font-mono font-bold text-emerald-700 tabular-nums shrink-0">
                                  +{formatCurrency(pay.amount, sym)}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="text-xs font-semibold text-slate-700 mb-2">
                          Billed Invoices ({customerInvoices.length})
                        </div>
                        {customerInvoices.length === 0 ? (
                          <div className="text-xs text-slate-500">No linked invoices.</div>
                        ) : (
                          <div className="space-y-1.5">
                            {customerInvoices.map((inv) => (
                              <div
                                key={inv.id}
                                className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-mono font-semibold text-slate-900">
                                    {inv.invoiceNumber}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {formatDisplayDate(inv.date)} · {inv.paymentMode}
                                  </div>
                                </div>
                                <div className="text-right font-mono tabular-nums shrink-0">
                                  <div className="font-semibold text-slate-900">
                                    {formatCurrency(inv.grandTotal, sym)}
                                  </div>
                                  {inv.balanceDue > 0 && (
                                    <div className="text-[11px] text-amber-700">
                                      Due: {formatCurrency(inv.balanceDue, sym)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Receive Payment Modal */}
      {payingCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-teal-700" />
                <h2 className="text-base font-bold text-slate-900">Receive Udhar Payment</h2>
              </div>
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPayment} className="p-5 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">{payingCustomer.name}</div>
                  {payingCustomer.phone && (
                    <div className="font-mono text-slate-500 mt-0.5">{payingCustomer.phone}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-slate-500">Pending Due</div>
                  <div className="font-mono font-bold text-amber-700 text-sm tabular-nums">
                    {formatCurrency(payingCustomer.balanceDue, sym)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Amount Received
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={payingCustomer.balanceDue}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as 'Cash' | 'UPI' | 'Card')}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="e.g. GPay ref or partial settlement"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              {payError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {payError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPayingCustomer(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
