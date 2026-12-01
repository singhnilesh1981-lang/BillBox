import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User as FirebaseUser,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CustomerAccount,
  DeveloperControlPolicy,
  Expense,
  Product,
  PurchaseRecord,
  SaleInvoice,
  ShopDatabase,
  ShopSettings,
  StaffAccount,
} from '../types/shop';
import { hydrateDatabase } from './storage';
import { hydrateDeveloperPolicy } from './developerControl';

export const DEVELOPER_EMAIL = 'singhnilesh1981@gmail.com';

export function isDeveloperFirebaseUser(user: FirebaseUser | null): boolean {
  if (!user || !user.email) return false;
  return user.email.trim().toLowerCase() === DEVELOPER_EMAIL && user.emailVerified !== false;
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogleCloud(): Promise<FirebaseUser> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutCloud(): Promise<void> {
  await signOut(auth);
}

export function subscribeToCloudAuth(callback: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const copy = { ...obj };
  for (const key of Object.keys(copy)) {
    if (copy[key] === undefined) {
      delete copy[key];
    }
  }
  return copy;
}

function clampStr(val: string | undefined, max: number): string {
  return (val ?? '').slice(0, max);
}

function toSettingsPayload(uid: string, settings: ShopSettings) {
  return stripUndefined({
    ownerUid: uid,
    shopName: clampStr(settings.shopName || 'My Shop', 120),
    ownerName: clampStr(settings.ownerName, 100),
    shopLogo: clampStr(settings.shopLogo, 150000),
    address: clampStr(settings.address, 240),
    phone: clampStr(settings.phone, 30),
    gstin: clampStr(settings.gstin, 30),
    upiId: clampStr(settings.upiId, 100),
    currencySymbol: clampStr(settings.currencySymbol || '₹', 8),
    defaultGstRate: Math.min(100, Math.max(0, Number(settings.defaultGstRate) || 0)),
    minStockThreshold: Math.max(0, Number(settings.minStockThreshold) || 0),
    thresholdMode: settings.thresholdMode,
    activeProfileId: clampStr(settings.activeProfileId || 'profile-1', 80),
    shopProfiles: (settings.shopProfiles ?? []).slice(0, 20),
    staffPermissions: settings.staffPermissions,
    invoiceTerms: clampStr(settings.invoiceTerms, 1000),
    updatedAt: serverTimestamp(),
  });
}

function toProductPayload(uid: string, p: Product) {
  return {
    ownerUid: uid,
    id: clampStr(p.id, 80),
    name: clampStr(p.name, 140),
    category: clampStr(p.category, 80),
    sku: clampStr(p.sku, 60),
    purchasePrice: Math.max(0, Number(p.purchasePrice) || 0),
    sellingPrice: Math.max(0, Number(p.sellingPrice) || 0),
    stock: Math.max(0, Number(p.stock) || 0),
    lowStockThreshold: Math.max(0, Number(p.lowStockThreshold) || 0),
    updatedAt: serverTimestamp(),
  };
}

function toPurchasePayload(uid: string, pur: PurchaseRecord) {
  return {
    ownerUid: uid,
    id: clampStr(pur.id, 80),
    productId: clampStr(pur.productId, 80),
    productName: clampStr(pur.productName, 140),
    sku: clampStr(pur.sku, 60),
    quantity: Math.max(1, Number(pur.quantity) || 1),
    unitCost: Math.max(0, Number(pur.unitCost) || 0),
    totalCost: Math.max(0, Number(pur.totalCost) || 0),
    supplier: clampStr(pur.supplier, 120),
    date: pur.date,
    note: clampStr(pur.note, 240),
    createdAt: serverTimestamp(),
  };
}

function toSalePayload(uid: string, s: SaleInvoice) {
  return stripUndefined({
    ownerUid: uid,
    id: clampStr(s.id, 80),
    invoiceNumber: clampStr(s.invoiceNumber, 60),
    date: s.date,
    customerId: s.customerId ? clampStr(s.customerId, 80) : undefined,
    customerName: clampStr(s.customerName, 120),
    customerPhone: clampStr(s.customerPhone, 30),
    items: s.items.slice(0, 100),
    subtotal: Math.max(0, Number(s.subtotal) || 0),
    discountType: s.discountType,
    discountValue: Math.max(0, Number(s.discountValue) || 0),
    discountAmount: Math.max(0, Number(s.discountAmount) || 0),
    gstRate: Math.min(100, Math.max(0, Number(s.gstRate) || 0)),
    gstAmount: Math.max(0, Number(s.gstAmount) || 0),
    grandTotal: Math.max(0, Number(s.grandTotal) || 0),
    netRevenue: Math.max(0, Number(s.netRevenue) || 0),
    totalCogs: Math.max(0, Number(s.totalCogs) || 0),
    profit: Number(s.profit) || 0,
    paymentMode: s.paymentMode,
    amountPaid: Math.max(0, Number(s.amountPaid) || 0),
    balanceDue: Math.max(0, Number(s.balanceDue) || 0),
    status: s.status,
    returnedAt: s.returnedAt ? clampStr(s.returnedAt, 60) : undefined,
    returnReason: s.returnReason ? clampStr(s.returnReason, 240) : undefined,
    createdByRole: s.createdByRole,
    createdByName: clampStr(s.createdByName || 'Owner', 80),
    billShopName: s.billShopName ? clampStr(s.billShopName, 120) : undefined,
    billOwnerName: s.billOwnerName ? clampStr(s.billOwnerName, 100) : undefined,
    billShopLogo: s.billShopLogo ? clampStr(s.billShopLogo, 150000) : undefined,
    billAddress: s.billAddress ? clampStr(s.billAddress, 240) : undefined,
    billPhone: s.billPhone ? clampStr(s.billPhone, 30) : undefined,
    billGstin: s.billGstin ? clampStr(s.billGstin, 30) : undefined,
    billUpiId: s.billUpiId ? clampStr(s.billUpiId, 100) : undefined,
    createdAt: serverTimestamp(),
  });
}

function toExpensePayload(uid: string, e: Expense) {
  return {
    ownerUid: uid,
    id: clampStr(e.id, 80),
    date: e.date,
    category: clampStr(e.category, 50),
    description: clampStr(e.description, 240),
    amount: Math.max(0.01, Number(e.amount) || 0.01),
    createdAt: serverTimestamp(),
  };
}

function toCustomerPayload(uid: string, c: CustomerAccount) {
  return {
    ownerUid: uid,
    id: clampStr(c.id, 80),
    name: clampStr(c.name, 120),
    phone: clampStr(c.phone, 30),
    totalBilled: Math.max(0, Number(c.totalBilled) || 0),
    totalPaid: Math.max(0, Number(c.totalPaid) || 0),
    balanceDue: Math.max(0, Number(c.balanceDue) || 0),
    payments: (c.payments ?? []).slice(0, 200),
    updatedAt: serverTimestamp(),
  };
}

function toStaffPayload(uid: string, st: StaffAccount) {
  return {
    ownerUid: uid,
    id: clampStr(st.id, 80),
    username: clampStr(st.username, 40),
    pinCode: clampStr(st.pinCode, 40),
    displayName: clampStr(st.displayName, 80),
    active: Boolean(st.active),
    updatedAt: serverTimestamp(),
  };
}

export async function ensureWorkspaceAndSeedIfEmpty(
  uid: string,
  email: string,
  localFallbackDb: ShopDatabase
): Promise<void> {
  const wsPath = `workspaces/${uid}`;
  const wsRef = doc(db, 'workspaces', uid);

  try {
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      await setDoc(wsRef, {
        ownerUid: uid,
        ownerEmail: clampStr(email || 'owner@billbox.app', 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const settingsRef = doc(db, 'workspaces', uid, 'config', 'settings');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await pushEntireDatabaseToCloud(uid, localFallbackDb);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export async function pushEntireDatabaseToCloud(
  uid: string,
  database: ShopDatabase
): Promise<void> {
  const wsPath = `workspaces/${uid}`;
  try {
    const batch = writeBatch(db);
    const wsRef = doc(db, 'workspaces', uid);
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      batch.set(wsRef, {
        ownerUid: uid,
        ownerEmail: clampStr(auth.currentUser?.email || 'owner@billbox.app', 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'workspaces', uid, 'config', 'settings'), toSettingsPayload(uid, database.settings));

    for (const p of database.products) {
      batch.set(doc(db, 'workspaces', uid, 'products', p.id), toProductPayload(uid, p));
    }
    for (const pur of database.purchases) {
      batch.set(doc(db, 'workspaces', uid, 'purchases', pur.id), toPurchasePayload(uid, pur));
    }
    for (const s of database.sales) {
      batch.set(doc(db, 'workspaces', uid, 'sales', s.id), toSalePayload(uid, s));
    }
    for (const e of database.expenses) {
      batch.set(doc(db, 'workspaces', uid, 'expenses', e.id), toExpensePayload(uid, e));
    }
    for (const c of database.customers) {
      batch.set(doc(db, 'workspaces', uid, 'customers', c.id), toCustomerPayload(uid, c));
    }
    for (const st of database.staffAccounts) {
      batch.set(doc(db, 'workspaces', uid, 'staffAccounts', st.id), toStaffPayload(uid, st));
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export function subscribeWorkspaceDatabase(
  uid: string,
  initialDb: ShopDatabase,
  onSync: (db: ShopDatabase) => void,
  onError: (err: Error) => void
): () => void {
  let latest: ShopDatabase = hydrateDatabase(initialDb);

  const emit = () => {
    onSync({ ...latest });
  };

  const unsubSettings = onSnapshot(
    doc(db, 'workspaces', uid, 'config', 'settings'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        latest = hydrateDatabase({
          ...latest,
          settings: data as unknown as ShopSettings,
        });
        emit();
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `workspaces/${uid}/config/settings`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubProducts = onSnapshot(
    collection(db, 'workspaces', uid, 'products'),
    (snap) => {
      const products: Product[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as unknown as Product),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      latest = { ...latest, products };
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `workspaces/${uid}/products`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubPurchases = onSnapshot(
    collection(db, 'workspaces', uid, 'purchases'),
    (snap) => {
      const purchases: PurchaseRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as unknown as PurchaseRecord),
          createdAt: toIsoString(data.createdAt),
        };
      });
      latest = { ...latest, purchases };
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `workspaces/${uid}/purchases`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubSales = onSnapshot(
    collection(db, 'workspaces', uid, 'sales'),
    (snap) => {
      const sales: SaleInvoice[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as unknown as SaleInvoice),
          createdAt: toIsoString(data.createdAt),
        };
      });
      latest = { ...latest, sales };
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `workspaces/${uid}/sales`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubExpenses = onSnapshot(
    collection(db, 'workspaces', uid, 'expenses'),
    (snap) => {
      const expenses: Expense[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as unknown as Expense),
          createdAt: toIsoString(data.createdAt),
        };
      });
      latest = { ...latest, expenses };
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `workspaces/${uid}/expenses`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubCustomers = onSnapshot(
    collection(db, 'workspaces', uid, 'customers'),
    (snap) => {
      const customers: CustomerAccount[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as unknown as CustomerAccount),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      latest = { ...latest, customers };
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `workspaces/${uid}/customers`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubStaff = onSnapshot(
    collection(db, 'workspaces', uid, 'staffAccounts'),
    (snap) => {
      const staffAccounts: StaffAccount[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as unknown as StaffAccount),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      latest = { ...latest, staffAccounts };
      emit();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `workspaces/${uid}/staffAccounts`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  return () => {
    unsubSettings();
    unsubProducts();
    unsubPurchases();
    unsubSales();
    unsubExpenses();
    unsubCustomers();
    unsubStaff();
  };
}

export async function syncSettingsToCloud(uid: string, settings: ShopSettings): Promise<void> {
  const path = `workspaces/${uid}/config/settings`;
  try {
    await setDoc(doc(db, 'workspaces', uid, 'config', 'settings'), toSettingsPayload(uid, settings));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncProductToCloud(uid: string, product: Product): Promise<void> {
  const path = `workspaces/${uid}/products/${product.id}`;
  try {
    await setDoc(doc(db, 'workspaces', uid, 'products', product.id), toProductPayload(uid, product));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProductFromCloud(uid: string, productId: string): Promise<void> {
  const path = `workspaces/${uid}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', uid, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncProductsBatchToCloud(uid: string, products: Product[]): Promise<void> {
  if (products.length === 0) return;
  const path = `workspaces/${uid}/products`;
  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < products.length; i += CHUNK_SIZE) {
      const chunk = products.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const p of chunk) {
        batch.set(doc(db, 'workspaces', uid, 'products', p.id), toProductPayload(uid, p));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncPurchaseToCloud(uid: string, purchase: PurchaseRecord): Promise<void> {
  const path = `workspaces/${uid}/purchases/${purchase.id}`;
  try {
    await setDoc(
      doc(db, 'workspaces', uid, 'purchases', purchase.id),
      toPurchasePayload(uid, purchase)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncSaleToCloud(uid: string, sale: SaleInvoice): Promise<void> {
  const path = `workspaces/${uid}/sales/${sale.id}`;
  try {
    await setDoc(doc(db, 'workspaces', uid, 'sales', sale.id), toSalePayload(uid, sale));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function markSaleReturnedInCloud(
  uid: string,
  saleId: string,
  returnedAt: string,
  returnReason: string
): Promise<void> {
  const path = `workspaces/${uid}/sales/${saleId}`;
  try {
    await setDoc(
      doc(db, 'workspaces', uid, 'sales', saleId),
      {
        status: 'returned',
        returnedAt,
        returnReason: clampStr(returnReason, 240),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncExpenseToCloud(uid: string, expense: Expense): Promise<void> {
  const path = `workspaces/${uid}/expenses/${expense.id}`;
  try {
    await setDoc(doc(db, 'workspaces', uid, 'expenses', expense.id), toExpensePayload(uid, expense));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteExpenseFromCloud(uid: string, expenseId: string): Promise<void> {
  const path = `workspaces/${uid}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', uid, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCustomerToCloud(uid: string, customer: CustomerAccount): Promise<void> {
  const path = `workspaces/${uid}/customers/${customer.id}`;
  try {
    await setDoc(
      doc(db, 'workspaces', uid, 'customers', customer.id),
      toCustomerPayload(uid, customer)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncStaffAccountToCloud(uid: string, staff: StaffAccount): Promise<void> {
  const path = `workspaces/${uid}/staffAccounts/${staff.id}`;
  try {
    await setDoc(
      doc(db, 'workspaces', uid, 'staffAccounts', staff.id),
      toStaffPayload(uid, staff)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStaffAccountFromCloud(uid: string, staffId: string): Promise<void> {
  const path = `workspaces/${uid}/staffAccounts/${staffId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', uid, 'staffAccounts', staffId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeDeveloperPolicy(
  onSync: (policy: DeveloperControlPolicy) => void,
  onError?: (err: Error) => void
): () => void {
  const ref = doc(db, 'developerControls', 'global');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        const hydrated = hydrateDeveloperPolicy({
          ...(data as Partial<DeveloperControlPolicy>),
          updatedAt: toIsoString(data.updatedAt),
        });
        onSync(hydrated);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, 'developerControls/global');
      } catch (wrapped) {
        onError?.(wrapped as Error);
      }
    }
  );
}

export async function saveDeveloperPolicyToCloud(
  policy: DeveloperControlPolicy
): Promise<void> {
  const path = 'developerControls/global';
  try {
    await setDoc(doc(db, 'developerControls', 'global'), {
      blockOwnerApp: Boolean(policy.blockOwnerApp),
      blockStaffApp: Boolean(policy.blockStaffApp),
      blockReason: clampStr(policy.blockReason, 500),
      blockedOwnerTabs: (policy.blockedOwnerTabs ?? []).slice(0, 20),
      blockedStaffTabs: (policy.blockedStaffTabs ?? []).slice(0, 20),
      blockedOwnerCategories: (policy.blockedOwnerCategories ?? [])
        .map((c) => clampStr(c, 80))
        .filter(Boolean)
        .slice(0, 100),
      blockedStaffCategories: (policy.blockedStaffCategories ?? [])
        .map((c) => clampStr(c, 80))
        .filter(Boolean)
        .slice(0, 100),
      updatedBy: clampStr(auth.currentUser?.email || DEVELOPER_EMAIL, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
