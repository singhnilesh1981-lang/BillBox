import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  Cloud,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  AuthUser,
  CustomerAccount,
  CustomerPayment,
  DeveloperControlPolicy,
  Expense,
  InvoiceItem,
  NavigationTab,
  PaymentMode,
  Product,
  PurchaseRecord,
  SaleInvoice,
  ShopDatabase,
  ShopSettings,
  StaffAccount,
} from './types/shop';
import { APP_BRAND } from './constants/branding';
import {
  generateId,
  generateNextInvoiceNumber,
  getLowStockProducts,
  getTodayISO,
  hydrateDatabase,
  isOwnerOnlyTab,
  localStorageRepository,
  sanitizeProductForStaff,
} from './services/storage';
import {
  DEV_POLICY_STORAGE_KEY,
  getBlockedCategoriesForRole,
  hydrateDeveloperPolicy,
  isAppBlockedForRole,
  isCategoryBlockedByDeveloper,
  isTabBlockedByDeveloper,
  loadDeveloperPolicy,
  saveDeveloperPolicyLocal,
} from './services/developerControl';
import {
  DEVELOPER_EMAIL,
  deleteExpenseFromCloud,
  deleteProductFromCloud,
  deleteStaffAccountFromCloud,
  ensureWorkspaceAndSeedIfEmpty,
  isDeveloperFirebaseUser,
  markSaleReturnedInCloud,
  pushEntireDatabaseToCloud,
  saveDeveloperPolicyToCloud,
  signInWithGoogleCloud,
  signOutCloud,
  subscribeDeveloperPolicy,
  subscribeToCloudAuth,
  subscribeWorkspaceDatabase,
  syncCustomerToCloud,
  syncExpenseToCloud,
  syncProductToCloud,
  syncProductsBatchToCloud,
  syncPurchaseToCloud,
  syncSaleToCloud,
  syncSettingsToCloud,
  syncStaffAccountToCloud,
} from './services/firebase';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { BillingView } from './components/BillingView';
import { SalesHistoryView } from './components/SalesHistoryView';
import { KhataView } from './components/KhataView';
import { ShiftSummaryView } from './components/ShiftSummaryView';
import { ExpensesView } from './components/ExpensesView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { DeveloperConsoleView } from './components/DeveloperConsoleView';
import { DeveloperPortalModal } from './components/DeveloperPortalModal';
import { InvoiceModal } from './components/InvoiceModal';
import { TermsConditionsModal } from './components/TermsConditionsModal';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { useLanguage } from './i18n/LanguageContext';
import { TranslationKey } from './i18n/translations';

interface NavItem {
  id: NavigationTab;
  labelKey: TranslationKey;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav_dashboard', icon: LayoutDashboard },
  { id: 'billing', labelKey: 'nav_billing', icon: Receipt },
  { id: 'inventory', labelKey: 'nav_inventory', icon: Package },
  { id: 'sales', labelKey: 'nav_sales', icon: History },
  { id: 'khata', labelKey: 'nav_khata', icon: BookOpen },
  { id: 'shift', labelKey: 'nav_shift', icon: Calculator },
  { id: 'expenses', labelKey: 'nav_expenses', icon: Wallet },
  { id: 'reports', labelKey: 'nav_reports', icon: BarChart3 },
  { id: 'settings', labelKey: 'nav_settings', icon: Settings },
];

