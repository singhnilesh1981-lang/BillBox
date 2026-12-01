import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, TrendingDown, TrendingUp } from 'lucide-react';
import { Expense, PurchaseRecord, SaleInvoice, ShopSettings } from '../types/shop';
import {
  formatCurrency,
  formatDisplayDate,
  getMonthStartISO,
  getTodayISO,
} from '../services/storage';
import { useLanguage } from '../i18n/LanguageContext';

interface ReportsViewProps {
  settings: ShopSettings;
  sales: SaleInvoice[];
  expenses: Expense[];
  purchases: PurchaseRecord[];
}

type PeriodMode = 'today' | 'month' | 'custom';

export const ReportsView: React.FC<ReportsViewProps> = ({
  settings,
  sales,
  expenses,
  purchases,
}) => {
  const { t } = useLanguage();
  const sym = settings.currencySymbol;
  const today = getTodayISO();
  const monthStart = getMonthStartISO();

  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [customStart, setCustomStart] = useState(monthStart);
  const [customEnd, setCustomEnd] = useState(today);

  const dateRange = useMemo(() => {
    if (periodMode === 'today') {
      return { start: today, end: today, label: `Today (${formatDisplayDate(today)})` };
    }
    if (periodMode === 'month') {
      return {
        start: monthStart,
        end: today,
        label: `This Month (${formatDisplayDate(monthStart)} – ${formatDisplayDate(today)})`,
      };
    }
    const start = customStart <= customEnd ? customStart : customEnd;
    const end = customStart <= customEnd ? customEnd : customStart;
    return {
      start,
      end,
      label: `${formatDisplayDate(start)} – ${formatDisplayDate(end)}`,
    };
  }, [periodMode, today, monthStart, customStart, customEnd]);

  const periodSales = useMemo(
    () =>
      sales.filter(
        (s) => s.status !== 'returned' && s.date >= dateRange.start && s.date <= dateRange.end
      ),
    [sales, dateRange]
  );

  const returnedCountInPeriod = useMemo(
    () =>
      sales.filter(
        (s) => s.status === 'returned' && s.date >= dateRange.start && s.date <= dateRange.end
      ).length,
    [sales, dateRange]
  );

  const periodExpenses = useMemo(
    () => expenses.filter((e) => e.date >= dateRange.start && e.date <= dateRange.end),
    [expenses, dateRange]
  );

  const periodPurchases = useMemo(
    () => purchases.filter((p) => p.date >= dateRange.start && p.date <= dateRange.end),
    [purchases, dateRange]
  );

  const report = useMemo(() => {
    const grossSales = periodSales.reduce((acc, s) => acc + s.subtotal, 0);
    const totalDiscounts = periodSales.reduce((acc, s) => acc + s.discountAmount, 0);
    const totalSalesRevenue = periodSales.reduce((acc, s) => acc + s.netRevenue, 0);
    const totalGstCollected = periodSales.reduce((acc, s) => acc + s.gstAmount, 0);
    const totalBilledWithGst = periodSales.reduce((acc, s) => acc + s.grandTotal, 0);
    const totalCogs = periodSales.reduce((acc, s) => acc + s.totalCogs, 0);
    const grossProfit = totalSalesRevenue - totalCogs;
    const totalExpenses = periodExpenses.reduce((acc, e) => acc + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;
    const netMarginPct = totalSalesRevenue > 0 ? (netProfit / totalSalesRevenue) * 100 : 0;
    const totalStockPurchased = periodPurchases.reduce((acc, p) => acc + p.totalCost, 0);

    const expensesByCategory: Record<string, number> = {};
    for (const exp of periodExpenses) {
      expensesByCategory[exp.category] = (expensesByCategory[exp.category] || 0) + exp.amount;
    }

    // GST Slab Summary
    const slabMap = new Map<
      number,
      { rate: number; invoiceCount: number; taxable: number; totalGst: number; billedTotal: number }
    >();
    for (const s of periodSales) {
      const rate = Number(s.gstRate) || 0;
      const entry = slabMap.get(rate) ?? {
        rate,
        invoiceCount: 0,
        taxable: 0,
        totalGst: 0,
        billedTotal: 0,
      };
      entry.invoiceCount += 1;
      entry.taxable += s.netRevenue;
      entry.totalGst += s.gstAmount;
      entry.billedTotal += s.grandTotal;
      slabMap.set(rate, entry);
    }

    const gstSlabs = Array.from(slabMap.values()).sort((a, b) => a.rate - b.rate);

    return {
      grossSales,
      totalDiscounts,
      totalSalesRevenue,
      totalGstCollected,
      totalBilledWithGst,
      totalCogs,
      grossProfit,
      totalExpenses,
      netProfit,
      netMarginPct,
      totalStockPurchased,
      expensesByCategory: Object.entries(expensesByCategory).sort((a, b) => b[1] - a[1]),
      gstSlabs,
    };
  }, [periodSales, periodExpenses, periodPurchases]);

  const handleExportCsv = () => {
    const rows = [
      ['Profit & Loss Report', dateRange.label],
      ['Shop Name', settings.shopName],
      [],
      ['Metric', 'Amount'],
      ['Gross Sales (Before Discount)', report.grossSales.toFixed(2)],
      ['Discounts Given', (-report.totalDiscounts).toFixed(2)],
      ['Total Sales Revenue (Net)', report.totalSalesRevenue.toFixed(2)],
      ['Cost of Goods Sold (COGS)', (-report.totalCogs).toFixed(2)],
      ['Gross Profit', report.grossProfit.toFixed(2)],
      ['Total Operating Expenses', (-report.totalExpenses).toFixed(2)],
      ['Net Profit / Loss', report.netProfit.toFixed(2)],
      ['GST Collected (Memo)', report.totalGstCollected.toFixed(2)],
      ['Stock Purchases in Period (Memo)', report.totalStockPurchased.toFixed(2)],
    ];

    const csvContent = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `profit-loss-${dateRange.start}-to-${dateRange.end}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportGstCsv = () => {
    const rows: (string | number)[][] = [
      ['GST Summary Report', dateRange.label],
      ['Shop Name', settings.shopName],
      ['GSTIN', settings.gstin || 'N/A'],
      [],
      ['GST Slab (%)', 'Bills', 'Taxable Value', 'CGST', 'SGST', 'Total GST', 'Invoice Total'],
      ...report.gstSlabs.map((slab) => {
        const halfGst = slab.totalGst / 2;
        return [
          `${slab.rate}%`,
          slab.invoiceCount,
          slab.taxable.toFixed(2),
          halfGst.toFixed(2),
          halfGst.toFixed(2),
          slab.totalGst.toFixed(2),
          slab.billedTotal.toFixed(2),
        ];
      }),
      [],
      [
        'TOTAL',
        periodSales.length,
        report.totalSalesRevenue.toFixed(2),
        (report.totalGstCollected / 2).toFixed(2),
        (report.totalGstCollected / 2).toFixed(2),
        report.totalGstCollected.toFixed(2),
        report.totalBilledWithGst.toFixed(2),
      ],
    ];

    const csvContent = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gst-summary-${dateRange.start}-to-${dateRange.end}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Period Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('reportsTitle')}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t('reportsSubtitle')} · {dateRange.label}
            {returnedCountInPeriod > 0 && ` · ${returnedCountInPeriod} returned bills excluded`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'today', label: t('today') },
                { id: 'month', label: t('thisMonth') },
                { id: 'custom', label: t('customRange') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  periodMode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t('exportCsvBtn')} (P&amp;L)
          </button>

          <button
            type="button"
            onClick={handleExportGstCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export GST CSV
          </button>
        </div>
      </div>

      {periodMode === 'custom' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">End Date</label>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
        </div>
      )}

      {/* Top Formula Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Sales Revenue</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(report.totalSalesRevenue, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {periodSales.length} {periodSales.length === 1 ? 'invoice' : 'invoices'} (excl. GST)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Cost of Goods Sold (COGS)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(report.totalCogs, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            Gross Profit: {formatCurrency(report.grossProfit, sym)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total Expenses</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(report.totalExpenses, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {periodExpenses.length} expense {periodExpenses.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Net Profit / Loss</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              report.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatCurrency(report.netProfit, sym)}
          </div>
          <div className="flex items-center gap-1.5 text-xs mt-1.5">
            {report.netProfit >= 0 ? (
              <>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="text-emerald-700 font-medium tabular-nums">
                  {report.netMarginPct.toFixed(1)}% Net Margin
                </span>
              </>
            ) : (
              <>
                <TrendingDown className="w-3.5 h-3.5 text-red-600 shrink-0" />
                <span className="text-red-600 font-medium tabular-nums">
                  Net Loss ({report.netMarginPct.toFixed(1)}%)
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Accounting P&L Statement + Expense Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Income &amp; Profit Statement</h2>
          </div>

          <div className="divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-600">Gross Sales (Item Totals)</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatCurrency(report.grossSales, sym)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-600">Less: Customer Discounts</span>
              <span className="font-mono tabular-nums text-slate-700">
                -{formatCurrency(report.totalDiscounts, sym)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50/70 font-semibold">
              <span className="text-slate-900">Total Sales Revenue</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatCurrency(report.totalSalesRevenue, sym)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-600">Less: Cost of Goods Sold (COGS)</span>
              <span className="font-mono tabular-nums text-red-700">
                -{formatCurrency(report.totalCogs, sym)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50/70 font-semibold">
              <span className="text-slate-900">Gross Profit (Sales − COGS)</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatCurrency(report.grossProfit, sym)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-slate-600">Less: Total Operating Expenses</span>
              <span className="font-mono tabular-nums text-red-700">
                -{formatCurrency(report.totalExpenses, sym)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-4 bg-slate-900 text-white">
              <span className="font-bold text-base">
                Net {report.netProfit >= 0 ? 'Profit' : 'Loss'}
              </span>
              <span
                className={`font-mono tabular-nums font-bold text-lg ${
                  report.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {formatCurrency(report.netProfit, sym)}
              </span>
            </div>
          </div>

          <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
            <span>
              GST Collected (incl. in customer bills):{' '}
              <strong className="font-mono text-slate-700">
                {formatCurrency(report.totalGstCollected, sym)}
              </strong>
            </span>
            <span>
              Stock Restocked in Period:{' '}
              <strong className="font-mono text-slate-700">
                {formatCurrency(report.totalStockPurchased, sym)}
              </strong>
            </span>
          </div>
        </div>

        {/* Expense Breakdown by Category */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">Expenses by Category</h2>
          </div>

          {report.expensesByCategory.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No expenses recorded in this date range.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 text-sm">
              {report.expensesByCategory.map(([cat, amt]) => {
                const share = report.totalExpenses > 0 ? (amt / report.totalExpenses) * 100 : 0;
                return (
                  <div key={cat} className="px-5 py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-900">{cat}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(amt, sym)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-700 rounded-full"
                        style={{ width: `${Math.min(100, share)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* GST Slab Summary Report */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">GST Summary Report (Slab-wise)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Taxable sales, CGST &amp; SGST split for filing · {settings.gstin || 'GSTIN not set'}
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 tabular-nums">
            Total GST: <strong>{formatCurrency(report.totalGstCollected, sym)}</strong>
          </span>
        </div>

        {report.gstSlabs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No completed invoices in this date range.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">GST Slab</th>
                  <th className="py-2.5 px-4 text-right">Bills</th>
                  <th className="py-2.5 px-4 text-right">Taxable Value</th>
                  <th className="py-2.5 px-4 text-right">CGST</th>
                  <th className="py-2.5 px-4 text-right">SGST</th>
                  <th className="py-2.5 px-4 text-right">Total GST</th>
                  <th className="py-2.5 px-5 text-right">Invoice Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {report.gstSlabs.map((slab) => {
                  const half = slab.totalGst / 2;
                  return (
                    <tr key={slab.rate} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-5 font-mono font-semibold text-slate-900">
                        {slab.rate}% GST
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {slab.invoiceCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(slab.taxable, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(half, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(half, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-teal-800">
                        {formatCurrency(slab.totalGst, sym)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatCurrency(slab.billedTotal, sym)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-sm">
                  <td className="py-3 px-5 text-slate-900">Total</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {periodSales.length}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {formatCurrency(report.totalSalesRevenue, sym)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                    {formatCurrency(report.totalGstCollected / 2, sym)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                    {formatCurrency(report.totalGstCollected / 2, sym)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-teal-800">
                    {formatCurrency(report.totalGstCollected, sym)}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-900">
                    {formatCurrency(report.totalBilledWithGst, sym)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

