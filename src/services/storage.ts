import {
  AuthUser,
  CustomerAccount,
  Expense,
  Product,
  PurchaseRecord,
  SaleInvoice,
  ShopDatabase,
  ShopSettings,
  StaffAccount,
} from '../types/shop';
import { createSeedData } from './seedData';

const STORAGE_KEYS = {
  DATABASE: 'vyapardesk_db_v1',
  SESSION: 'vyapardesk_session_v1',
} as const;

export function hydrateDatabase(raw: Partial<ShopDatabase> | null | undefined): ShopDatabase {
  const fallback = createSeedData();
  if (!raw || typeof raw !== 'object') return fallback;

  const mergedSettings: ShopSettings = {
    ...fallback.settings,
    ...(raw.settings ?? {}),
    invoiceTerms:
      typeof raw.settings?.invoiceTerms === 'string'
        ? raw.settings.invoiceTerms
        : fallback.settings.invoiceTerms,
    staffPermissions: {
      ...fallback.settings.staffPermissions,
      ...(raw.settings?.staffPermissions ?? {}),
    },
  };

  if (!Array.isArray(mergedSettings.shopProfiles) || mergedSettings.shopProfiles.length === 0) {
    mergedSettings.shopProfiles = [
      {
        id: 'profile-1',
        ownerName: mergedSettings.ownerName || 'Shop Owner',
        shopName: mergedSettings.shopName || fallback.settings.shopName,
        shopLogo: mergedSettings.shopLogo || '',
        address: mergedSettings.address || '',
        phone: mergedSettings.phone || '',
        gstin: mergedSettings.gstin || '',
        upiId: mergedSettings.upiId || '',
      },
    ];
    mergedSettings.activeProfileId = mergedSettings.shopProfiles[0].id;
  }

  const hydratedSales: SaleInvoice[] = (Array.isArray(raw.sales) ? raw.sales : fallback.sales).map(
    (s) => ({
      ...s,
      paymentMode: s.paymentMode ?? 'Cash',
      amountPaid: typeof s.amountPaid === 'number' ? s.amountPaid : s.grandTotal,
      balanceDue: typeof s.balanceDue === 'number' ? s.balanceDue : 0,
      status: s.status ?? 'completed',
    })
  );

  const hydratedCustomers: CustomerAccount[] = Array.isArray(raw.customers)
    ? raw.customers
    : fallback.customers;

  const hydratedStaff: StaffAccount[] =
    Array.isArray(raw.staffAccounts) && raw.staffAccounts.length > 0
      ? raw.staffAccounts
      : fallback.staffAccounts;

  return {
    settings: mergedSettings,
    products: Array.isArray(raw.products) ? raw.products : fallback.products,
    purchases: Array.isArray(raw.purchases) ? raw.purchases : fallback.purchases,
    sales: hydratedSales,
    expenses: Array.isArray(raw.expenses) ? raw.expenses : fallback.expenses,
    customers: hydratedCustomers,
    staffAccounts: hydratedStaff,
  };
}

export interface ShopRepository {
  loadDatabase(): ShopDatabase;
  saveDatabase(db: ShopDatabase): void;
  resetDatabase(): ShopDatabase;
  loadSession(): AuthUser | null;
  saveSession(user: AuthUser | null): void;
}

export const localStorageRepository: ShopRepository = {
  loadDatabase(): ShopDatabase {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.DATABASE);
      if (!raw) {
        const seeded = createSeedData();
        window.localStorage.setItem(STORAGE_KEYS.DATABASE, JSON.stringify(seeded));
        return seeded;
      }
      return hydrateDatabase(JSON.parse(raw) as Partial<ShopDatabase>);
    } catch {
      return createSeedData();
    }
  },

  saveDatabase(db: ShopDatabase): void {
    window.localStorage.setItem(STORAGE_KEYS.DATABASE, JSON.stringify(db));
  },

  resetDatabase(): ShopDatabase {
    const seeded = createSeedData();
    window.localStorage.setItem(STORAGE_KEYS.DATABASE, JSON.stringify(seeded));
    return seeded;
  },

  loadSession(): AuthUser | null {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.SESSION);
      if (!raw) return null;
      return JSON.parse(raw) as AuthUser;
    } catch {
      return null;
    }
  },

  saveSession(user: AuthUser | null): void {
    if (!user) {
      window.localStorage.removeItem(STORAGE_KEYS.SESSION);
    } else {
      window.localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(user));
    }
  },
};

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthStartISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function getRelativeDateISO(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatCurrency(amount: number, symbol = '₹'): string {
  const isNeg = amount < 0;
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${isNeg ? '-' : ''}${symbol}${formatted}`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts.map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function generateNextInvoiceNumber(sales: SaleInvoice[]): string {
  const year = new Date().getFullYear();
  let maxSeq = 1000;
  for (const s of sales) {
    const match = s.invoiceNumber.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `INV-${year}-${maxSeq + 1}`;
}

export function buildUpiPaymentUri(
  upiId: string,
  payeeName: string,
  amount: number,
  note: string
): string {
  const pa = encodeURIComponent(upiId.trim());
  const pn = encodeURIComponent(payeeName.trim() || 'Shop');
  const am = amount > 0 ? `&am=${amount.toFixed(2)}` : '';
  const tn = encodeURIComponent(note);
  return `upi://pay?pa=${pa}&pn=${pn}${am}&cu=INR&tn=${tn}`;
}

export function buildWhatsAppInvoiceText(invoice: SaleInvoice, settings: ShopSettings): string {
  const sym = settings.currencySymbol;
  const shopTitle = invoice.billShopName || settings.shopName;
  const shopAddress = invoice.billAddress !== undefined ? invoice.billAddress : settings.address;
  const lines: string[] = [
    `*${shopTitle}*`,
    shopAddress ? shopAddress : '',
    `Invoice: *${invoice.invoiceNumber}*${invoice.status === 'returned' ? ' (RETURNED)' : ''}`,
    `Date: ${formatDisplayDate(invoice.date)}`,
    invoice.customerName ? `Customer: ${invoice.customerName}` : '',
    `Payment Mode: ${invoice.paymentMode}`,
    '--------------------------------',
    '*Items:*',
    ...invoice.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.productName}\n   ${item.quantity} x ${sym}${item.sellingPrice.toFixed(2)} = ${sym}${item.lineTotal.toFixed(2)}`
    ),
    '--------------------------------',
    `Subtotal: ${sym}${invoice.subtotal.toFixed(2)}`,
  ];

  if (invoice.discountAmount > 0) {
    lines.push(`Discount: -${sym}${invoice.discountAmount.toFixed(2)}`);
  }
  if (invoice.gstAmount > 0) {
    lines.push(`GST (${invoice.gstRate}%): +${sym}${invoice.gstAmount.toFixed(2)}`);
  }
  lines.push(`*Total Amount: ${sym}${invoice.grandTotal.toFixed(2)}*`);
  if (invoice.balanceDue > 0 && invoice.status === 'completed') {
    lines.push(`Paid: ${sym}${invoice.amountPaid.toFixed(2)}`);
    lines.push(`*Balance Due (Udhar): ${sym}${invoice.balanceDue.toFixed(2)}*`);
  }
  lines.push('');
  lines.push('Thank you for shopping with us!');

  return lines.filter(Boolean).join('\n');
}

export function buildWhatsAppInvoiceUrl(invoice: SaleInvoice, settings: ShopSettings): string {
  const text = encodeURIComponent(buildWhatsAppInvoiceText(invoice, settings));
  const cleanedPhone = invoice.customerPhone.replace(/\D/g, '');
  if (cleanedPhone.length >= 10) {
    const withCountry = cleanedPhone.length === 10 ? `91${cleanedPhone}` : cleanedPhone;
    return `https://wa.me/${withCountry}?text=${text}`;
  }
  return `https://wa.me/?text=${text}`;
}

