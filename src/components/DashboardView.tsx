import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  CheckCircle2,
  PackagePlus,
  Receipt,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Expense,
  NavigationTab,
  Product,
  PurchaseRecord,
  SaleInvoice,
  ShopSettings,
} from '../types/shop';
import {
  formatCurrency,
  formatDisplayDate,
  getLowStockProducts,
  getRelativeDateISO,
  getTodayISO,
} from '../services/storage';
import { useLanguage } from '../i18n/LanguageContext';

interface DashboardViewProps {
  settings: ShopSettings;
  products: Product[];
  purchases: PurchaseRecord[];
  sales: SaleInvoice[];
  expenses: Expense[];
  onNavigate: (tab: NavigationTab) => void;
  onQuickRestock: (productId: string) => void;
  onViewInvoice: (invoice: SaleInvoice) => void;
  onUpdateSettings: (next: ShopSettings) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  settings,
  products,
  purchases,
  sales,
  expenses,
  onNavigate,
  onQuickRestock,
  onViewInvoice,
  onUpdateSettings,
}) => {
  const { t } = useLanguage();
  const sym = settings.currencySymbol;
  const today = getTodayISO();

  const [thresholdInput, setThresholdInput] = useState(String(settings.minStockThreshold));

  useEffect(() => {
    setThresholdInput(String(settings.minStockThreshold));
  }, [settings.minStockThreshold]);

  const activeSales = useMemo(() => sales.filter((s) => s.status !== 'returned'), [sales]);

  const todaysSalesList = activeSales.filter((s) => s.date === today);
  const todaysSalesTotal = todaysSalesList.reduce((acc, s) => acc + s.grandTotal, 0);

  const totalPurchases = purchases.reduce((acc, p) => acc + p.totalCost, 0);
  const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);

  const totalNetRevenue = activeSales.reduce((acc, s) => acc + s.netRevenue, 0);
  const totalCogs = activeSales.reduce((acc, s) => acc + s.totalCogs, 0);
  const netProfit = totalNetRevenue - totalCogs - totalExpenses;

  const lowStockAlerts = getLowStockProducts(products, settings);

  const recentSales = [...sales]
    .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
    .slice(0, 6);

  // 7-Day Sales, Expenses & Net Profit Chart Data
  const sevenDaySeries = useMemo(() => {
    const days: {
      date: string;
      shortLabel: string;
      salesTotal: number;
      expensesTotal: number;
      netProfit: number;
    }[] = [];

    for (let i = 6; i >= 0; i--) {
      const iso = getRelativeDateISO(i);
      const daySales = activeSales.filter((s) => s.date === iso);
      const dayExps = expenses.filter((e) => e.date === iso);

      const salesTotal = daySales.reduce((acc, s) => acc + s.grandTotal, 0);
      const grossProfit = daySales.reduce((acc, s) => acc + s.profit, 0);
      const expensesTotal = dayExps.reduce((acc, e) => acc + e.amount, 0);
      const dayProfit = grossProfit - expensesTotal;

      const [, m, d] = iso.split('-').map(Number);
      const dt = new Date(Number(iso.slice(0, 4)), m - 1, d);
      const shortLabel = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

      days.push({
        date: iso,
        shortLabel,
        salesTotal,
        expensesTotal,
        netProfit: dayProfit,
      });
    }
    return days;
  }, [activeSales, expenses]);

  const chartMax = useMemo(() => {
    let max = 100;
    for (const d of sevenDaySeries) {
      max = Math.max(max, d.salesTotal, d.expensesTotal, Math.abs(d.netProfit));
    }
    return max;
  }, [sevenDaySeries]);

  // Top Selling Products & Slow-Moving Stock
  const { topSelling, slowMoving } = useMemo(() => {
    const soldMap = new Map<string, { qty: number; revenue: number }>();
    for (const inv of activeSales) {
      for (const item of inv.items) {
        const cur = soldMap.get(item.productId) ?? { qty: 0, revenue: 0 };
        cur.qty += item.quantity;
        cur.revenue += item.lineTotal;
        soldMap.set(item.productId, cur);
      }
    }

    const top = products
      .map((p) => {
        const stats = soldMap.get(p.id) ?? { qty: 0, revenue: 0 };
        return { product: p, qty: stats.qty, revenue: stats.revenue };
      })
      .filter((x) => x.qty > 0)
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 5);

    const slow = products
      .filter((p) => p.stock > 0)
      .map((p) => {
        const stats = soldMap.get(p.id) ?? { qty: 0, revenue: 0 };
        return {
          product: p,
          qty: stats.qty,
          stockValue: Math.round(p.stock * p.purchasePrice * 100) / 100,
        };
      })
      .sort((a, b) => a.qty - b.qty || b.stockValue - a.stockValue)
      .slice(0, 5);

    return { topSelling: top, slowMoving: slow };
  }, [products, activeSales]);

  const handleThresholdChange = (rawVal: string) => {
    setThresholdInput(rawVal);
    const parsed = parseInt(rawVal, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      onUpdateSettings({
        ...settings,
        minStockThreshold: parsed,
        thresholdMode: 'global',
      });
    }
  };

  const handleModeChange = (mode: 'global' | 'per-product') => {
    onUpdateSettings({
      ...settings,
      thresholdMode: mode,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('dashboardTitle')}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t('dashboardSubtitle')} · {formatDisplayDate(today)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PackagePlus className="w-4 h-4 text-slate-600" />
            {t('manageStock')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Receipt className="w-4 h-4" />
            {t('createInvoice')}
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('todaysSales')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(todaysSalesTotal, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {todaysSalesList.length} {todaysSalesList.length === 1 ? 'invoice' : 'invoices'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('totalPurchases')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(totalPurchases, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {purchases.length} stock restock {purchases.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('totalExpenses')}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(totalExpenses, sym)}
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            {expenses.length} recorded {expenses.length === 1 ? 'expense' : 'expenses'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('netProfitLoss')}</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatCurrency(netProfit, sym)}
          </div>
          <div className="flex items-center gap-1 text-xs mt-1.5">
            {netProfit >= 0 ? (
              <>
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="text-emerald-700 font-medium">{t('netProfit')}</span>
              </>
            ) : (
              <>
                <TrendingDown className="w-3.5 h-3.5 text-red-600 shrink-0" />
                <span className="text-red-600 font-medium">{t('netLoss')}</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t('lowStockAlerts')}</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              lowStockAlerts.length > 0 ? 'text-amber-600' : 'text-emerald-700'
            }`}
          >
            {lowStockAlerts.length}
          </div>
          <div className="flex items-center gap-1 text-xs mt-1.5">
            {lowStockAlerts.length > 0 ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="text-amber-700 font-medium">
                  Below{' '}
                  {settings.thresholdMode === 'global'
                    ? `${settings.minStockThreshold} units`
                    : 'item min'}
                </span>
              </>
            ) : (
              <span className="text-emerald-700 font-medium">{t('allStockHealthy')}</span>
            )}
          </div>
        </div>
      </div>

      {/* 7-Day Sales, Expenses & Profit Chart + Product Velocity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {t('sevenDayChartTitle')}
                </h2>
                <p className="text-xs text-slate-500">
                  {t('sevenDayChartSub')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-teal-700 inline-block" />
                {t('salesLabel')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                {t('profitLabel')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                {t('expenseLabel')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4 border-b border-slate-200 pb-2">
            {sevenDaySeries.map((day) => {
              const salesH = Math.round((day.salesTotal / chartMax) * 100);
              const profitH = Math.round((Math.max(0, day.netProfit) / chartMax) * 100);
              const expH = Math.round((day.expensesTotal / chartMax) * 100);

              return (
                <div
                  key={day.date}
                  className="flex flex-col items-center justify-end h-full group relative"
                  title={`${day.shortLabel}: Sales ${formatCurrency(day.salesTotal, sym)} | Profit ${formatCurrency(day.netProfit, sym)} | Expenses ${formatCurrency(day.expensesTotal, sym)}`}
                >
                  <div className="w-full flex items-end justify-center gap-1 h-32">
                    <div
                      className="w-2.5 sm:w-3 bg-teal-700 rounded-t-xs transition-all"
                      style={{ height: `${Math.max(day.salesTotal > 0 ? 4 : 0, salesH)}%` }}
                    />
                    <div
                      className={`w-2.5 sm:w-3 rounded-t-xs transition-all ${
                        day.netProfit >= 0 ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                      style={{
                        height: `${Math.max(day.netProfit !== 0 ? 4 : 0, profitH)}%`,
                      }}
                    />
                    <div
                      className="w-2.5 sm:w-3 bg-amber-500 rounded-t-xs transition-all"
                      style={{ height: `${Math.max(day.expensesTotal > 0 ? 4 : 0, expH)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-7 gap-2 pt-2 text-center">
            {sevenDaySeries.map((day) => (
              <div key={day.date} className="min-w-0">
                <div className="text-[11px] font-medium text-slate-600 truncate">
                  {day.shortLabel}
                </div>
                <div className="text-[10px] font-mono text-slate-500 tabular-nums truncate">
                  {day.salesTotal > 0 ? formatCurrency(day.salesTotal, sym) : '—'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Selling & Slow-Moving Stock */}
        <div className="lg:col-span-5 grid grid-cols-1 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">{t('topSellingTitle')}</h2>
              <span className="text-[11px] text-slate-500">By units sold</span>
            </div>
            {topSelling.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">
                No completed sales yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {topSelling.map(({ product, qty, revenue }) => (
                  <div
                    key={product.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{product.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{product.sku}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-bold text-teal-800">{qty} sold</div>
                      <div className="text-[11px] text-slate-500">
                        {formatCurrency(revenue, sym)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">{t('slowMovingTitle')}</h2>
              <span className="text-[11px] text-slate-500">Capital tied in stock</span>
            </div>
            {slowMoving.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">No stock on hand.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {slowMoving.map(({ product, qty, stockValue }) => (
                  <div
                    key={product.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{product.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {qty} sold · {product.stock} in stock
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-semibold text-slate-800">
                        {formatCurrency(stockValue, sym)}
                      </div>
                      <div className="text-[11px] text-slate-500">Stock cost</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Low Stock Notification Center */}
      <section
        id="low-stock-notification-center"
        aria-label="Low Stock Notification Center"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                lowStockAlerts.length > 0
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  {t('lowStockCenterTitle')}
                </h2>
                <span className="text-xs text-slate-500">
                  ·{' '}
                  <strong
                    className={
                      lowStockAlerts.length > 0 ? 'text-amber-700 font-semibold' : 'text-emerald-700'
                    }
                  >
                    {lowStockAlerts.length}{' '}
                    {lowStockAlerts.length === 1 ? 'product' : 'products'} below threshold
                  </strong>
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('lowStockCenterSub')}
              </p>
            </div>
          </div>

          {/* Configurable Minimum Threshold Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleModeChange('global')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  settings.thresholdMode === 'global'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Global Minimum
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('per-product')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  settings.thresholdMode === 'per-product'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Per-Product Minimum
              </button>
            </div>

            {settings.thresholdMode === 'global' && (
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <label
                  htmlFor="dashboard-min-threshold"
                  className="text-xs font-medium text-slate-700 whitespace-nowrap"
                >
                  Minimum Threshold:
                </label>
                <input
                  id="dashboard-min-threshold"
                  type="number"
                  min="0"
                  step="1"
                  value={thresholdInput}
                  onChange={(e) => handleThresholdChange(e.target.value)}
                  className="w-16 px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
                <span className="text-xs text-slate-500">units</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Inventory
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {lowStockAlerts.length === 0 ? (
          <div className="p-8 flex flex-col items-center justify-center text-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-600 mb-2" />
            <div className="text-sm font-semibold text-slate-900">
              All products are above the minimum threshold
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {settings.thresholdMode === 'global'
                ? `No products currently have fewer than ${settings.minStockThreshold} units in stock.`
                : 'Every product meets or exceeds its individual minimum threshold.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">Product &amp; SKU</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Current Stock</th>
                  <th className="py-2.5 px-4 text-right">Minimum Threshold</th>
                  <th className="py-2.5 px-4 text-right">Shortfall</th>
                  <th className="py-2.5 px-4">Alert Level</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {lowStockAlerts.map(({ product, effectiveThreshold, shortfall }) => {
                  const isOut = product.stock === 0;
                  const isCritical = product.stock > 0 && product.stock <= Math.floor(effectiveThreshold / 2);

                  return (
                    <tr key={product.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900">{product.name}</div>
                        <div className="text-xs font-mono text-slate-500">{product.sku}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{product.category}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-bold ${
                          isOut ? 'text-red-600' : 'text-amber-700'
                        }`}
                      >
                        {product.stock}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {effectiveThreshold}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        -{shortfall} needed
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            isOut
                              ? 'text-red-600'
                              : isCritical
                              ? 'text-amber-700'
                              : 'text-amber-600'
                          }`}
                        >
                          {isOut ? 'Out of Stock' : isCritical ? 'Critical Low' : 'Below Minimum'}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onQuickRestock(product.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          + Add Purchase
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Sales Invoices */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t('recentInvoicesTitle')}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('recentInvoicesSub')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('allSales')}
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentSales.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No sales invoices recorded yet. Create your first invoice from the Billing tab.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-5">Invoice</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Payment</th>
                  <th className="py-2.5 px-4 text-right">Bill Total</th>
                  <th className="py-2.5 px-4 text-right">Profit</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentSales.map((inv) => {
                  const isReturned = inv.status === 'returned';
                  return (
                    <tr
                      key={inv.id}
                      className={isReturned ? 'bg-red-50/35 text-slate-400' : 'hover:bg-slate-50/80 transition-colors'}
                    >
                      <td className="py-2.5 px-5">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {inv.invoiceNumber}
                          {isReturned && (
                            <span className="text-[11px] font-sans text-red-600"> · Returned</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{formatDisplayDate(inv.date)}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 truncate max-w-[200px]">
                          {inv.customerName || 'Walk-in Customer'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {inv.items.length} {inv.items.length === 1 ? 'item' : 'items'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-700">
                        {inv.paymentMode}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                          isReturned ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {formatCurrency(inv.grandTotal, sym)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-medium ${
                          isReturned
                            ? 'line-through text-slate-400'
                            : inv.profit >= 0
                            ? 'text-emerald-700'
                            : 'text-red-600'
                        }`}
                      >
                        {formatCurrency(inv.profit, sym)}
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv)}
                          className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap cursor-pointer"
                        >
                          {t('viewBill')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

