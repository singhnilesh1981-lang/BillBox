import { DeveloperControlPolicy, NavigationTab, UserRole } from '../types/shop';

export const DEV_POLICY_STORAGE_KEY = 'billbox_dev_policy_v1';
export const DEV_PIN_STORAGE_KEY = 'billbox_dev_pin_v1';

const VALID_TABS: ReadonlySet<string> = new Set<NavigationTab>([
  'dashboard',
  'billing',
  'inventory',
  'sales',
  'khata',
  'shift',
  'expenses',
  'reports',
  'settings',
]);

export const DEFAULT_DEVELOPER_POLICY: DeveloperControlPolicy = {
  blockOwnerApp: false,
  blockStaffApp: false,
  blockReason:
    'Access to this web application or category has been temporarily suspended by the Web App Developer.',
  blockedOwnerTabs: [],
  blockedStaffTabs: [],
  blockedOwnerCategories: [],
  blockedStaffCategories: [],
  updatedAt: '',
  updatedBy: '',
};

function sanitizeTabList(list: unknown): NavigationTab[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<NavigationTab>();
  for (const item of list) {
    if (typeof item === 'string' && VALID_TABS.has(item)) {
      seen.add(item as NavigationTab);
    }
  }
  return Array.from(seen);
}

function sanitizeCategoryList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Map<string, string>();
  for (const item of list) {
    if (typeof item === 'string') {
      const trimmed = item.trim().slice(0, 80);
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.set(trimmed.toLowerCase(), trimmed);
      }
    }
  }
  return Array.from(seen.values());
}

export function hydrateDeveloperPolicy(
  raw: Partial<DeveloperControlPolicy> | null | undefined
): DeveloperControlPolicy {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DEVELOPER_POLICY };
  }
  return {
    blockOwnerApp: Boolean(raw.blockOwnerApp),
    blockStaffApp: Boolean(raw.blockStaffApp),
    blockReason:
      typeof raw.blockReason === 'string' && raw.blockReason.trim()
        ? raw.blockReason.slice(0, 500)
        : DEFAULT_DEVELOPER_POLICY.blockReason,
    blockedOwnerTabs: sanitizeTabList(raw.blockedOwnerTabs),
    blockedStaffTabs: sanitizeTabList(raw.blockedStaffTabs),
    blockedOwnerCategories: sanitizeCategoryList(raw.blockedOwnerCategories),
    blockedStaffCategories: sanitizeCategoryList(raw.blockedStaffCategories),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : '',
  };
}

export function loadDeveloperPolicy(): DeveloperControlPolicy {
  try {
    const raw = window.localStorage.getItem(DEV_POLICY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEVELOPER_POLICY };
    return hydrateDeveloperPolicy(JSON.parse(raw) as Partial<DeveloperControlPolicy>);
  } catch {
    return { ...DEFAULT_DEVELOPER_POLICY };
  }
}

export function saveDeveloperPolicyLocal(policy: DeveloperControlPolicy): void {
  try {
    window.localStorage.setItem(DEV_POLICY_STORAGE_KEY, JSON.stringify(policy));
  } catch {
    // Ignore storage quota errors
  }
}

export function isAppBlockedForRole(
  role: UserRole,
  policy: DeveloperControlPolicy
): boolean {
  if (role === 'owner') return Boolean(policy.blockOwnerApp);
  if (role === 'staff') return Boolean(policy.blockStaffApp);
  return false;
}

export function isTabBlockedByDeveloper(
  tab: NavigationTab,
  role: UserRole,
  policy: DeveloperControlPolicy
): boolean {
  if (role === 'owner') return policy.blockedOwnerTabs.includes(tab);
  if (role === 'staff') return policy.blockedStaffTabs.includes(tab);
  return false;
}

export function getBlockedCategoriesForRole(
  role: UserRole,
  policy: DeveloperControlPolicy
): string[] {
  if (role === 'owner') return policy.blockedOwnerCategories;
  if (role === 'staff') return policy.blockedStaffCategories;
  return [];
}

export function isCategoryBlockedByDeveloper(
  category: string,
  role: UserRole,
  policy: DeveloperControlPolicy
): boolean {
  if (role === 'developer') return false;
  const target = category.trim().toLowerCase();
  if (!target) return false;
  const list = getBlockedCategoriesForRole(role, policy);
  return list.some((c) => c.trim().toLowerCase() === target);
}

// Local Developer PIN (Salted SHA-256 hash stored only after first-run claim; zero hardcoded secrets)
interface StoredDevPinRecord {
  salt: string;
  hash: string;
  updatedAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function computeSaltedHash(salt: string, secret: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`${salt}:${secret}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }
  // Deterministic non-crypto fallback only for environments lacking SubtleCrypto
  let acc = 2166136261;
  const input = `${salt}:${secret}`;
  for (let i = 0; i < input.length; i++) {
    acc ^= input.charCodeAt(i);
    acc = Math.imul(acc, 16777619);
  }
  return (acc >>> 0).toString(16).padStart(8, '0');
}

function generateRandomSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return bytesToHex(arr);
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

export function hasLocalDeveloperPin(): boolean {
  try {
    const raw = window.localStorage.getItem(DEV_PIN_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredDevPinRecord>;
    return Boolean(parsed && typeof parsed.salt === 'string' && typeof parsed.hash === 'string');
  } catch {
    return false;
  }
}

export async function setLocalDeveloperPin(pin: string): Promise<void> {
  const clean = pin.trim();
  if (clean.length < 6) {
    throw new Error('Developer Master PIN must be at least 6 characters long.');
  }
  const salt = generateRandomSalt();
  const hash = await computeSaltedHash(salt, clean);
  const record: StoredDevPinRecord = {
    salt,
    hash,
    updatedAt: new Date().toISOString(),
  };
  window.localStorage.setItem(DEV_PIN_STORAGE_KEY, JSON.stringify(record));
}

export async function verifyLocalDeveloperPin(pin: string): Promise<boolean> {
  try {
    const raw = window.localStorage.getItem(DEV_PIN_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<StoredDevPinRecord>;
    if (!parsed.salt || !parsed.hash) return false;
    const candidate = await computeSaltedHash(parsed.salt, pin.trim());
    return candidate === parsed.hash;
  } catch {
    return false;
  }
}

export function clearLocalDeveloperPin(): void {
  window.localStorage.removeItem(DEV_PIN_STORAGE_KEY);
}
