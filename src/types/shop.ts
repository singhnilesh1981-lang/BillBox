export type UserRole = 'owner' | 'staff' | 'developer';

export type PaymentMode = 'Cash' | 'UPI' | 'Card' | 'Udhar';
export type InvoiceStatus = 'completed' | 'returned';

export interface AuthUser {
  username: string;
  role: UserRole;
  displayName: string;
  uid?: string;
  email?: string;
  isCloudAuth?: boolean;
}

export interface DeveloperControlPolicy {
  blockOwnerApp: boolean;
  blockStaffApp: boolean;
  blockReason: string;
  blockedOwnerTabs: NavigationTab[];
  blockedStaffTabs: NavigationTab[];
  blockedOwnerCategories: string[];
  blockedStaffCategories: string[];
  updatedAt: string;
  updatedBy?: string;
}

export interface StaffPermissions {
  canApplyDiscount: boolean;
  canViewSalesHistory: boolean;
  canProcessReturns: boolean;
  canManageUdhar: boolean;
}

export interface StaffAccount {
  id: string;
  username: string;
  pinCode: string;
  displayName: string;
  active: boolean;
  updatedAt: string;
}

export interface ShopBillProfile {
  id: string;
  ownerName: string;
  shopName: string;
  shopLogo: string;
  address: string;
  phone: string;
  gstin: string;
  upiId?: string;
}

export interface ShopSettings {
  shopName: string;
  ownerName: string;
  shopLogo: string;
  address: string;
  phone: string;
  gstin: string;
  upiId: string;
  currencySymbol: string;
  defaultGstRate: number;
  minStockThreshold: number;
  thresholdMode: 'global' | 'per-product';
  activeProfileId: string;
  shopProfiles: ShopBillProfile[];
  staffPermissions: StaffPermissions;
  invoiceTerms: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  sku: string;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export interface PurchaseRecord {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  supplier: string;
  date: string;
  note: string;
  createdAt: string;
}

export interface InvoiceItem {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  sellingPrice: number;
  purchasePrice: number;
  lineTotal: number;
}

export interface SaleInvoice {
  id: string;
  invoiceNumber: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  items: InvoiceItem[];
  subtotal: number;
  discountType: 'flat' | 'percent';
  discountValue: number;
  discountAmount: number;
  gstRate: number;
  gstAmount: number;
  grandTotal: number;
  netRevenue: number;
  totalCogs: number;
  profit: number;
  paymentMode: PaymentMode;
  amountPaid: number;
  balanceDue: number;
  status: InvoiceStatus;
  returnedAt?: string;
  returnReason?: string;
  createdByRole: 'owner' | 'staff';
  createdByName: string;
  billShopName?: string;
  billOwnerName?: string;
  billShopLogo?: string;
  billAddress?: string;
  billPhone?: string;
  billGstin?: string;
  billUpiId?: string;
}

export type ExpenseCategory =
  | 'Rent'
  | 'Electricity'
  | 'Tea & Snacks'
  | 'Salary'
  | 'Transport'
  | 'Maintenance'
  | 'Other';

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  description: string;
  amount: number;
  createdAt: string;
}

export interface CustomerPayment {
  id: string;
  date: string;
  amount: number;
  mode: 'Cash' | 'UPI' | 'Card';
  note: string;
  receivedBy: string;
  createdAt: string;
}

export interface CustomerAccount {
  id: string;
  name: string;
  phone: string;
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
  payments: CustomerPayment[];
  updatedAt: string;
}

export type NavigationTab =
  | 'dashboard'
  | 'billing'
  | 'inventory'
  | 'sales'
  | 'khata'
  | 'shift'
  | 'expenses'
  | 'reports'
  | 'settings';

export interface ShopDatabase {
  settings: ShopSettings;
  products: Product[];
  purchases: PurchaseRecord[];
  sales: SaleInvoice[];
  expenses: Expense[];
  customers: CustomerAccount[];
  staffAccounts: StaffAccount[];
}
