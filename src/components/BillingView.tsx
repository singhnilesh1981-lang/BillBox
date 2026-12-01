import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Minus,
  Plus,
  Receipt,
  ScanBarcode,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  CustomerAccount,
  NavigationTab,
  PaymentMode,
  Product,
  SaleInvoice,
  ShopSettings,
  UserRole,
} from '../types/shop';
import { formatCurrency } from '../services/storage';
import { useLanguage } from '../i18n/LanguageContext';

// Sanitized product view: strictly excludes purchasePrice so Staff cannot see cost or profit
export type BillingProduct = Omit<Product, 'purchasePrice'>;

interface CartLine {
  productId: string;
  productName: string;
  sku: string;
  sellingPrice: number;
  availableStock: number;
  quantity: number;
}

interface BillingViewProps {
  role: UserRole;
  settings: ShopSettings;
  products: BillingProduct[];
  customers: CustomerAccount[];
  blockedCategories?: string[];
  onSwitchProfile: (profileId: string) => void;
  onNavigate?: (tab: NavigationTab) => void;
  onGenerateInvoice: (payload: {
    customerName: string;
    customerPhone: string;
    items: { productId: string; quantity: number }[];
    discountType: 'flat' | 'percent';
    discountValue: number;
    gstRate: number;
    paymentMode: PaymentMode;
    amountPaidNow: number;
  }) => { ok: boolean; error?: string; invoice?: SaleInvoice };
}