export default function App() {
  const { t } = useLanguage();
  const [db, setDb] = useState<ShopDatabase>(() => localStorageRepository.loadDatabase());
  const [user, setUser] = useState<AuthUser | null>(() => localStorageRepository.loadSession());
  const [activeTab, setActiveTab] = useState<NavigationTab>(() => {
    const savedUser = localStorageRepository.loadSession();
    return savedUser?.role === 'owner' ? 'dashboard' : 'billing';
  });

  const [cloudUser, setCloudUser] = useState<{
    uid: string;
    email: string;
    isDeveloperCloud: boolean;
  } | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudError, setCloudError] = useState('');

  const [developerPolicy, setDeveloperPolicy] = useState<DeveloperControlPolicy>(() =>
    loadDeveloperPolicy()
  );
  const [devPortalOpen, setDevPortalOpen] = useState(false);
  const [devCloudSaving, setDevCloudSaving] = useState(false);
  const [devCloudError, setDevCloudError] = useState('');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<SaleInvoice | null>(null);
  const [autoPrintInvoice, setAutoPrintInvoice] = useState(false);
  const [preselectedPurchaseProductId, setPreselectedPurchaseProductId] = useState<string | null>(
    null
  );
  const notifRef = useRef<HTMLDivElement | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;
  const userRef = useRef(user);
  userRef.current = user;
  const devCloudSignInIntentRef = useRef(false);

  // Persist local mirror whenever db changes
  useEffect(() => {
    localStorageRepository.saveDatabase(db);
  }, [db]);

  // Persist and sync Developer Control Policy across tabs + Firestore global policy
  useEffect(() => {
    const unsubDevPolicy = subscribeDeveloperPolicy(
      (cloudPolicy) => {
        setDeveloperPolicy(cloudPolicy);
        saveDeveloperPolicyLocal(cloudPolicy);
      },
      () => {
        // Fallback to local policy if cloud policy doc is inaccessible/offline
      }
    );

    const handleStorage = (e: StorageEvent) => {
      if (e.key === DEV_POLICY_STORAGE_KEY && e.newValue) {
        try {
          setDeveloperPolicy(
            hydrateDeveloperPolicy(JSON.parse(e.newValue) as Partial<DeveloperControlPolicy>)
          );
        } catch {
          // ignore invalid JSON
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      unsubDevPolicy();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Enforce RBAC + Developer Module Locks if activeTab becomes restricted
  useEffect(() => {
    if (!user || user.role === 'developer') return;
    const staffRestricted =
      user.role === 'staff' && isOwnerOnlyTab(activeTab, db.settings.staffPermissions);
    const devBlocked = isTabBlockedByDeveloper(activeTab, user.role, developerPolicy);
    if (staffRestricted || devBlocked) {
      const firstAllowed = NAV_ITEMS.find(
        (item) =>
          (user.role === 'owner' || !isOwnerOnlyTab(item.id, db.settings.staffPermissions)) &&
          !isTabBlockedByDeveloper(item.id, user.role, developerPolicy)
      );
      if (firstAllowed && firstAllowed.id !== activeTab) {
        setActiveTab(firstAllowed.id);
      }
    }
  }, [user, activeTab, db.settings.staffPermissions, developerPolicy]);

  // Outside click closes notification center
  useEffect(() => {
    if (!notifOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [notifOpen]);

  // Subscribe to Firebase Auth & real-time Firestore workspace
  useEffect(() => {
    let unsubDb: (() => void) | null = null;

    const unsubAuth = subscribeToCloudAuth(async (fbUser) => {
      if (unsubDb) {
        unsubDb();
        unsubDb = null;
      }

      if (!fbUser) {
        setCloudUser(null);
        return;
      }

      const isDevAccount = isDeveloperFirebaseUser(fbUser);
      const info = {
        uid: fbUser.uid,
        email: fbUser.email ?? '',
        isDeveloperCloud: isDevAccount,
      };
      setCloudUser(info);
      setCloudSyncing(true);
      setCloudError('');

      const wantDevRole =
        devCloudSignInIntentRef.current ||
        (userRef.current?.role === 'developer' && userRef.current?.isCloudAuth);
      devCloudSignInIntentRef.current = false;

      if (wantDevRole && isDevAccount) {
        const devUser: AuthUser = {
          username: fbUser.email || DEVELOPER_EMAIL,
          role: 'developer',
          displayName: fbUser.displayName || 'Web App Developer',
          uid: fbUser.uid,
          email: fbUser.email ?? '',
          isCloudAuth: true,
        };
        localStorageRepository.saveSession(devUser);
        setUser(devUser);
      } else {
        // If no user session or previous cloud session (non-developer), sign in as Cloud Owner
        setUser((prevUser) => {
          if (prevUser?.role === 'developer' && !prevUser.isCloudAuth) {
            return prevUser;
          }
          if (!prevUser || prevUser.isCloudAuth) {
            const nextOwner: AuthUser = {
              username: fbUser.email || 'owner',
              role: 'owner',
              displayName: fbUser.displayName || fbUser.email || 'Shop Owner',
              uid: fbUser.uid,
              email: fbUser.email ?? '',
              isCloudAuth: true,
            };
            localStorageRepository.saveSession(nextOwner);
            setActiveTab((prevTab) => (prevUser ? prevTab : 'dashboard'));
            return nextOwner;
          }
          return prevUser;
        });
      }

      try {
        await ensureWorkspaceAndSeedIfEmpty(fbUser.uid, fbUser.email ?? '', dbRef.current);
        unsubDb = subscribeWorkspaceDatabase(
          fbUser.uid,
          dbRef.current,
          (syncedDb) => {
            setDb(syncedDb);
            setCloudSyncing(false);
          },
          (err) => {
            setCloudError(err.message);
            setCloudSyncing(false);
          }
        );
      } catch (err) {
        setCloudError(err instanceof Error ? err.message : 'Cloud sync setup failed.');
        setCloudSyncing(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubDb) unsubDb();
    };
  }, []);

  const runCloudTask = useCallback(
    (task: (uid: string) => Promise<void>) => {
      if (!cloudUser) return;
      void task(cloudUser.uid).catch((err) => {
        setCloudError(err instanceof Error ? err.message : 'Cloud sync error.');
      });
    },
    [cloudUser]
  );

  const handleLogin = (loggedInUser: AuthUser) => {
    localStorageRepository.saveSession(loggedInUser);
    setUser(loggedInUser);
    setActiveTab(loggedInUser.role === 'owner' ? 'dashboard' : 'billing');
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  const handleGoogleCloudLogin = useCallback(async () => {
    devCloudSignInIntentRef.current = false;
    const fbUser = await signInWithGoogleCloud();
    const ownerUser: AuthUser = {
      username: fbUser.email || 'owner',
      role: 'owner',
      displayName: fbUser.displayName || fbUser.email || 'Shop Owner',
      uid: fbUser.uid,
      email: fbUser.email ?? '',
      isCloudAuth: true,
    };
    localStorageRepository.saveSession(ownerUser);
    setUser(ownerUser);
    setActiveTab('dashboard');
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }, []);

  const handleGoogleDeveloperLogin = useCallback(async () => {
    devCloudSignInIntentRef.current = true;
    const fbUser = await signInWithGoogleCloud();
    if (!isDeveloperFirebaseUser(fbUser)) {
      devCloudSignInIntentRef.current = false;
      throw new Error(
        `Access denied: Signed in as ${fbUser.email || 'unknown account'}. Only the authorized developer (${DEVELOPER_EMAIL}) can unlock global cloud controls.`
      );
    }
    const devUser: AuthUser = {
      username: fbUser.email || DEVELOPER_EMAIL,
      role: 'developer',
      displayName: fbUser.displayName || 'Web App Developer',
      uid: fbUser.uid,
      email: fbUser.email ?? '',
      isCloudAuth: true,
    };
    localStorageRepository.saveSession(devUser);
    setUser(devUser);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }, []);

  const handleLocalDeveloperLogin = useCallback(() => {
    const devUser: AuthUser = {
      username: 'developer',
      role: 'developer',
      displayName: 'Web App Developer (Local)',
      isCloudAuth: false,
    };
    localStorageRepository.saveSession(devUser);
    setUser(devUser);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }, []);

  const handleUpdateDeveloperPolicy = useCallback(
    async (nextPolicy: DeveloperControlPolicy) => {
      const hydrated = hydrateDeveloperPolicy(nextPolicy);
      setDeveloperPolicy(hydrated);
      saveDeveloperPolicyLocal(hydrated);
      setDevCloudError('');

      if (cloudUser?.isDeveloperCloud) {
        setDevCloudSaving(true);
        try {
          await saveDeveloperPolicyToCloud(hydrated);
        } catch (err) {
          setDevCloudError(
            err instanceof Error ? err.message : 'Failed to sync developer policy to cloud.'
          );
        } finally {
          setDevCloudSaving(false);
        }
      }
    },
    [cloudUser]
  );

  const handleConnectCloud = useCallback(async () => {
    setCloudError('');
    await signInWithGoogleCloud();
  }, []);

  const handleDisconnectCloud = useCallback(async () => {
    await signOutCloud();
    setCloudUser(null);
    if (user?.isCloudAuth) {
      localStorageRepository.saveSession(null);
      setUser(null);
    }
  }, [user]);

  const handlePushLocalToCloud = useCallback(async () => {
    if (!cloudUser) return;
    setCloudSyncing(true);
    try {
      await pushEntireDatabaseToCloud(cloudUser.uid, dbRef.current);
    } finally {
      setCloudSyncing(false);
    }
  }, [cloudUser]);

  const handleLogout = () => {
    if (user?.isCloudAuth) {
      void signOutCloud();
    }
    localStorageRepository.saveSession(null);
    setUser(null);
    setActiveInvoice(null);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  const handleNavigate = (tab: NavigationTab) => {
    if (!user || user.role === 'developer') return;
    if (
      (user.role === 'staff' && isOwnerOnlyTab(tab, db.settings.staffPermissions)) ||
      isTabBlockedByDeveloper(tab, user.role, developerPolicy)
    ) {
      return;
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  };

  const handleUpdateSettings = useCallback(
    (next: ShopSettings) => {
      setDb((prev) => ({ ...prev, settings: next }));
      runCloudTask((uid) => syncSettingsToCloud(uid, next));
    },
    [runCloudTask]
  );

  // Switch active owner shop profile for customer bills
  const handleSwitchProfile = useCallback(
    (profileId: string) => {
      const found = dbRef.current.settings.shopProfiles.find((p) => p.id === profileId);
      if (!found) return;
      const nextSettings: ShopSettings = {
        ...dbRef.current.settings,
        activeProfileId: found.id,
        ownerName: found.ownerName,
        shopName: found.shopName,
        shopLogo: found.shopLogo,
        address: found.address,
        phone: found.phone,
        gstin: found.gstin,
        upiId: found.upiId ?? dbRef.current.settings.upiId,
      };
      setDb((prev) => ({ ...prev, settings: nextSettings }));
      runCloudTask((uid) => syncSettingsToCloud(uid, nextSettings));
    },
    [runCloudTask]
  );

  // Inventory CRUD (Owner Only)
  const handleAddProduct = useCallback(
    (data: Omit<Product, 'id' | 'updatedAt'>) => {
      if (
        userRef.current &&
        isCategoryBlockedByDeveloper(data.category, userRef.current.role, developerPolicy)
      ) {
        return;
      }
      const newProduct: Product = {
        ...data,
        id: generateId('prod'),
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        products: [newProduct, ...prev.products],
      }));
      runCloudTask((uid) => syncProductToCloud(uid, newProduct));
    },
    [developerPolicy, runCloudTask]
  );

  const handleUpdateProduct = useCallback(
    (id: string, data: Omit<Product, 'id' | 'updatedAt'>) => {
      const prevProd = dbRef.current.products.find((p) => p.id === id);
      if (
        userRef.current &&
        (isCategoryBlockedByDeveloper(data.category, userRef.current.role, developerPolicy) ||
          (prevProd &&
            isCategoryBlockedByDeveloper(prevProd.category, userRef.current.role, developerPolicy)))
      ) {
        return;
      }
      const updatedProduct: Product = {
        ...data,
        id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === id ? updatedProduct : p)),
      }));
      runCloudTask((uid) => syncProductToCloud(uid, updatedProduct));
    },
    [developerPolicy, runCloudTask]
  );

  const handleBulkUpdateProducts = useCallback(
    (updatedItems: Product[]) => {
      if (updatedItems.length === 0) return;
      const nowIso = new Date().toISOString();
      const normalized = updatedItems
        .filter(
          (p) =>
            !userRef.current ||
            !isCategoryBlockedByDeveloper(p.category, userRef.current.role, developerPolicy)
        )
        .map((p) => ({ ...p, updatedAt: nowIso }));
      if (normalized.length === 0) return;
      const byId = new Map(normalized.map((p) => [p.id, p]));
      setDb((prev) => ({
        ...prev,
        products: prev.products.map((p) => byId.get(p.id) ?? p),
      }));
      runCloudTask((uid) => syncProductsBatchToCloud(uid, normalized));
    },
    [developerPolicy, runCloudTask]
  );

  const handleDeleteProduct = useCallback(
    (id: string) => {
      const target = dbRef.current.products.find((p) => p.id === id);
      if (
        target &&
        userRef.current &&
        isCategoryBlockedByDeveloper(target.category, userRef.current.role, developerPolicy)
      ) {
        return;
      }
      setDb((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== id),
      }));
      runCloudTask((uid) => deleteProductFromCloud(uid, id));
    },
    [developerPolicy, runCloudTask]
  );

  const handleBulkImportProducts = useCallback(
    (
      items: Omit<Product, 'id' | 'updatedAt'>[],
      stockMode: 'replace' | 'add'
    ): { created: number; updated: number } => {
      const nowIso = new Date().toISOString();
      const existingBySku = new Map<string, Product>();
      for (const p of dbRef.current.products) {
        existingBySku.set(p.sku.trim().toUpperCase(), p);
      }

      const updatedById = new Map<string, Product>();
      const createdList: Product[] = [];
      const changedList: Product[] = [];
      let created = 0;
      let updated = 0;

      for (const item of items) {
        if (
          userRef.current &&
          isCategoryBlockedByDeveloper(item.category, userRef.current.role, developerPolicy)
        ) {
          continue;
        }
        const normalizedSku = item.sku.trim().toUpperCase();
        const existing = existingBySku.get(normalizedSku);
        if (existing) {
          if (
            userRef.current &&
            isCategoryBlockedByDeveloper(existing.category, userRef.current.role, developerPolicy)
          ) {
            continue;
          }
          const nextProduct: Product = {
            ...existing,
            name: item.name,
            category: item.category,
            sku: normalizedSku,
            purchasePrice: item.purchasePrice,
            sellingPrice: item.sellingPrice,
            stock:
              stockMode === 'add'
                ? Math.max(0, existing.stock + item.stock)
                : Math.max(0, item.stock),
            lowStockThreshold: item.lowStockThreshold,
            updatedAt: nowIso,
          };
          updatedById.set(existing.id, nextProduct);
          existingBySku.set(normalizedSku, nextProduct);
          changedList.push(nextProduct);
          updated++;
        } else {
          const newProduct: Product = {
            ...item,
            sku: normalizedSku,
            stock: Math.max(0, item.stock),
            id: generateId('prod'),
            updatedAt: nowIso,
          };
          createdList.push(newProduct);
          existingBySku.set(normalizedSku, newProduct);
          changedList.push(newProduct);
          created++;
        }
      }

      setDb((prev) => ({
        ...prev,
        products: [
          ...createdList,
          ...prev.products.map((p) => updatedById.get(p.id) ?? p),
        ],
      }));

      runCloudTask((uid) => syncProductsBatchToCloud(uid, changedList));
      return { created, updated };
    },
    [developerPolicy, runCloudTask]
  );

  const handleAddPurchase = useCallback(
    (input: {
      productId: string;
      quantity: number;
      unitCost: number;
      supplier: string;
      date: string;
      note: string;
    }) => {
      const target = dbRef.current.products.find((p) => p.id === input.productId);
      if (!target) return;
      if (
        userRef.current &&
        isCategoryBlockedByDeveloper(target.category, userRef.current.role, developerPolicy)
      ) {
        return;
      }

      const nowIso = new Date().toISOString();
      const totalCost = Math.round(input.quantity * input.unitCost * 100) / 100;

      const purchaseRecord: PurchaseRecord = {
        id: generateId('pur'),
        productId: target.id,
        productName: target.name,
        sku: target.sku,
        quantity: input.quantity,
        unitCost: input.unitCost,
        totalCost,
        supplier: input.supplier,
        date: input.date,
        note: input.note,
        createdAt: nowIso,
      };

      const updatedProduct: Product = {
        ...target,
        stock: target.stock + input.quantity,
        purchasePrice: input.unitCost,
        updatedAt: nowIso,
      };

      setDb((prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === target.id ? updatedProduct : p)),
        purchases: [purchaseRecord, ...prev.purchases],
      }));

      runCloudTask(async (uid) => {
        await Promise.all([
          syncProductToCloud(uid, updatedProduct),
          syncPurchaseToCloud(uid, purchaseRecord),
        ]);
      });
    },
    [developerPolicy, runCloudTask]
  );

  const handleQuickRestock = useCallback((productId: string) => {
    setPreselectedPurchaseProductId(productId);
    setActiveTab('inventory');
    setNotifOpen(false);
  }, []);

  // Billing & Invoice Generation (Owner & Staff)
  const handleGenerateInvoice = useCallback(
    (payload: {
      customerName: string;
      customerPhone: string;
      items: { productId: string; quantity: number }[];
      discountType: 'flat' | 'percent';
      discountValue: number;
      gstRate: number;
      paymentMode: PaymentMode;
      amountPaidNow: number;
    }): { ok: boolean; error?: string; invoice?: SaleInvoice } => {
      if (!user || user.role === 'developer') {
        return { ok: false, error: 'Not authenticated as Owner or Staff.' };
      }

      if (isAppBlockedForRole(user.role, developerPolicy)) {
        return { ok: false, error: developerPolicy.blockReason };
      }

      if (
        user.role === 'staff' &&
        payload.discountValue > 0 &&
        !db.settings.staffPermissions.canApplyDiscount
      ) {
        return { ok: false, error: 'Staff discount permission is disabled by the Owner.' };
      }

      if (
        user.role === 'staff' &&
        payload.paymentMode === 'Udhar' &&
        !db.settings.staffPermissions.canManageUdhar
      ) {
        return { ok: false, error: 'Staff Udhar credit billing is disabled by the Owner.' };
      }

      const resolvedItems: InvoiceItem[] = [];
      for (const reqItem of payload.items) {
        const product = db.products.find((p) => p.id === reqItem.productId);
        if (!product) {
          return { ok: false, error: 'One of the selected products is no longer available.' };
        }
        if (isCategoryBlockedByDeveloper(product.category, user.role, developerPolicy)) {
          return {
            ok: false,
            error: `Category "${product.category}" is blocked by the Web App Developer.`,
          };
        }
        if (reqItem.quantity <= 0 || !Number.isInteger(reqItem.quantity)) {
          return { ok: false, error: `Invalid quantity for "${product.name}".` };
        }
        if (reqItem.quantity > product.stock) {
          return {
            ok: false,
            error: `Insufficient stock for "${product.name}". Available: ${product.stock}.`,
          };
        }

        const lineTotal = Math.round(product.sellingPrice * reqItem.quantity * 100) / 100;
        resolvedItems.push({
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          quantity: reqItem.quantity,
          sellingPrice: product.sellingPrice,
          purchasePrice: product.purchasePrice,
          lineTotal,
        });
      }

      const subtotal =
        Math.round(resolvedItems.reduce((acc, i) => acc + i.lineTotal, 0) * 100) / 100;
      const rawDiscount =
        payload.discountType === 'percent'
          ? (subtotal * Math.min(100, Math.max(0, payload.discountValue))) / 100
          : Math.max(0, payload.discountValue);
      const discountAmount = Math.min(subtotal, Math.round(rawDiscount * 100) / 100);
      const netRevenue = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
      const gstAmount = Math.round(((netRevenue * payload.gstRate) / 100) * 100) / 100;
      const grandTotal = Math.round((netRevenue + gstAmount) * 100) / 100;
      const totalCogs =
        Math.round(
          resolvedItems.reduce((acc, i) => acc + i.purchasePrice * i.quantity, 0) * 100
        ) / 100;
      const profit = Math.round((netRevenue - totalCogs) * 100) / 100;

      const amountPaid =
        payload.paymentMode === 'Udhar'
          ? Math.min(grandTotal, Math.max(0, Math.round(payload.amountPaidNow * 100) / 100))
          : grandTotal;
      const balanceDue = Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100);

      const cleanName = payload.customerName.trim() || 'Walk-in Customer';
      const cleanPhone = payload.customerPhone.trim();
      const today = getTodayISO();
      const nowIso = new Date().toISOString();

      // Match or create CustomerAccount when billing on Udhar or with balanceDue > 0
      let linkedCustomer: CustomerAccount | null = null;
      if (payload.paymentMode === 'Udhar' || balanceDue > 0) {
        const existingCustomer = db.customers.find((c) => {
          const phoneMatch =
            cleanPhone.length >= 6 &&
            c.phone.replace(/\D/g, '') === cleanPhone.replace(/\D/g, '');
          const nameMatch = c.name.trim().toLowerCase() === cleanName.toLowerCase();
          return phoneMatch || nameMatch;
        });

        if (existingCustomer) {
          linkedCustomer = {
            ...existingCustomer,
            phone: cleanPhone || existingCustomer.phone,
            totalBilled: Math.round((existingCustomer.totalBilled + grandTotal) * 100) / 100,
            totalPaid: Math.round((existingCustomer.totalPaid + amountPaid) * 100) / 100,
            balanceDue: Math.round((existingCustomer.balanceDue + balanceDue) * 100) / 100,
            updatedAt: nowIso,
          };
        } else {
          linkedCustomer = {
            id: generateId('cust'),
            name: cleanName,
            phone: cleanPhone,
            totalBilled: grandTotal,
            totalPaid: amountPaid,
            balanceDue,
            payments: [],
            updatedAt: nowIso,
          };
        }
      }

      const newInvoice: SaleInvoice = {
        id: generateId('inv'),
        invoiceNumber: generateNextInvoiceNumber(db.sales),
        date: today,
        createdAt: nowIso,
        customerId: linkedCustomer?.id,
        customerName: cleanName,
        customerPhone: cleanPhone,
        items: resolvedItems,
        subtotal,
        discountType: payload.discountType,
        discountValue: payload.discountValue,
        discountAmount,
        gstRate: payload.gstRate,
        gstAmount,
        grandTotal,
        netRevenue,
        totalCogs,
        profit,
        paymentMode: payload.paymentMode,
        amountPaid,
        balanceDue,
        status: 'completed',
        createdByRole: user.role === 'owner' ? 'owner' : 'staff',
        createdByName: user.displayName,
        // Snapshot the active owner's custom shop name, logo, and UPI ID onto this bill
        billShopName: db.settings.shopName,
        billOwnerName: db.settings.ownerName,
        billShopLogo: db.settings.shopLogo,
        billAddress: db.settings.address,
        billPhone: db.settings.phone,
        billGstin: db.settings.gstin,
        billUpiId: db.settings.upiId,
      };

      const qtyMap = new Map(resolvedItems.map((i) => [i.productId, i.quantity]));
      const updatedProducts: Product[] = [];
      const nextProducts = db.products.map((p) => {
        const soldQty = qtyMap.get(p.id);
        if (!soldQty) return p;
        const upd = {
          ...p,
          stock: Math.max(0, p.stock - soldQty),
          updatedAt: nowIso,
        };
        updatedProducts.push(upd);
        return upd;
      });

      const nextCustomers = linkedCustomer
        ? db.customers.some((c) => c.id === linkedCustomer!.id)
          ? db.customers.map((c) => (c.id === linkedCustomer!.id ? linkedCustomer! : c))
          : [linkedCustomer, ...db.customers]
        : db.customers;

      setDb((prev) => ({
        ...prev,
        products: nextProducts,
        sales: [newInvoice, ...prev.sales],
        customers: nextCustomers,
      }));

      runCloudTask(async (uid) => {
        await Promise.all([
          syncSaleToCloud(uid, newInvoice),
          ...updatedProducts.map((p) => syncProductToCloud(uid, p)),
          ...(linkedCustomer ? [syncCustomerToCloud(uid, linkedCustomer)] : []),
        ]);
      });

      setAutoPrintInvoice(true);
      setActiveInvoice(newInvoice);
      return { ok: true, invoice: newInvoice };
    },
    [db.products, db.sales, db.customers, db.settings, user, developerPolicy, runCloudTask]
  );

  // Sales Return / Bill Cancel (restores inventory stock and adjusts Udhar ledger)
  const handleReturnInvoice = useCallback(
    (invoiceId: string, reason: string) => {
      if (!user) return;
      if (user.role === 'staff' && !dbRef.current.settings.staffPermissions.canProcessReturns) {
        return;
      }

      const targetInv = dbRef.current.sales.find((s) => s.id === invoiceId);
      if (!targetInv || targetInv.status === 'returned') return;

      const nowIso = new Date().toISOString();
      const restoredQtyMap = new Map<string, number>();
      for (const item of targetInv.items) {
        restoredQtyMap.set(
          item.productId,
          (restoredQtyMap.get(item.productId) ?? 0) + item.quantity
        );
      }

      const updatedProducts: Product[] = [];
      const nextProducts = dbRef.current.products.map((p) => {
        const addQty = restoredQtyMap.get(p.id);
        if (!addQty) return p;
        const upd = { ...p, stock: p.stock + addQty, updatedAt: nowIso };
        updatedProducts.push(upd);
        return upd;
      });

      let updatedCustomer: CustomerAccount | null = null;
      const nextCustomers = dbRef.current.customers.map((c) => {
        const isMatch =
          (targetInv.customerId && c.id === targetInv.customerId) ||
          (targetInv.paymentMode === 'Udhar' &&
            c.name.trim().toLowerCase() === targetInv.customerName.trim().toLowerCase());
        if (!isMatch) return c;
        const upd: CustomerAccount = {
          ...c,
          totalBilled: Math.max(0, Math.round((c.totalBilled - targetInv.grandTotal) * 100) / 100),
          totalPaid: Math.max(0, Math.round((c.totalPaid - targetInv.amountPaid) * 100) / 100),
          balanceDue: Math.max(0, Math.round((c.balanceDue - targetInv.balanceDue) * 100) / 100),
          updatedAt: nowIso,
        };
        updatedCustomer = upd;
        return upd;
      });

      const returnedInv: SaleInvoice = {
        ...targetInv,
        status: 'returned',
        returnedAt: nowIso,
        returnReason: reason,
      };

      setDb((prev) => ({
        ...prev,
        products: nextProducts,
        customers: nextCustomers,
        sales: prev.sales.map((s) => (s.id === invoiceId ? returnedInv : s)),
      }));

      setActiveInvoice((prev) => (prev?.id === invoiceId ? returnedInv : prev));

      runCloudTask(async (uid) => {
        await Promise.all([
          markSaleReturnedInCloud(uid, invoiceId, nowIso, reason),
          ...updatedProducts.map((p) => syncProductToCloud(uid, p)),
          ...(updatedCustomer ? [syncCustomerToCloud(uid, updatedCustomer)] : []),
        ]);
      });
    },
    [user, runCloudTask]
  );

  // Udhar Khata payment collection
  const handleRecordCustomerPayment = useCallback(
    (
      customerId: string,
      payload: {
        amount: number;
        mode: 'Cash' | 'UPI' | 'Card';
        date: string;
        note: string;
      }
    ) => {
      if (!user) return;
      const target = dbRef.current.customers.find((c) => c.id === customerId);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const appliedAmount = Math.min(target.balanceDue, Math.max(0, payload.amount));
      if (appliedAmount <= 0) return;

      const newPayment: CustomerPayment = {
        id: generateId('pay'),
        date: payload.date,
        amount: Math.round(appliedAmount * 100) / 100,
        mode: payload.mode,
        note: payload.note,
        receivedBy: user.displayName,
        createdAt: nowIso,
      };

      const updatedCustomer: CustomerAccount = {
        ...target,
        totalPaid: Math.round((target.totalPaid + appliedAmount) * 100) / 100,
        balanceDue: Math.max(0, Math.round((target.balanceDue - appliedAmount) * 100) / 100),
        payments: [newPayment, ...target.payments],
        updatedAt: nowIso,
      };

      setDb((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === customerId ? updatedCustomer : c)),
      }));

      runCloudTask((uid) => syncCustomerToCloud(uid, updatedCustomer));
    },
    [user, runCloudTask]
  );

  // Expenses CRUD (Owner Only)
  const handleAddExpense = useCallback(
    (data: Omit<Expense, 'id' | 'createdAt'>) => {
      const newExpense: Expense = {
        ...data,
        id: generateId('exp'),
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        expenses: [newExpense, ...prev.expenses],
      }));
      runCloudTask((uid) => syncExpenseToCloud(uid, newExpense));
    },
    [runCloudTask]
  );

  const handleDeleteExpense = useCallback(
    (id: string) => {
      setDb((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      runCloudTask((uid) => deleteExpenseFromCloud(uid, id));
    },
    [runCloudTask]
  );

  // Staff Accounts CRUD (Owner Only)
  const handleSaveStaffAccount = useCallback(
    (staffInput: Omit<StaffAccount, 'id' | 'updatedAt'>, existingId?: string) => {
      const nowIso = new Date().toISOString();
      const record: StaffAccount = {
        ...staffInput,
        id: existingId ?? generateId('staff'),
        updatedAt: nowIso,
      };
      setDb((prev) => ({
        ...prev,
        staffAccounts: existingId
          ? prev.staffAccounts.map((s) => (s.id === existingId ? record : s))
          : [...prev.staffAccounts, record],
      }));
      runCloudTask((uid) => syncStaffAccountToCloud(uid, record));
    },
    [runCloudTask]
  );

  const handleToggleStaffActive = useCallback(
    (staffId: string) => {
      const target = dbRef.current.staffAccounts.find((s) => s.id === staffId);
      if (!target) return;
      const updated: StaffAccount = {
        ...target,
        active: !target.active,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        staffAccounts: prev.staffAccounts.map((s) => (s.id === staffId ? updated : s)),
      }));
      runCloudTask((uid) => syncStaffAccountToCloud(uid, updated));
    },
    [runCloudTask]
  );

  const handleDeleteStaffAccount = useCallback(
    (staffId: string) => {
      if (dbRef.current.staffAccounts.length <= 1) return;
      setDb((prev) => ({
        ...prev,
        staffAccounts: prev.staffAccounts.filter((s) => s.id !== staffId),
      }));
      runCloudTask((uid) => deleteStaffAccountFromCloud(uid, staffId));
    },
    [runCloudTask]
  );

  const handleImportDatabase = useCallback(
    (importedDb: ShopDatabase) => {
      const hydrated = hydrateDatabase(importedDb);
      setDb(hydrated);
      if (cloudUser) {
        setCloudSyncing(true);
        void pushEntireDatabaseToCloud(cloudUser.uid, hydrated)
          .catch((err) => {
            setCloudError(err instanceof Error ? err.message : 'Failed to push imported data.');
          })
          .finally(() => setCloudSyncing(false));
      }
    },
    [cloudUser]
  );

  const handleResetDemoData = useCallback(() => {
    const fresh = localStorageRepository.resetDatabase();
    setDb(fresh);
    if (cloudUser) {
      setCloudSyncing(true);
      void pushEntireDatabaseToCloud(cloudUser.uid, fresh)
        .catch((err) => {
          setCloudError(err instanceof Error ? err.message : 'Failed to push reset data.');
        })
        .finally(() => setCloudSyncing(false));
    }
  }, [cloudUser]);

  const billingProducts = useMemo(
    () => db.products.map((p) => sanitizeProductForStaff(p)),
    [db.products]
  );

  const lowStockAlerts = useMemo(
    () => getLowStockProducts(db.products, db.settings),
    [db.products, db.settings]
  );

  if (!user) {
    return (
      <>
        <LoginScreen
          activeShopName={db.settings.shopName}
          staffAccounts={db.staffAccounts}
          developerPolicy={developerPolicy}
          onLogin={handleLogin}
          onGoogleCloudLogin={handleGoogleCloudLogin}
          onOpenTerms={() => setTermsModalOpen(true)}
          onOpenDeveloperPortal={() => setDevPortalOpen(true)}
        />
        <TermsConditionsModal
          isOpen={termsModalOpen}
          shopName={db.settings.shopName}
          invoiceTerms={db.settings.invoiceTerms}
          onClose={() => setTermsModalOpen(false)}
        />
        <DeveloperPortalModal
          isOpen={devPortalOpen}
          onClose={() => setDevPortalOpen(false)}
          onGoogleDeveloperLogin={handleGoogleDeveloperLogin}
          onLocalDeveloperLogin={handleLocalDeveloperLogin}
        />
      </>
    );
  }

  // Developer Super-Admin Console Route
  if (user.role === 'developer') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="sticky top-0 z-30 bg-slate-900 text-white px-4 sm:px-8 h-14 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-8 rounded-md bg-white overflow-hidden flex items-center justify-center shrink-0">
              <img
                src={APP_BRAND.logoUrl}
                alt={APP_BRAND.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.75]"
              />
            </div>
            <div className="min-w-0">
              <span className="font-bold text-sm">{APP_BRAND.name}</span>
              <span className="ml-2 text-xs text-teal-300 font-medium hidden sm:inline">
                Developer Control Console
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeSwitcher variant="dark" compact />
            <LanguageSwitcher variant="dark" compact />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('signOut')}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          <DeveloperConsoleView
            user={user}
            policy={developerPolicy}
            products={db.products}
            isCloudDeveloper={Boolean(cloudUser?.isDeveloperCloud)}
            cloudSaving={devCloudSaving}
            cloudError={devCloudError}
            onUpdatePolicy={handleUpdateDeveloperPolicy}
            onConnectDeveloperCloud={handleGoogleDeveloperLogin}
          />
        </main>
      </div>
    );
  }

  // Whole-App Block Screen when Owner or Staff portal is suspended by Web App Developer
  if (isAppBlockedForRole(user.role, developerPolicy)) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-10">
        <div className="w-full max-w-lg bg-white border border-red-200 rounded-2xl p-8 shadow-sm text-center space-y-5">
          <div className="flex justify-end gap-2">
            <ThemeSwitcher compact />
            <LanguageSwitcher compact />
          </div>

          <div className="w-14 h-14 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>

          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-red-600">
              {user.role === 'owner' ? 'Owner Web App Blocked' : 'Staff POS Web App Blocked'}
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">
              Access Suspended by Web App Developer
            </h1>
            <p className="text-sm text-slate-600 mt-3 bg-red-50/70 border border-red-200 rounded-xl p-4 leading-relaxed">
              {developerPolicy.blockReason}
            </p>
          </div>

          <div className="text-xs text-slate-500">
            Signed in as <strong className="text-slate-800">{user.displayName}</strong> (
            <span className="font-mono">{user.username}</span>)
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {t('signOut')}
            </button>
            <button
              type="button"
              onClick={() => setDevPortalOpen(true)}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-teal-700" />
              Developer Unlock
            </button>
          </div>
        </div>

        <DeveloperPortalModal
          isOpen={devPortalOpen}
          onClose={() => setDevPortalOpen(false)}
          onGoogleDeveloperLogin={handleGoogleDeveloperLogin}
          onLocalDeveloperLogin={handleLocalDeveloperLogin}
        />
      </div>
    );
  }

  const isOwner = user.role === 'owner';
  const blockedCategoriesForRole = getBlockedCategoriesForRole(user.role, developerPolicy);
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (!isOwner && isOwnerOnlyTab(item.id, db.settings.staffPermissions)) return false;
    if (isTabBlockedByDeveloper(item.id, user.role, developerPolicy)) return false;
    return true;
  });
  const currentNavItem = visibleNavItems.find((item) => item.id === activeTab);
  const currentNavLabel = currentNavItem ? t(currentNavItem.labelKey) : t('nav_billing');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Mobile Header (Locked BillBox App Branding) */}
      <header className="lg:hidden sticky top-0 z-30 bg-slate-900 text-white px-4 h-14 flex items-center justify-between border-b border-slate-800 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-12 h-8 rounded-md bg-white overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={APP_BRAND.logoUrl}
              alt={APP_BRAND.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.75]"
            />
          </div>
          <span className="font-bold text-sm truncate">{APP_BRAND.name}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeSwitcher variant="dark" compact />
          <LanguageSwitcher variant="dark" compact />
          {isOwner && (
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              aria-label={`Low stock alerts (${lowStockAlerts.length})`}
              className="relative p-2 text-slate-300 hover:text-white rounded-lg cursor-pointer"
            >
              <Bell className="w-5 h-5" />
              {lowStockAlerts.length > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold font-mono flex items-center justify-center">
                  {lowStockAlerts.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="p-2 text-slate-300 hover:text-white rounded-lg cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden print:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Navigation (Locked BillBox App Branding) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0 transition-transform duration-200 lg:translate-x-0 print:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-4 py-4 border-b border-slate-800 flex items-center gap-3">
          <div className="w-16 h-10 rounded-lg bg-white overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={APP_BRAND.logoUrl}
              alt={APP_BRAND.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.75]"
            />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-base text-white truncate">{APP_BRAND.name}</div>
            <div className="text-xs text-slate-400 truncate">
              {isOwner ? t('ownerPortal') : t('cashierPos')}
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t(item.labelKey)}</span>
                </span>
                {isOwner && item.id === 'dashboard' && lowStockAlerts.length > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-teal-800 text-white' : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {lowStockAlerts.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="px-1">
            <div className="text-sm font-semibold text-white truncate">{user.displayName}</div>
            <div className="text-xs text-slate-400">
              {isOwner ? t('roleOwner') : t('roleStaff')} ·{' '}
              <span className="font-mono">{user.username}</span>
            </div>
            {cloudUser && (
              <div className="mt-1 flex items-center gap-1 text-[11px] text-teal-300 truncate">
                <Cloud className="w-3 h-3 shrink-0" />
                <span className="truncate">{t('cloudSynced')}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t('signOut')}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Context Bar */}
        <div className="hidden lg:flex items-center justify-between gap-8 px-8 h-14 bg-white border-b border-slate-200 shrink-0 print:hidden">
          <div className="text-sm text-slate-500 flex items-center gap-2 min-w-0">
            <span className="font-semibold text-slate-700">{APP_BRAND.name}</span>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-900">{currentNavLabel}</span>
            <span className="text-slate-300">·</span>
            <span className="text-xs text-slate-500 truncate">
              {t('billShop')}: <strong className="text-slate-700">{db.settings.shopName}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeSwitcher compact />
            <LanguageSwitcher compact />

            {isOwner && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-expanded={notifOpen}
                  aria-label="Open low stock notification center"
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    lowStockAlerts.length > 0
                      ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('stockAlerts')}</span>
                  <span className="font-mono tabular-nums font-bold">
                    ({lowStockAlerts.length})
                  </span>
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {t('lowStockCenterTitle')}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {db.settings.thresholdMode === 'global'
                            ? `Products below ${db.settings.minStockThreshold} units`
                            : 'Products below item-specific minimum'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleNavigate('dashboard')}
                        className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        Configure
                      </button>
                    </div>

                    {lowStockAlerts.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        {t('allStockHealthy')}
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                        {lowStockAlerts.map(({ product, effectiveThreshold }) => (
                          <div
                            key={product.id}
                            className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {product.name}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                                <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                                <span
                                  className={`font-mono font-semibold tabular-nums ${
                                    product.stock === 0 ? 'text-red-600' : 'text-amber-700'
                                  }`}
                                >
                                  {product.stock} left
                                </span>
                                <span>/ Min {effectiveThreshold}</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleQuickRestock(product.id)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              + Restock
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <span className="text-xs text-slate-500">
              {t('signedInAs')} <strong className="text-slate-800">{user.displayName}</strong>
            </span>
          </div>
        </div>

        {cloudError && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-red-700 print:hidden">
            <span>Cloud sync notice: {cloudError}</span>
            <button
              type="button"
              onClick={() => setCloudError('')}
              className="font-semibold hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {visibleNavItems.length === 0 ? (
            <div className="bg-white border border-red-200 rounded-xl p-8 text-center max-w-lg mx-auto mt-10 space-y-3">
              <Lock className="w-10 h-10 text-red-600 mx-auto" />
              <h2 className="text-lg font-bold text-slate-900">
                All Modules Disabled by Web App Developer
              </h2>
              <p className="text-sm text-slate-600">{developerPolicy.blockReason}</p>
            </div>
          ) : (
            <>
              {isOwner &&
                activeTab === 'dashboard' &&
                !isTabBlockedByDeveloper('dashboard', user.role, developerPolicy) && (
                  <DashboardView
                    settings={db.settings}
                    products={db.products}
                    purchases={db.purchases}
                    sales={db.sales}
                    expenses={db.expenses}
                    onNavigate={handleNavigate}
                    onQuickRestock={handleQuickRestock}
                    onViewInvoice={(inv) => {
                      setAutoPrintInvoice(false);
                      setActiveInvoice(inv);
                    }}
                    onUpdateSettings={handleUpdateSettings}
                  />
                )}

              {activeTab === 'billing' &&
                !isTabBlockedByDeveloper('billing', user.role, developerPolicy) && (
                  <BillingView
                    role={user.role}
                    settings={db.settings}
                    products={billingProducts}
                    customers={db.customers}
                    blockedCategories={blockedCategoriesForRole}
                    onSwitchProfile={handleSwitchProfile}
                    onNavigate={isOwner ? handleNavigate : undefined}
                    onGenerateInvoice={handleGenerateInvoice}
                  />
                )}

              {isOwner &&
                activeTab === 'inventory' &&
                !isTabBlockedByDeveloper('inventory', user.role, developerPolicy) && (
                  <InventoryView
                    settings={db.settings}
                    products={db.products}
                    purchases={db.purchases}
                    blockedCategories={blockedCategoriesForRole}
                    preselectedPurchaseProductId={preselectedPurchaseProductId}
                    onClearPreselectedPurchase={() => setPreselectedPurchaseProductId(null)}
                    onAddProduct={handleAddProduct}
                    onUpdateProduct={handleUpdateProduct}
                    onBulkUpdateProducts={handleBulkUpdateProducts}
                    onDeleteProduct={handleDeleteProduct}
                    onBulkImportProducts={handleBulkImportProducts}
                    onAddPurchase={handleAddPurchase}
                  />
                )}

              {activeTab === 'sales' &&
                (isOwner || db.settings.staffPermissions.canViewSalesHistory) &&
                !isTabBlockedByDeveloper('sales', user.role, developerPolicy) && (
                  <SalesHistoryView
                    role={user.role}
                    settings={db.settings}
                    sales={db.sales}
                    onViewInvoice={(inv) => {
                      setAutoPrintInvoice(false);
                      setActiveInvoice(inv);
                    }}
                    onReturnInvoice={handleReturnInvoice}
                  />
                )}

              {activeTab === 'khata' &&
                (isOwner || db.settings.staffPermissions.canManageUdhar) &&
                !isTabBlockedByDeveloper('khata', user.role, developerPolicy) && (
                  <KhataView
                    settings={db.settings}
                    customers={db.customers}
                    sales={db.sales}
                    onRecordPayment={handleRecordCustomerPayment}
                  />
                )}

              {activeTab === 'shift' &&
                !isTabBlockedByDeveloper('shift', user.role, developerPolicy) && (
                  <ShiftSummaryView
                    user={user}
                    settings={db.settings}
                    sales={db.sales}
                    customers={db.customers}
                  />
                )}

              {isOwner &&
                activeTab === 'expenses' &&
                !isTabBlockedByDeveloper('expenses', user.role, developerPolicy) && (
                  <ExpensesView
                    settings={db.settings}
                    expenses={db.expenses}
                    onAddExpense={handleAddExpense}
                    onDeleteExpense={handleDeleteExpense}
                  />
                )}

              {isOwner &&
                activeTab === 'reports' &&
                !isTabBlockedByDeveloper('reports', user.role, developerPolicy) && (
                  <ReportsView
                    settings={db.settings}
                    sales={db.sales}
                    expenses={db.expenses}
                    purchases={db.purchases}
                  />
                )}

              {isOwner &&
                activeTab === 'settings' &&
                !isTabBlockedByDeveloper('settings', user.role, developerPolicy) && (
                  <SettingsView
                    database={db}
                    settings={db.settings}
                    cloudUser={cloudUser}
                    cloudSyncing={cloudSyncing}
                    onUpdateSettings={handleUpdateSettings}
                    onImportDatabase={handleImportDatabase}
                    onResetDemoData={handleResetDemoData}
                    onConnectCloud={handleConnectCloud}
                    onDisconnectCloud={handleDisconnectCloud}
                    onPushLocalToCloud={handlePushLocalToCloud}
                    onSaveStaffAccount={handleSaveStaffAccount}
                    onToggleStaffActive={handleToggleStaffActive}
                    onDeleteStaffAccount={handleDeleteStaffAccount}
                  />
                )}
            </>
          )}
        </main>

        <footer className="mt-auto px-4 sm:px-6 lg:px-8 py-4 border-t border-slate-200 bg-white/70 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <span>
            {APP_BRAND.name} · <strong className="font-medium text-slate-700">{db.settings.shopName}</strong>
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTermsModalOpen(true)}
              className="font-medium text-slate-700 hover:text-teal-700 underline underline-offset-2 cursor-pointer"
            >
              {t('termsAndConditions')}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setDevPortalOpen(true)}
              className="font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
            >
              Developer Portal
            </button>
          </div>
        </footer>
      </div>

      {/* Printable / WhatsApp Invoice Modal */}
      {activeInvoice && (
        <InvoiceModal
          invoice={activeInvoice}
          settings={db.settings}
          autoPrint={autoPrintInvoice}
          onClose={() => {
            setActiveInvoice(null);
            setAutoPrintInvoice(false);
          }}
        />
      )}

      {/* Terms & Conditions Modal (Usage Rules & Data Privacy) */}
      <TermsConditionsModal
        isOpen={termsModalOpen}
        shopName={db.settings.shopName}
        invoiceTerms={db.settings.invoiceTerms}
        onClose={() => setTermsModalOpen(false)}
      />

      {/* Web App Developer Control Portal Modal */}
      <DeveloperPortalModal
        isOpen={devPortalOpen}
        onClose={() => setDevPortalOpen(false)}
        onGoogleDeveloperLogin={handleGoogleDeveloperLogin}
        onLocalDeveloperLogin={handleLocalDeveloperLogin}
      />
    </div>
  );
}