export function isOwnerOnlyTab(tab: string, permissions?: ShopSettings['staffPermissions']): boolean {
  if (['dashboard', 'inventory', 'expenses', 'reports', 'settings'].includes(tab)) return true;
  if (tab === 'sales' && permissions && !permissions.canViewSalesHistory) return true;
  if (tab === 'khata' && permissions && !permissions.canManageUdhar) return true;
  return false;
}

export function sanitizeProductForStaff(p: Product): Omit<Product, 'purchasePrice'> {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    sku: p.sku,
    sellingPrice: p.sellingPrice,
    stock: p.stock,
    lowStockThreshold: p.lowStockThreshold,
    updatedAt: p.updatedAt,
  };
}

export interface LowStockAlertItem {
  product: Product;
  effectiveThreshold: number;
  shortfall: number;
}

export function getLowStockProducts(
  products: Product[],
  settings: ShopSettings
): LowStockAlertItem[] {
  return products
    .map((product) => {
      const effectiveThreshold =
        settings.thresholdMode === 'per-product'
          ? product.lowStockThreshold
          : settings.minStockThreshold;
      return {
        product,
        effectiveThreshold,
        shortfall: Math.max(0, effectiveThreshold - product.stock),
      };
    })
    .filter((entry) => entry.product.stock < entry.effectiveThreshold)
    .sort((a, b) => a.product.stock - b.product.stock);
}

export function resizeLogoImageFile(file: File, maxDimension = 200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface DatabaseBackupEnvelope {
  app: 'BillBox';
  schemaVersion: 1;
  exportedAt: string;
  data: ShopDatabase;
}

export function createDatabaseBackupJson(db: ShopDatabase): string {
  const envelope: DatabaseBackupEnvelope = {
    app: 'BillBox',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    data: db,
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseImportedDatabaseJson(rawText: string):
  | {
      ok: true;
      database: ShopDatabase;
      summary: {
        products: number;
        purchases: number;
        sales: number;
        expenses: number;
        profiles: number;
      };
    }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<DatabaseBackupEnvelope> & Partial<ShopDatabase>;
    const candidate = (
      parsed && typeof parsed === 'object' && 'data' in parsed && parsed.data
        ? parsed.data
        : parsed
    ) as Partial<ShopDatabase>;

    if (!candidate || typeof candidate !== 'object') {
      return { ok: false, error: 'Invalid backup file structure.' };
    }

    if (
      !Array.isArray(candidate.products) ||
      !Array.isArray(candidate.purchases) ||
      !Array.isArray(candidate.sales) ||
      !Array.isArray(candidate.expenses)
    ) {
      return {
        ok: false,
        error:
          'This JSON file is missing required shop tables (products, purchases, sales, or expenses).',
      };
    }

    if (!candidate.settings || typeof candidate.settings !== 'object') {
      return { ok: false, error: 'This JSON file is missing shop settings.' };
    }

    const database = hydrateDatabase(candidate);

    return {
      ok: true,
      database,
      summary: {
        products: database.products.length,
        purchases: database.purchases.length,
        sales: database.sales.length,
        expenses: database.expenses.length,
        profiles: database.settings.shopProfiles.length,
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON. Please select a valid BillBox backup file.' };
  }
}

export type { CustomerAccount, Expense, PurchaseRecord, StaffAccount };