export const BillingView: React.FC<BillingViewProps> = ({
  role,
  settings,
  products,
  customers,
  blockedCategories = [],
  onSwitchProfile,
  onNavigate,
  onGenerateInvoice,
}) => {
  const { t } = useLanguage();
  const sym = settings.currencySymbol;
  const blockedCategorySet = useMemo(
    () => new Set(blockedCategories.map((c) => c.trim().toLowerCase()).filter(Boolean)),
    [blockedCategories]
  );
  const isCategoryBlocked = (cat: string) =>
    blockedCategorySet.has(cat.trim().toLowerCase());
  const isOwner = role === 'owner';
  const canDiscount = isOwner || settings.staffPermissions.canApplyDiscount;
  const canUdhar = isOwner || settings.staffPermissions.canManageUdhar;

  const [inputMode, setInputMode] = useState<'search' | 'barcode'>('search');
  const [search, setSearch] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [autoAddExact, setAutoAddExact] = useState(false);
  const [continuousCamera, setContinuousCamera] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const lastCameraScanRef = useRef<{ code: string; at: number } | null>(null);

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [quickSelectId, setQuickSelectId] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const cartRef = useRef<CartLine[]>(cart);
  cartRef.current = cart;

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [discountValue, setDiscountValue] = useState('0');
  const [gstRate, setGstRate] = useState(String(settings.defaultGstRate));
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Cash');
  const [udharPaidInput, setUdharPaidInput] = useState('0');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (inputMode === 'barcode' && !cameraOpen) {
      barcodeInputRef.current?.focus();
    }
  }, [inputMode, cameraOpen]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (inputMode === 'search' && q) {
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, search, categoryFilter, inputMode]);

  const addProductToCart = (product: BillingProduct): boolean => {
    setErrorMsg('');
    if (isCategoryBlocked(product.category)) {
      setErrorMsg(
        `Category "${product.category}" is blocked by the Web App Developer and cannot be billed.`
      );
      return false;
    }
    if (product.stock <= 0) {
      setErrorMsg(`"${product.name}" is currently out of stock.`);
      return false;
    }

    const currentLine = cartRef.current.find((c) => c.productId === product.id);
    if (currentLine && currentLine.quantity + 1 > product.stock) {
      setErrorMsg(
        `Cannot add more "${product.name}". Only ${product.stock} units available in stock.`
      );
      return false;
    }

    const nextCart: CartLine[] = currentLine
      ? cartRef.current.map((c) =>
          c.productId === product.id
            ? { ...c, quantity: c.quantity + 1, availableStock: product.stock }
            : c
        )
      : [
          ...cartRef.current,
          {
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            sellingPrice: product.sellingPrice,
            availableStock: product.stock,
            quantity: 1,
          },
        ];

    cartRef.current = nextCart;
    setCart(nextCart);
    return true;
  };

  const handleBarcodeLookup = (code: string): boolean => {
    const clean = code.trim().toLowerCase();
    if (!clean) return false;

    const match = products.find((p) => p.sku.trim().toLowerCase() === clean);
    if (!match) {
      setScanFeedback({
        type: 'err',
        text: `No product found with SKU/Barcode "${code.trim()}".`,
      });
      if (inputMode === 'barcode') {
        barcodeInputRef.current?.focus();
      }
      return false;
    }

    if (isCategoryBlocked(match.category)) {
      setScanFeedback({
        type: 'err',
        text: `"${match.name}" belongs to blocked category "${match.category}" (Developer lock).`,
      });
      setBarcodeInput('');
      if (inputMode === 'barcode') {
        barcodeInputRef.current?.focus();
      }
      return false;
    }

    if (match.stock <= 0) {
      setScanFeedback({ type: 'err', text: `"${match.name}" (${match.sku}) is out of stock.` });
      setBarcodeInput('');
      if (inputMode === 'barcode') {
        barcodeInputRef.current?.focus();
      }
      return false;
    }

    const existing = cartRef.current.find((c) => c.productId === match.id);
    const nextQty = (existing?.quantity ?? 0) + 1;
    if (nextQty > match.stock) {
      setScanFeedback({
        type: 'err',
        text: `Stock limit reached for "${match.name}" (${match.stock} available).`,
      });
      setBarcodeInput('');
      if (inputMode === 'barcode') {
        barcodeInputRef.current?.focus();
      }
      return false;
    }

    addProductToCart(match);
    setScanFeedback({
      type: 'ok',
      text: `Added: ${match.name} (${match.sku}) · ${formatCurrency(
        match.sellingPrice,
        sym
      )} · Qty in bill: ${nextQty}`,
    });
    setBarcodeInput('');
    if (inputMode === 'barcode') {
      barcodeInputRef.current?.focus();
    }
    return true;
  };

  const barcodeLookupRef = useRef(handleBarcodeLookup);
  barcodeLookupRef.current = handleBarcodeLookup;

  const continuousCameraRef = useRef(continuousCamera);
  continuousCameraRef.current = continuousCamera;

  const handleBarcodeChange = (val: string) => {
    setBarcodeInput(val);
    if (autoAddExact && val.trim()) {
      const clean = val.trim().toLowerCase();
      const exactMatch = products.find((p) => p.sku.trim().toLowerCase() === clean);
      if (exactMatch) {
        handleBarcodeLookup(val);
      }
    }
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === 'Tab') {
      if (barcodeInput.trim()) {
        e.preventDefault();
        handleBarcodeLookup(barcodeInput);
      }
    }
  };

  // Optional camera barcode scanner using browser BarcodeDetector API
  useEffect(() => {
    if (!cameraOpen) return;
    let stream: MediaStream | null = null;
    let timer: number | null = null;
    let stopped = false;
    lastCameraScanRef.current = null;

    const startCamera = async () => {
      try {
        setCameraError('');
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera access is not supported in this browser.');
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
            };
          }
        ).BarcodeDetector;

        if (!BarcodeDetectorCtor) {
          setCameraError(
            'Live camera BarcodeDetector is unavailable in this browser. Use a USB/Bluetooth barcode scanner or enter SKU in Barcode Scan mode.'
          );
          return;
        }

        const detector = new BarcodeDetectorCtor();
        timer = window.setInterval(async () => {
          if (!videoRef.current || stopped) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              const code = barcodes[0].rawValue.trim();
              if (!code) return;
              const now = Date.now();
              const prev = lastCameraScanRef.current;
              if (prev && prev.code === code && now - prev.at < 1400) {
                return;
              }
              lastCameraScanRef.current = { code, at: now };
              const ok = barcodeLookupRef.current(code);
              if (ok && !continuousCameraRef.current) {
                setCameraOpen(false);
              }
            }
          } catch {
            // ignore transient frame errors
          }
        }, 400);
      } catch {
        setCameraError('Could not access camera. Check permissions or use the SKU scanner box.');
      }
    };

    void startCamera();

    return () => {
      stopped = true;
      if (timer) window.clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [cameraOpen]);

  const handleQuickSelect = (productId: string) => {
    setQuickSelectId(productId);
    const found = products.find((p) => p.id === productId);
    if (found) {
      addProductToCart(found);
    }
    setQuickSelectId('');
  };

  const updateCartQuantity = (productId: string, nextQty: number) => {
    setErrorMsg('');
    const liveProduct = products.find((p) => p.id === productId);
    const maxStock = liveProduct ? liveProduct.stock : 0;

    if (Number.isNaN(nextQty) || nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.productId !== productId));
      return;
    }

    if (nextQty > maxStock) {
      setErrorMsg(
        `Requested quantity (${nextQty}) exceeds available stock (${maxStock}) for "${
          liveProduct?.name ?? 'item'
        }".`
      );
      return;
    }

    setCart((prev) =>
      prev.map((c) =>
        c.productId === productId
          ? { ...c, quantity: Math.floor(nextQty), availableStock: maxStock }
          : c
      )
    );
  };

  const removeFromCart = (productId: string) => {
    setErrorMsg('');
    setCart((prev) => prev.filter((c) => c.productId !== productId));
  };

  const subtotal = cart.reduce((acc, item) => acc + item.sellingPrice * item.quantity, 0);
  const parsedDiscount = canDiscount ? Math.max(0, Number(discountValue) || 0) : 0;
  const rawDiscountAmount =
    discountType === 'percent' ? (subtotal * Math.min(100, parsedDiscount)) / 100 : parsedDiscount;
  const discountAmount = Math.min(subtotal, Math.round(rawDiscountAmount * 100) / 100);
  const taxableAmount = Math.max(0, subtotal - discountAmount);
  const parsedGst = Math.max(0, Number(gstRate) || 0);
  const gstAmount = Math.round(((taxableAmount * parsedGst) / 100) * 100) / 100;
  const grandTotal = Math.round((taxableAmount + gstAmount) * 100) / 100;

  const amountPaidNow =
    paymentMode === 'Udhar'
      ? Math.min(grandTotal, Math.max(0, Number(udharPaidInput) || 0))
      : grandTotal;
  const udharBalanceDue = Math.max(0, Math.round((grandTotal - amountPaidNow) * 100) / 100);

  const hasStockConflict = cart.some((c) => {
    const live = products.find((p) => p.id === c.productId);
    return !live || c.quantity > live.stock || c.quantity <= 0;
  });

  const hasBlockedCategoryInCart = cart.some((c) => {
    const live = products.find((p) => p.id === c.productId);
    return live ? isCategoryBlocked(live.category) : false;
  });

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      setErrorMsg('Add at least one product to generate an invoice.');
      return;
    }
    if (hasBlockedCategoryInCart) {
      setErrorMsg(
        'Your bill contains an item whose category has been blocked by the Web App Developer. Remove it before billing.'
      );
      return;
    }
    if (hasStockConflict) {
      setErrorMsg('One or more items exceed available stock. Please adjust quantities.');
      return;
    }
    if (paymentMode === 'Udhar' && !customerName.trim()) {
      setErrorMsg('Customer Name is required when billing on Udhar (Credit).');
      return;
    }

    const result = onGenerateInvoice({
      customerName: customerName.trim() || 'Walk-in Customer',
      customerPhone: customerPhone.trim(),
      items: cart.map((c) => ({ productId: c.productId, quantity: c.quantity })),
      discountType,
      discountValue: parsedDiscount,
      gstRate: parsedGst,
      paymentMode,
      amountPaidNow,
    });

    if (!result.ok) {
      setErrorMsg(result.error || 'Could not generate invoice.');
      return;
    }

    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setDiscountValue('0');
    setUdharPaidInput('0');
    setPaymentMode('Cash');
    setErrorMsg('');
    setScanFeedback(null);
  };

  const availablePaymentModes: PaymentMode[] = canUdhar
    ? ['Cash', 'UPI', 'Card', 'Udhar']
    : ['Cash', 'UPI', 'Card'];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('billingTitle')}</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {t('billingSubtitle')}
        </p>
      </div>

      {blockedCategorySet.size > 0 && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex flex-wrap items-center gap-2"
        >
          <span className="font-bold">Categories blocked by Web App Developer:</span>
          <span className="font-medium">{blockedCategories.join(', ')}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Barcode Scanner + Product Catalog */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 space-y-3">
            {/* Input Mode Switcher: Search vs Barcode Scanner */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Product entry mode"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'search'}
                  onClick={() => {
                    setInputMode('search');
                    setScanFeedback(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    inputMode === 'search'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  {t('searchProductsTab')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'barcode'}
                  onClick={() => setInputMode('barcode')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    inputMode === 'barcode'
                      ? 'bg-teal-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ScanBarcode className="w-3.5 h-3.5" />
                  {t('barcodeScanTab')}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {t('cameraScan')}
              </button>
            </div>

            {inputMode === 'barcode' ? (
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <ScanBarcode className="w-4 h-4 text-teal-700 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={barcodeInputRef}
                      type="text"
                      value={barcodeInput}
                      onChange={(e) => handleBarcodeChange(e.target.value)}
                      onKeyDown={handleBarcodeKeyDown}
                      placeholder={t('barcodePlaceholder')}
                      aria-label="Barcode or SKU scanner input"
                      autoComplete="off"
                      className="w-full pl-9 pr-8 py-2 text-sm font-mono bg-teal-50/40 border border-teal-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-700"
                    />
                    {barcodeInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setBarcodeInput('');
                          barcodeInputRef.current?.focus();
                        }}
                        aria-label="Clear barcode input"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleBarcodeLookup(barcodeInput)}
                    disabled={!barcodeInput.trim()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                  >
                    {t('addBySku')}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoAddExact}
                      onChange={(e) => {
                        setAutoAddExact(e.target.checked);
                        barcodeInputRef.current?.focus();
                      }}
                      className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                    />
                    <span>{t('autoAddExactSku')}</span>
                  </label>
                  <span>Supports USB/Bluetooth barcode scanners (Enter / Tab)</span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    aria-label="Search products"
                    className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={quickSelectId}
                  onChange={(e) => handleQuickSelect(e.target.value)}
                  aria-label="Quick select product"
                  className="sm:w-56 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  <option value="">{t('quickAddProduct')}</option>
                  {products.map((p) => {
                    const catBlocked = isCategoryBlocked(p.category);
                    return (
                      <option key={p.id} value={p.id} disabled={p.stock <= 0 || catBlocked}>
                        {p.name} ({formatCurrency(p.sellingPrice, sym)} ·{' '}
                        {catBlocked ? 'Blocked Category' : `Stock: ${p.stock}`})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {scanFeedback && (
              <div
                role="status"
                className={`text-xs px-3 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${
                  scanFeedback.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <span>{scanFeedback.text}</span>
                <button
                  type="button"
                  onClick={() => setScanFeedback(null)}
                  aria-label="Dismiss scan message"
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No products match your search.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[580px] overflow-y-auto">
              {filteredProducts.map((product) => {
                const inCart = cart.find((c) => c.productId === product.id);
                const isCatBlocked = isCategoryBlocked(product.category);
                const isOut = product.stock <= 0;
                const isLow = product.stock > 0 && product.stock <= product.lowStockThreshold;
                const remaining = product.stock - (inCart?.quantity ?? 0);

                return (
                  <div
                    key={product.id}
                    className={`flex items-center justify-between gap-4 px-4 py-3 transition-colors ${
                      isCatBlocked ? 'bg-red-50/30 opacity-75' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {product.name}
                        </span>
                        {isCatBlocked && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide bg-red-100 text-red-700 border border-red-200 rounded shrink-0">
                            Blocked
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono">{product.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span>{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-medium tabular-nums ${
                            isOut
                              ? 'text-red-600'
                              : isLow
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {isOut ? 'Out of stock' : `${product.stock} in stock`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {formatCurrency(product.sellingPrice, sym)}
                        </div>
                        {inCart && (
                          <div className="text-xs text-teal-700 font-medium tabular-nums">
                            {inCart.quantity} in bill
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isCatBlocked || isOut || remaining <= 0}
                        onClick={() => addProductToCart(product)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {isCatBlocked ? 'Blocked' : t('add')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Bill Builder */}
        <form
          onSubmit={handleCheckout}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-teal-700" />
              <h2 className="text-base font-bold text-slate-900">{t('currentBill')}</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setErrorMsg('');
                }}
                className="text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer"
              >
                {t('clearAll')}
              </button>
            )}
          </div>

          <div className="p-5 space-y-4">
            {/* Bill Shop Header Indicator */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-md border border-slate-200 bg-white flex items-center justify-center overflow-hidden p-0.5 shrink-0">
                  {settings.shopLogo ? (
                    <img
                      src={settings.shopLogo}
                      alt={settings.shopName}
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <Store className="w-4 h-4 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">{t('billHeaderShop')}</div>
                  {isOwner && settings.shopProfiles.length > 1 ? (
                    <select
                      value={settings.activeProfileId}
                      onChange={(e) => onSwitchProfile(e.target.value)}
                      aria-label="Select shop profile for bill"
                      className="text-xs font-semibold text-slate-900 bg-transparent border-0 p-0 focus:outline-none cursor-pointer max-w-full truncate"
                    >
                      {settings.shopProfiles.map((prof) => (
                        <option key={prof.id} value={prof.id}>
                          {prof.shopName} ({prof.ownerName})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {settings.shopName}
                    </div>
                  )}
                </div>
              </div>

              {isOwner && onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('changeLogoName')}
                </button>
              )}
            </div>

            {/* Customer Info (with quick autocomplete from Udhar Khata customers) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t('customerName')} {paymentMode === 'Udhar' ? '(Required)' : ''}
                </label>
                <input
                  type="text"
                  list="khata-customers-list"
                  value={customerName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomerName(val);
                    const matched = customers.find(
                      (c) => c.name.toLowerCase() === val.trim().toLowerCase()
                    );
                    if (matched && matched.phone) {
                      setCustomerPhone(matched.phone);
                    }
                  }}
                  placeholder={t('walkInCustomer')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
                <datalist id="khata-customers-list">
                  {customers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t('whatsappPhone')}
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            {/* Cart Items */}
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {cart.length === 0 ? (
                <div className="py-8 px-4 text-center text-sm text-slate-500">
                  Scan a barcode or select products from the left list to build an invoice.
                </div>
              ) : (
                cart.map((item) => {
                  const live = products.find((p) => p.id === item.productId);
                  const maxStock = live ? live.stock : item.availableStock;

                  return (
                    <div key={item.productId} className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {item.productName}
                          </div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {formatCurrency(item.sellingPrice, sym)} each · Stock: {maxStock}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.productId)}
                          aria-label={`Remove ${item.productName}`}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item.productId, item.quantity - 1)}
                            aria-label="Decrease quantity"
                            className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={maxStock}
                            value={item.quantity}
                            onChange={(e) =>
                              updateCartQuantity(item.productId, parseInt(e.target.value, 10))
                            }
                            aria-label={`Quantity for ${item.productName}`}
                            className="w-12 text-center text-sm font-mono tabular-nums py-1 border-x border-slate-300 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={item.quantity >= maxStock}
                            onClick={() => updateCartQuantity(item.productId, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {formatCurrency(item.sellingPrice * item.quantity, sym)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Discount & GST Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t('discount')} {canDiscount ? '' : '(Disabled by Owner)'}
                </label>
                <div className="flex">
                  <select
                    value={discountType}
                    disabled={!canDiscount}
                    onChange={(e) => setDiscountType(e.target.value as 'flat' | 'percent')}
                    aria-label="Discount type"
                    className="px-2 py-2 text-xs font-medium bg-slate-50 border border-r-0 border-slate-300 rounded-l-lg text-slate-700 focus:outline-none disabled:opacity-60"
                  >
                    <option value="flat">{sym}</option>
                    <option value="percent">%</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={!canDiscount}
                    value={canDiscount ? discountValue : '0'}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-r-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {t('gstRate')}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={['0', '5', '12', '18'].includes(gstRate) ? gstRate : 'custom'}
                    onChange={(e) => {
                      if (e.target.value !== 'custom') setGstRate(e.target.value);
                    }}
                    aria-label="Select GST rate"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  >
                    <option value="0">0% (No GST)</option>
                    <option value="5">5% GST</option>
                    <option value="12">12% GST</option>
                    <option value="18">18% GST</option>
                    <option value="custom">Custom</option>
                  </select>
                  {!['0', '5', '12', '18'].includes(gstRate) && (
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={gstRate}
                      onChange={(e) => setGstRate(e.target.value)}
                      className="w-20 px-2 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Payment Mode Selector */}
            <div className="space-y-2.5 pt-1">
              <label className="block text-xs font-medium text-slate-600">{t('paymentMode')}</label>
              <div className="grid grid-cols-4 gap-1.5">
                {availablePaymentModes.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMode(mode)}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      paymentMode === mode
                        ? mode === 'Udhar'
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {paymentMode === 'Udhar' && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-medium text-amber-900">
                      Amount Paid Upfront ({sym})
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={grandTotal}
                      step="0.01"
                      value={udharPaidInput}
                      onChange={(e) => setUdharPaidInput(e.target.value)}
                      className="w-28 px-2.5 py-1 text-sm font-mono tabular-nums bg-white border border-amber-300 rounded-md text-right"
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs font-semibold text-red-700">
                    <span>Added to Udhar Khata:</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(udharBalanceDue, sym)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
              >
                {errorMsg}
              </div>
            )}

            {/* Totals Summary */}
            <div className="pt-3 border-t border-slate-200 space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t('subtotal')}</span>
                <span className="font-mono tabular-nums">{formatCurrency(subtotal, sym)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>{t('discount')}</span>
                  <span className="font-mono tabular-nums">-{formatCurrency(discountAmount, sym)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>GST ({parsedGst}%)</span>
                <span className="font-mono tabular-nums">+{formatCurrency(gstAmount, sym)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-lg font-bold text-slate-900">
                <span>{t('grandTotal')}</span>
                <span className="font-mono tabular-nums">{formatCurrency(grandTotal, sym)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={cart.length === 0 || hasStockConflict}
              className="w-full py-2.5 px-4 inline-flex items-center justify-center gap-2 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Receipt className="w-4 h-4" />
              {t('generateInvoicePrint')}
            </button>
          </div>
        </form>
      </div>

      {/* Camera Barcode Scanner Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <span className="text-sm font-bold text-slate-900">Camera Barcode Scanner</span>
              <button
                type="button"
                onClick={() => setCameraOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="aspect-video bg-slate-900 rounded-lg overflow-hidden flex items-center justify-center">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={continuousCamera}
                    onChange={(e) => setContinuousCamera(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  <span>Keep scanner open for multiple items</span>
                </label>
              </div>
              {scanFeedback && (
                <div
                  className={`text-xs px-3 py-2 rounded-lg border ${
                    scanFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {scanFeedback.text}
                </div>
              )}
              {cameraError ? (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  {cameraError}
                </div>
              ) : (
                <p className="text-xs text-slate-500 text-center">
                  Point the camera at a product barcode matching an inventory SKU.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
