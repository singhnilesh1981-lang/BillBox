import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  Download,
  Edit2,
  FileSpreadsheet,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Product, PurchaseRecord, ShopSettings } from '../types/shop';
import { formatCurrency, formatDisplayDate, getTodayISO } from '../services/storage';
import {
  CsvProductPreviewRow,
  buildProductsExportCsv,
  buildSampleProductsCsv,
  parseProductsCsv,
} from '../services/csvInventory';
import { useLanguage } from '../i18n/LanguageContext';
import { generateUniqueSku, hasValidSku } from '../utils/barcode';
import { BarcodeSvg } from './BarcodeSvg';

interface InventoryViewProps {
  settings: ShopSettings;
  products: Product[];
  purchases: PurchaseRecord[];
  blockedCategories?: string[];
  preselectedPurchaseProductId: string | null;
  onClearPreselectedPurchase: () => void;
  onAddProduct: (data: Omit<Product, 'id' | 'updatedAt'>) => void;
  onUpdateProduct: (id: string, data: Omit<Product, 'id' | 'updatedAt'>) => void;
  onBulkUpdateProducts: (updated: Product[]) => void;
  onDeleteProduct: (id: string) => void;
  onBulkImportProducts: (
    items: Omit<Product, 'id' | 'updatedAt'>[],
    stockMode: 'replace' | 'add'
  ) => { created: number; updated: number };
  onAddPurchase: (input: {
    productId: string;
    quantity: number;
    unitCost: number;
    supplier: string;
    date: string;
    note: string;
  }) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  settings,
  products,
  purchases,
  blockedCategories = [],
  preselectedPurchaseProductId,
  onClearPreselectedPurchase,
  onAddProduct,
  onUpdateProduct,
  onBulkUpdateProducts,
  onDeleteProduct,
  onBulkImportProducts,
  onAddPurchase,
}) => {
  const { t } = useLanguage();
  const sym = settings.currencySymbol;
  const blockedCategorySet = useMemo(
    () => new Set(blockedCategories.map((c) => c.trim().toLowerCase()).filter(Boolean)),
    [blockedCategories]
  );
  const isCategoryBlocked = (cat: string) =>
    blockedCategorySet.has(cat.trim().toLowerCase());
  const [activeSubTab, setActiveSubTab] = useState<'products' | 'purchases'>('products');
  const [labelPrintMode, setLabelPrintMode] = useState(false);
  const [selectedLabelIds, setSelectedLabelIds] = useState<Record<string, boolean>>({});
  const [labelCopies, setLabelCopies] = useState<Record<string, number>>({});
  const [labelLayout, setLabelLayout] = useState<'grid-3' | 'grid-4' | 'thermal'>('grid-3');
  const [labelShowShop, setLabelShowShop] = useState(true);
  const [labelShowName, setLabelShowName] = useState(true);
  const [labelShowPrice, setLabelShowPrice] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Product Form Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formPurchasePrice, setFormPurchasePrice] = useState('');
  const [formSellingPrice, setFormSellingPrice] = useState('');
  const [formStock, setFormStock] = useState('');
  const [formThreshold, setFormThreshold] = useState('10');
  const [formError, setFormError] = useState('');

  // Add Purchase Modal
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [purProductId, setPurProductId] = useState('');
  const [purQuantity, setPurQuantity] = useState('10');
  const [purUnitCost, setPurUnitCost] = useState('');
  const [purSupplier, setPurSupplier] = useState('');
  const [purDate, setPurDate] = useState(getTodayISO());
  const [purNote, setPurNote] = useState('');
  const [purError, setPurError] = useState('');

  // Delete inline confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Bulk CSV Import Modal
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvFatalError, setCsvFatalError] = useState('');
  const [csvPreviewRows, setCsvPreviewRows] = useState<CsvProductPreviewRow[]>([]);
  const [csvStockMode, setCsvStockMode] = useState<'replace' | 'add'>('replace');
  const [bulkSuccessBanner, setBulkSuccessBanner] = useState('');

  useEffect(() => {
    if (preselectedPurchaseProductId) {
      const target = products.find((p) => p.id === preselectedPurchaseProductId);
      if (target) {
        setPurProductId(target.id);
        setPurUnitCost(String(target.purchasePrice));
        setPurQuantity('10');
        setPurSupplier('');
        setPurDate(getTodayISO());
        setPurNote('');
        setPurError('');
        setPurchaseModalOpen(true);
      }
      onClearPreselectedPurchase();
    }
  }, [preselectedPurchaseProductId, products, onClearPreselectedPurchase]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (lowStockOnly && p.stock > p.lowStockThreshold) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter, lowStockOnly]);

  const sortedPurchases = useMemo(() => {
    return [...purchases].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  }, [purchases]);

  const openNewProductModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormCategory('Groceries');
    setFormSku('');
    setFormPurchasePrice('');
    setFormSellingPrice('');
    setFormStock('0');
    setFormThreshold('10');
    setFormError('');
    setProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setFormName(p.name);
    setFormCategory(p.category);
    setFormSku(p.sku);
    setFormPurchasePrice(String(p.purchasePrice));
    setFormSellingPrice(String(p.sellingPrice));
    setFormStock(String(p.stock));
    setFormThreshold(String(p.lowStockThreshold));
    setFormError('');
    setProductModalOpen(true);
  };

  const openPurchaseModal = (product?: Product) => {
    const target = product ?? products[0];
    setPurProductId(target ? target.id : '');
    setPurUnitCost(target ? String(target.purchasePrice) : '');
    setPurQuantity('10');
    setPurSupplier('');
    setPurDate(getTodayISO());
    setPurNote('');
    setPurError('');
    setPurchaseModalOpen(true);
  };

  const handleProductSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const purchasePrice = Number(formPurchasePrice);
    const sellingPrice = Number(formSellingPrice);
    const stock = Number(formStock);
    const threshold = Number(formThreshold);

    if (!formName.trim() || !formCategory.trim()) {
      setFormError('Item name and category are required.');
      return;
    }
    if (isCategoryBlocked(formCategory)) {
      setFormError(
        `Category "${formCategory.trim()}" is blocked by the Web App Developer and cannot be modified.`
      );
      return;
    }
    if (editingProduct && isCategoryBlocked(editingProduct.category)) {
      setFormError(
        `Category "${editingProduct.category}" is blocked by the Web App Developer.`
      );
      return;
    }
    if (Number.isNaN(purchasePrice) || purchasePrice < 0 || Number.isNaN(sellingPrice) || sellingPrice < 0) {
      setFormError('Purchase and selling prices must be valid non-negative numbers.');
      return;
    }
    if (Number.isNaN(stock) || stock < 0 || !Number.isInteger(stock)) {
      setFormError('Available quantity must be a whole number (0 or greater).');
      return;
    }

    const payload: Omit<Product, 'id' | 'updatedAt'> = {
      name: formName.trim(),
      category: formCategory.trim(),
      sku: formSku.trim().toUpperCase(),
      purchasePrice,
      sellingPrice,
      stock,
      lowStockThreshold: Number.isNaN(threshold) || threshold < 0 ? 10 : threshold,
    };

    if (editingProduct) {
      onUpdateProduct(editingProduct.id, payload);
    } else {
      onAddProduct(payload);
    }
    setProductModalOpen(false);
  };

  const handlePurchaseProductChange = (newId: string) => {
    setPurProductId(newId);
    const found = products.find((p) => p.id === newId);
    if (found) {
      setPurUnitCost(String(found.purchasePrice));
    }
  };

  const handlePurchaseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(purQuantity);
    const cost = Number(purUnitCost);
    if (!purProductId) {
      setPurError('Select a product to restock.');
      return;
    }
    const purTarget = products.find((p) => p.id === purProductId);
    if (purTarget && isCategoryBlocked(purTarget.category)) {
      setPurError(
        `Category "${purTarget.category}" is blocked by the Web App Developer and cannot be restocked.`
      );
      return;
    }
    if (Number.isNaN(qty) || qty <= 0 || !Number.isInteger(qty)) {
      setPurError('Purchased quantity must be a whole number greater than 0.');
      return;
    }
    if (Number.isNaN(cost) || cost < 0) {
      setPurError('Purchase unit cost must be a valid non-negative amount.');
      return;
    }

    onAddPurchase({
      productId: purProductId,
      quantity: qty,
      unitCost: cost,
      supplier: purSupplier.trim() || 'Direct Wholesale',
      date: purDate || getTodayISO(),
      note: purNote.trim(),
    });
    setPurchaseModalOpen(false);
  };

  const downloadCsvFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const openCsvModal = () => {
    setCsvFileName('');
    setCsvFatalError('');
    setCsvPreviewRows([]);
    setCsvStockMode('replace');
    setCsvModalOpen(true);
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    setCsvFatalError('');
    setCsvPreviewRows([]);

    try {
      const text = await file.text();
      const parsed = parseProductsCsv(text, products, settings.minStockThreshold);
      if (parsed.fatalError) {
        setCsvFatalError(parsed.fatalError);
      } else {
        setCsvPreviewRows(parsed.rows);
      }
    } catch {
      setCsvFatalError('Could not read the selected CSV file.');
    } finally {
      if (csvFileInputRef.current) csvFileInputRef.current.value = '';
    }
  };

  const csvCounts = useMemo(() => {
    let newCount = 0;
    let updateCount = 0;
    let errorCount = 0;
    for (const row of csvPreviewRows) {
      if (row.status === 'new') newCount++;
      else if (row.status === 'update') updateCount++;
      else errorCount++;
    }
    return { newCount, updateCount, errorCount, validCount: newCount + updateCount };
  }, [csvPreviewRows]);

  const handleConfirmCsvImport = () => {
    const allowedItems: Omit<Product, 'id' | 'updatedAt'>[] = [];
    let skippedBlocked = 0;
    for (const r of csvPreviewRows) {
      if (r.status !== 'new' && r.status !== 'update') continue;
      if (isCategoryBlocked(r.data.category)) {
        skippedBlocked++;
        continue;
      }
      allowedItems.push({
        name: r.data.name,
        category: r.data.category,
        sku: r.data.sku,
        purchasePrice: r.data.purchasePrice,
        sellingPrice: r.data.sellingPrice,
        stock: r.data.stock,
        lowStockThreshold: r.data.lowStockThreshold,
      });
    }

    if (allowedItems.length === 0) {
      if (skippedBlocked > 0) {
        setCsvFatalError(
          `All ${skippedBlocked} CSV rows belong to developer-blocked categories and were skipped.`
        );
      }
      return;
    }

    const result = onBulkImportProducts(allowedItems, csvStockMode);
    setCsvModalOpen(false);
    setBulkSuccessBanner(
      `Bulk CSV processed: ${result.created} new ${
        result.created === 1 ? 'product' : 'products'
      } added and ${result.updated} existing ${
        result.updated === 1 ? 'product' : 'products'
      } updated.${skippedBlocked > 0 ? ` (${skippedBlocked} skipped due to blocked categories)` : ''}`
    );
  };

  const missingSkuProducts = useMemo(
    () => products.filter((p) => !hasValidSku(p.sku)),
    [products]
  );

  const buildExistingSkuSet = (excludeProductId?: string) => {
    const set = new Set<string>();
    for (const p of products) {
      if (excludeProductId && p.id === excludeProductId) continue;
      if (hasValidSku(p.sku)) {
        set.add(p.sku.trim().toUpperCase());
      }
    }
    return set;
  };

  const handleGenerateModalSku = () => {
    const existing = buildExistingSkuSet(editingProduct?.id);
    const sku = generateUniqueSku(formCategory || formName || 'SKU', existing);
    setFormSku(sku);
  };

  const handleGenerateSingleSku = (product: Product) => {
    const existing = buildExistingSkuSet(product.id);
    const nextSku = generateUniqueSku(product.category || product.name || 'SKU', existing);
    onUpdateProduct(product.id, {
      name: product.name,
      category: product.category,
      sku: nextSku,
      purchasePrice: product.purchasePrice,
      sellingPrice: product.sellingPrice,
      stock: product.stock,
      lowStockThreshold: product.lowStockThreshold,
    });
    setBulkSuccessBanner(`Generated unique SKU "${nextSku}" for ${product.name}.`);
  };

  const handleGenerateAllMissingSkus = () => {
    if (missingSkuProducts.length === 0) return;
    const existing = buildExistingSkuSet();
    const updatedList: Product[] = missingSkuProducts.map((p) => ({
      ...p,
      sku: generateUniqueSku(p.category || p.name || 'SKU', existing),
    }));
    onBulkUpdateProducts(updatedList);
    setBulkSuccessBanner(
      `Generated unique SKU/barcodes for ${updatedList.length} ${
        updatedList.length === 1 ? 'product' : 'products'
      }.`
    );
  };

  const toggleLabelPrintMode = () => {
    setLabelPrintMode((prev) => {
      const next = !prev;
      if (next) {
        setActiveSubTab('products');
        const initialSelected: Record<string, boolean> = {};
        const initialCopies: Record<string, number> = {};
        for (const p of filteredProducts) {
          if (hasValidSku(p.sku)) {
            initialSelected[p.id] = selectedLabelIds[p.id] ?? true;
            initialCopies[p.id] = labelCopies[p.id] ?? 1;
          }
        }
        setSelectedLabelIds((curr) => ({ ...initialSelected, ...curr }));
        setLabelCopies((curr) => ({ ...initialCopies, ...curr }));
      }
      return next;
    });
  };

  const labelPreviewEntries = useMemo(() => {
    if (!labelPrintMode) return [];
    const entries: { key: string; product: Product }[] = [];
    const MAX_LABELS = 240;
    for (const p of filteredProducts) {
      if (!hasValidSku(p.sku)) continue;
      if (!selectedLabelIds[p.id]) continue;
      const copies = Math.min(50, Math.max(1, labelCopies[p.id] ?? 1));
      for (let i = 0; i < copies; i++) {
        if (entries.length >= MAX_LABELS) break;
        entries.push({ key: `${p.id}-${i}`, product: p });
      }
      if (entries.length >= MAX_LABELS) break;
    }
    return entries;
  }, [labelPrintMode, filteredProducts, selectedLabelIds, labelCopies]);

  const selectedPurchaseProduct = products.find((p) => p.id === purProductId);
  const previewQty = Number(purQuantity) || 0;
  const previewCost = Number(purUnitCost) || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t('inventoryTitle')}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t('inventorySubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openCsvModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4 text-slate-600" />
            {t('bulkImportCsv')}
          </button>
          <button
            type="button"
            onClick={() => openPurchaseModal()}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <PackagePlus className="w-4 h-4" />
            {t('addStockPurchase')}
          </button>
          <button
            type="button"
            onClick={openNewProductModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('addNewProduct')}
          </button>
        </div>
      </div>

      {blockedCategorySet.size > 0 && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex flex-wrap items-center gap-2"
        >
          <span className="font-bold">Categories blocked by Web App Developer:</span>
          <span className="font-medium">{blockedCategories.join(', ')}</span>
          <span className="text-amber-700">
            (Items in these categories are locked against edits, restocking, and CSV updates.)
          </span>
        </div>
      )}

      {bulkSuccessBanner && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-800"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{bulkSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setBulkSuccessBanner('')}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => setActiveSubTab('products')}
          className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeSubTab === 'products'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('productsTab')} ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('purchases')}
          className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeSubTab === 'purchases'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {t('purchasesTab')} ({purchases.length})
        </button>
      </div>

      {activeSubTab === 'products' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Filters Bar */}
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name, SKU, or category..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All Categories' : cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setLowStockOnly((v) => !v)}
                className={`px-3 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  lowStockOnly
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Low Stock Only
              </button>

              {missingSkuProducts.length > 0 && (
                <button
                  type="button"
                  onClick={handleGenerateAllMissingSkus}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                  Generate Missing SKUs ({missingSkuProducts.length})
                </button>
              )}

              <button
                type="button"
                role="switch"
                aria-checked={labelPrintMode}
                onClick={toggleLabelPrintMode}
                className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  labelPrintMode
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Barcode className="w-4 h-4 shrink-0" />
                <span>Print Barcode Labels</span>
                <span
                  aria-hidden="true"
                  className={`inline-flex w-7 h-4 rounded-full p-0.5 transition-colors ${
                    labelPrintMode ? 'bg-teal-500 justify-end' : 'bg-slate-300 justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white block" />
                </span>
              </button>
            </div>
          </div>

          {labelPrintMode ? (
            <div className="border-b border-slate-200 bg-slate-50/70 p-4 space-y-4">
              {/* Label Printer Controls */}
              <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, boolean> = { ...selectedLabelIds };
                      for (const p of filteredProducts) {
                        if (hasValidSku(p.sku)) next[p.id] = true;
                      }
                      setSelectedLabelIds(next);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedLabelIds({})}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, number> = { ...labelCopies };
                      for (const p of filteredProducts) {
                        next[p.id] = Math.min(50, Math.max(1, p.stock || 1));
                      }
                      setLabelCopies(next);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md cursor-pointer"
                  >
                    Match Stock Qty
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, number> = { ...labelCopies };
                      for (const p of filteredProducts) {
                        next[p.id] = 1;
                      }
                      setLabelCopies(next);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    1 Copy Each
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={labelShowShop}
                      onChange={(e) => setLabelShowShop(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    Shop Name
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={labelShowName}
                      onChange={(e) => setLabelShowName(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    Item Name
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={labelShowPrice}
                      onChange={(e) => setLabelShowPrice(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    Price
                  </label>

                  <select
                    value={labelLayout}
                    onChange={(e) =>
                      setLabelLayout(e.target.value as 'grid-3' | 'grid-4' | 'thermal')
                    }
                    aria-label="Barcode label sheet layout"
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  >
                    <option value="grid-3">A4 Sheet · 3 Columns</option>
                    <option value="grid-4">A4 Sheet · 4 Columns</option>
                    <option value="thermal">58mm Thermal Sticker Roll</option>
                  </select>

                  <button
                    type="button"
                    disabled={labelPreviewEntries.length === 0}
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Labels ({labelPreviewEntries.length})
                  </button>
                </div>
              </div>

              {/* Product Selection & Label Copy Quantities */}
              <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2 px-3 w-10">Print</th>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3">SKU / Barcode</th>
                      <th className="py-2 px-3 text-right">Price</th>
                      <th className="py-2 px-3 text-right">Stock</th>
                      <th className="py-2 px-3 text-right w-28">Label Copies</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProducts.map((p) => {
                      const hasSku = hasValidSku(p.sku);
                      const checked = hasSku && Boolean(selectedLabelIds[p.id]);
                      const copies = labelCopies[p.id] ?? 1;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              disabled={!hasSku}
                              checked={checked}
                              onChange={(e) =>
                                setSelectedLabelIds((prev) => ({
                                  ...prev,
                                  [p.id]: e.target.checked,
                                }))
                              }
                              aria-label={`Select ${p.name} for barcode printing`}
                              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600 disabled:opacity-40"
                            />
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">{p.name}</td>
                          <td className="py-2 px-3">
                            {hasSku ? (
                              <span className="font-mono text-slate-700">{p.sku}</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleGenerateSingleSku(p)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                Generate SKU
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrency(p.sellingPrice, sym)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {p.stock}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <input
                              type="number"
                              min={1}
                              max={50}
                              disabled={!hasSku}
                              value={copies}
                              onChange={(e) => {
                                const val = Math.min(50, Math.max(1, Number(e.target.value) || 1));
                                setLabelCopies((prev) => ({ ...prev, [p.id]: val }));
                                if (!selectedLabelIds[p.id]) {
                                  setSelectedLabelIds((prev) => ({ ...prev, [p.id]: true }));
                                }
                              }}
                              aria-label={`Label copies for ${p.name}`}
                              className="w-16 px-2 py-1 text-right font-mono border border-slate-300 rounded bg-white disabled:opacity-40"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Printable Barcode Labels Preview Sheet */}
              {labelPreviewEntries.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center text-xs text-slate-500">
                  Select products with valid SKUs above to preview and print barcode labels.
                </div>
              ) : (
                <div
                  id="printable-barcode-sheet"
                  className={`bg-white border border-slate-200 rounded-xl p-4 ${
                    labelLayout === 'thermal' ? 'print-thermal-label max-w-[260px] mx-auto' : ''
                  }`}
                >
                  <div
                    className={`grid gap-3 ${
                      labelLayout === 'grid-4'
                        ? 'grid-cols-2 sm:grid-cols-4 print:grid-cols-4'
                        : labelLayout === 'thermal'
                        ? 'grid-cols-1'
                        : 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3'
                    }`}
                  >
                    {labelPreviewEntries.map(({ key, product }) => (
                      <div
                        key={key}
                        className="border border-dashed border-slate-300 rounded-lg p-2.5 bg-white flex flex-col items-center justify-between text-center break-inside-avoid"
                      >
                        {labelShowShop && (
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600 truncate w-full">
                            {settings.shopName}
                          </div>
                        )}
                        {labelShowName && (
                          <div className="text-xs font-semibold text-slate-900 truncate w-full mt-0.5">
                            {product.name}
                          </div>
                        )}
                        <div className="w-full max-w-[180px] my-1">
                          <BarcodeSvg value={product.sku} height={38} showText />
                        </div>
                        {labelShowPrice && (
                          <div className="text-xs font-bold font-mono tabular-nums text-slate-900">
                            MRP {formatCurrency(product.sellingPrice, sym)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-500">No products match your current filter.</p>
              <button
                type="button"
                onClick={openNewProductModal}
                className="mt-3 px-4 py-2 text-sm font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer"
              >
                Add New Product
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Item &amp; SKU</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Purchase Price</th>
                    <th className="py-3 px-4 text-right">Selling Price</th>
                    <th className="py-3 px-4 text-right">Unit Margin</th>
                    <th className="py-3 px-4 text-right">Stock</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredProducts.map((p) => {
                    const margin = p.sellingPrice - p.purchasePrice;
                    const marginPct = p.purchasePrice > 0 ? (margin / p.purchasePrice) * 100 : 0;
                    const isOut = p.stock === 0;
                    const isLow = p.stock > 0 && p.stock <= p.lowStockThreshold;
                    const isCatBlocked = isCategoryBlocked(p.category);

                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors ${
                          isCatBlocked ? 'bg-red-50/30' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">{p.name}</span>
                            {isCatBlocked && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-red-100 text-red-700 border border-red-200 rounded">
                                Blocked
                              </span>
                            )}
                          </div>
                          {hasValidSku(p.sku) ? (
                            <div className="text-xs font-mono text-slate-500 mt-0.5">{p.sku}</div>
                          ) : (
                            <div className="mt-1 flex items-center gap-2">
                              <span className="text-[11px] font-medium text-amber-700">No SKU</span>
                              {!isCatBlocked && (
                                <button
                                  type="button"
                                  onClick={() => handleGenerateSingleSku(p)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded cursor-pointer"
                                >
                                  <Sparkles className="w-3 h-3" />
                                  Generate SKU
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{p.category}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(p.purchasePrice, sym)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(p.sellingPrice, sym)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums text-xs ${
                            margin >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {formatCurrency(margin, sym)} ({marginPct.toFixed(0)}%)
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="font-mono tabular-nums font-semibold text-slate-900">
                            {p.stock}
                          </div>
                          <div
                            className={`text-xs font-medium ${
                              isOut ? 'text-red-600' : isLow ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isCatBlocked ? (
                            <span className="text-[11px] font-semibold text-red-700">
                              Locked by Developer
                            </span>
                          ) : confirmDeleteId === p.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProduct(p.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openPurchaseModal(p)}
                                title="Add Purchase Stock"
                                className="px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50 border border-teal-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                + Stock
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditProductModal(p)}
                                aria-label={`Edit ${p.name}`}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(p.id)}
                                aria-label={`Delete ${p.name}`}
                                className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {sortedPurchases.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm text-slate-500">No purchase entries recorded yet.</p>
              <button
                type="button"
                onClick={() => openPurchaseModal()}
                className="mt-3 px-4 py-2 text-sm font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer"
              >
                Log First Purchase
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Product &amp; SKU</th>
                    <th className="py-3 px-4">Supplier / Note</th>
                    <th className="py-3 px-4 text-right">Qty Added</th>
                    <th className="py-3 px-4 text-right">Unit Cost</th>
                    <th className="py-3 px-4 text-right">Total Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {sortedPurchases.map((pur) => (
                    <tr key={pur.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {formatDisplayDate(pur.date)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{pur.productName}</div>
                        <div className="text-xs font-mono text-slate-500">{pur.sku}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900">{pur.supplier}</div>
                        {pur.note && <div className="text-xs text-slate-500">{pur.note}</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                        +{pur.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatCurrency(pur.unitCost, sym)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(pur.totalCost, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleProductSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Item Name</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. India Gate Basmati Rice (5 kg)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                  <input
                    type="text"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="e.g. Groceries"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-sm font-medium text-slate-700">
                      SKU / Barcode <span className="text-xs font-normal text-slate-400">(Optional)</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateModalSku}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Generate SKU
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="e.g. GRC-105 or click Generate SKU"
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Purchase Price ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formPurchasePrice}
                    onChange={(e) => setFormPurchasePrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Selling Price ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formSellingPrice}
                    onChange={(e) => setFormSellingPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Available Quantity
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formStock}
                    onChange={(e) => setFormStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Low Stock Alert At
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={formThreshold}
                    onChange={(e) => setFormThreshold(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
              </div>

              {formError && (
                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  {editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Purchase Modal */}
      {purchaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Record Stock Purchase</h2>
              <button
                type="button"
                onClick={() => setPurchaseModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePurchaseSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Select Product</label>
                <select
                  value={purProductId}
                  onChange={(e) => handlePurchaseProductChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  required
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) — Current Stock: {p.stock}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Purchased Quantity
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={purQuantity}
                    onChange={(e) => setPurQuantity(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Purchase Unit Cost ({sym})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={purUnitCost}
                    onChange={(e) => setPurUnitCost(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Supplier Name</label>
                  <input
                    type="text"
                    value={purSupplier}
                    onChange={(e) => setPurSupplier(e.target.value)}
                    placeholder="e.g. Mahalaxmi Distributors"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Purchase Date</label>
                  <input
                    type="date"
                    value={purDate}
                    onChange={(e) => setPurDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Note (Optional)</label>
                <input
                  type="text"
                  value={purNote}
                  onChange={(e) => setPurNote(e.target.value)}
                  placeholder="Bill number or batch reference"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>

              {selectedPurchaseProduct && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-sm flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-slate-600">Updated Stock: </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {selectedPurchaseProduct.stock} → {selectedPurchaseProduct.stock + Math.max(0, previewQty)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-600">Total Purchase Amount: </span>
                    <span className="font-mono font-bold text-teal-800 tabular-nums">
                      {formatCurrency(Math.max(0, previewQty) * Math.max(0, previewCost), sym)}
                    </span>
                  </div>
                </div>
              )}

              {purError && (
                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {purError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPurchaseModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                >
                  Save Purchase &amp; Update Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import / Update Modal */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-700" />
                <h2 className="text-base font-bold text-slate-900">
                  Bulk CSV Product Import &amp; Update
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 overflow-y-auto flex-1">
              {/* Step 1: Download Template / Export Existing */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600 space-y-1">
                  <div className="font-semibold text-slate-900">
                    Prepare your spreadsheet (.csv)
                  </div>
                  <p>
                    Required columns: <strong className="font-mono text-slate-800">SKU</strong>,{' '}
                    <strong className="font-mono text-slate-800">Item Name</strong>,{' '}
                    <strong className="font-mono text-slate-800">Selling Price</strong>. Optional:{' '}
                    <span className="font-mono">Category</span>,{' '}
                    <span className="font-mono">Purchase Price</span>,{' '}
                    <span className="font-mono">Stock</span>,{' '}
                    <span className="font-mono">Low Stock Threshold</span>. Matching SKUs update
                    existing items; new SKUs create new products.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      downloadCsvFile(buildSampleProductsCsv(), 'billbox-products-template.csv')
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Sample Template
                  </button>
                  {products.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadCsvFile(
                          buildProductsExportCsv(products),
                          `billbox-inventory-${getTodayISO()}.csv`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Current Catalog
                    </button>
                  )}
                </div>
              </div>

              {/* Step 2: File Upload & Stock Mode */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className="md:col-span-7">
                  <input
                    ref={csvFileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileSelected}
                    className="hidden"
                    id="inventory-csv-upload"
                  />
                  <label
                    htmlFor="inventory-csv-upload"
                    className="flex items-center justify-between gap-3 px-4 py-3 border-2 border-dashed border-slate-300 hover:border-teal-600 rounded-xl bg-white cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Upload className="w-5 h-5 text-teal-700 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {csvFileName || 'Choose a CSV file to upload'}
                        </div>
                        <div className="text-xs text-slate-500">
                          Click to browse .csv file from your computer
                        </div>
                      </div>
                    </div>
                    <span className="px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 rounded-lg shrink-0">
                      Browse CSV
                    </span>
                  </label>
                </div>

                <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">
                    For Matching Existing SKUs:
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCsvStockMode('replace')}
                      className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        csvStockMode === 'replace'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Set / Replace Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setCsvStockMode('add')}
                      className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        csvStockMode === 'add'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Add to Current Stock
                    </button>
                  </div>
                </div>
              </div>

              {csvFatalError && (
                <div
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
                >
                  {csvFatalError}
                </div>
              )}

              {/* Step 3: Preview Parsed Rows */}
              {csvPreviewRows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-semibold text-emerald-700">
                        {csvCounts.newCount} New Products
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-semibold text-teal-700">
                        {csvCounts.updateCount} Updates by SKU
                      </span>
                      {csvCounts.errorCount > 0 && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-semibold text-red-600">
                            {csvCounts.errorCount} Skipped (Errors)
                          </span>
                        </>
                      )}
                    </div>
                    <span className="text-slate-500">
                      Showing {csvPreviewRows.length} parsed rows
                    </span>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2 px-3">Row</th>
                          <th className="py-2 px-3">Action</th>
                          <th className="py-2 px-3">SKU</th>
                          <th className="py-2 px-3">Item Name &amp; Category</th>
                          <th className="py-2 px-3 text-right">Purchase</th>
                          <th className="py-2 px-3 text-right">Selling</th>
                          <th className="py-2 px-3 text-right">Stock</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {csvPreviewRows.map((row) => {
                          const isErr = row.status === 'error';
                          const nextStock =
                            row.status === 'update' && row.existingProduct
                              ? csvStockMode === 'add'
                                ? row.existingProduct.stock + row.data.stock
                                : row.data.stock
                              : row.data.stock;

                          return (
                            <tr
                              key={`${row.rowNumber}-${row.data.sku}`}
                              className={isErr ? 'bg-red-50/50 text-red-700' : 'hover:bg-slate-50'}
                            >
                              <td className="py-2 px-3 font-mono text-slate-500">
                                #{row.rowNumber}
                              </td>
                              <td className="py-2 px-3 font-semibold whitespace-nowrap">
                                {row.status === 'new' && (
                                  <span className="text-emerald-700">New</span>
                                )}
                                {row.status === 'update' && (
                                  <span className="text-teal-700">Update</span>
                                )}
                                {isErr && <span className="text-red-600">Error</span>}
                              </td>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                                {row.data.sku || '—'}
                              </td>
                              <td className="py-2 px-3">
                                <div className="font-medium text-slate-900">
                                  {row.data.name || '—'}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {isErr ? row.error : row.data.category}
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {isErr ? '—' : formatCurrency(row.data.purchasePrice, sym)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                                {isErr ? '—' : formatCurrency(row.data.sellingPrice, sym)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                {isErr ? (
                                  '—'
                                ) : row.status === 'update' && row.existingProduct ? (
                                  <span>
                                    <span className="text-slate-400">
                                      {row.existingProduct.stock} →{' '}
                                    </span>
                                    <strong className="text-slate-900">{nextStock}</strong>
                                  </span>
                                ) : (
                                  <strong className="text-slate-900">{nextStock}</strong>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-500">
                {csvCounts.validCount > 0
                  ? `${csvCounts.validCount} valid products ready to import/update`
                  : 'Upload a CSV file to preview changes'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={csvCounts.validCount === 0}
                  onClick={handleConfirmCsvImport}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Import &amp; Update ({csvCounts.validCount}) Products
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

