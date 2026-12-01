import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Ban,
  CheckCircle2,
  Cloud,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  AuthUser,
  DeveloperControlPolicy,
  NavigationTab,
  Product,
} from '../types/shop';
import {
  DEFAULT_DEVELOPER_POLICY,
  clearLocalDeveloperPin,
  hasLocalDeveloperPin,
  setLocalDeveloperPin,
} from '../services/developerControl';
import { DEVELOPER_EMAIL } from '../services/firebase';

interface DeveloperConsoleViewProps {
  user: AuthUser;
  policy: DeveloperControlPolicy;
  products: Product[];
  isCloudDeveloper: boolean;
  cloudSaving: boolean;
  cloudError: string;
  onUpdatePolicy: (nextPolicy: DeveloperControlPolicy) => Promise<void> | void;
  onConnectDeveloperCloud: () => Promise<void>;
}

const MODULE_META: {
  id: NavigationTab;
  label: string;
  description: string;
  defaultRoleNote: string;
}[] = [
  {
    id: 'dashboard',
    label: 'Owner Dashboard',
    description: 'KPIs, 7-day profit chart, top/slow products & stock alerts',
    defaultRoleNote: 'Owner Only',
  },
  {
    id: 'billing',
    label: 'Create Invoice / POS',
    description: 'Barcode scanning, cart builder, GST & receipt printing',
    defaultRoleNote: 'Owner & Staff',
  },
  {
    id: 'inventory',
    label: 'Inventory & Purchases',
    description: 'Stock ledger, CSV bulk import, SKU barcodes & restocking',
    defaultRoleNote: 'Owner Only',
  },
  {
    id: 'sales',
    label: 'Sales History',
    description: 'Past customer invoices, bill returns & payment status',
    defaultRoleNote: 'Owner & Permitted Staff',
  },
  {
    id: 'khata',
    label: 'Udhar Khata',
    description: 'Customer credit ledger and balance payment collection',
    defaultRoleNote: 'Owner & Permitted Staff',
  },
  {
    id: 'shift',
    label: 'Shift Summary',
    description: 'Daily cash drawer reconciliation & payment mode totals',
    defaultRoleNote: 'Owner & Staff',
  },
  {
    id: 'expenses',
    label: 'Expense Tracker',
    description: 'Daily shop expenses & operating costs',
    defaultRoleNote: 'Owner Only',
  },
  {
    id: 'reports',
    label: 'Profit & Loss + GST',
    description: 'Margin analysis, COGS, net profit & GST summaries',
    defaultRoleNote: 'Owner Only',
  },
  {
    id: 'settings',
    label: 'Shop & Bill Settings',
    description: 'Profiles, staff accounts, T&C, themes & backup',
    defaultRoleNote: 'Owner Only',
  },
];

const NOTICE_PRESETS = [
  {
    label: 'Standard Suspension',
    text: 'Access to this web application or category has been temporarily suspended by the Web App Developer.',
  },
  {
    label: 'Maintenance Window',
    text: 'BillBox is currently undergoing scheduled developer maintenance. Please contact your app administrator.',
  },
  {
    label: 'Subscription / License Hold',
    text: 'Your shop subscription is pending renewal. Contact the Web App Developer to restore full Owner & Staff access.',
  },
];

export const DeveloperConsoleView: React.FC<DeveloperConsoleViewProps> = ({
  user,
  policy,
  products,
  isCloudDeveloper,
  cloudSaving,
  cloudError,
  onUpdatePolicy,
  onConnectDeveloperCloud,
}) => {
  const [reasonDraft, setReasonDraft] = useState(policy.blockReason);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [saveToast, setSaveToast] = useState('');

  // Local PIN change form
  const [pinHasExisting, setPinHasExisting] = useState(() => hasLocalDeveloperPin());
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const commitPolicy = async (partial: Partial<DeveloperControlPolicy>, toastMsg?: string) => {
    const next: DeveloperControlPolicy = {
      ...policy,
      ...partial,
      updatedAt: new Date().toISOString(),
      updatedBy: user.email || user.displayName || 'Developer',
    };
    await onUpdatePolicy(next);
    if (toastMsg) {
      setSaveToast(toastMsg);
      window.setTimeout(() => setSaveToast(''), 3000);
    }
  };

  // Combine discovered inventory categories + policy categories + developer-added custom categories
  const allCategories = useMemo(() => {
    const map = new Map<string, { name: string; productCount: number }>();
    for (const p of products) {
      const clean = p.category.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.productCount += 1;
      } else {
        map.set(key, { name: clean, productCount: 1 });
      }
    }
    const extraLists = [
      ...policy.blockedOwnerCategories,
      ...policy.blockedStaffCategories,
      ...customCategories,
    ];
    for (const cat of extraLists) {
      const clean = cat.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: clean, productCount: 0 });
      }
    }
    const q = categorySearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((entry) => !q || entry.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [
    products,
    policy.blockedOwnerCategories,
    policy.blockedStaffCategories,
    customCategories,
    categorySearch,
  ]);

  const toggleTabBlock = (roleTarget: 'owner' | 'staff', tabId: NavigationTab) => {
    const currentList =
      roleTarget === 'owner' ? policy.blockedOwnerTabs : policy.blockedStaffTabs;
    const exists = currentList.includes(tabId);
    const nextList = exists
      ? currentList.filter((t) => t !== tabId)
      : [...currentList, tabId];
    void commitPolicy(
      roleTarget === 'owner'
        ? { blockedOwnerTabs: nextList }
        : { blockedStaffTabs: nextList },
      `${roleTarget === 'owner' ? 'Owner' : 'Staff'} module rule updated.`
    );
  };

  const toggleCategoryBlock = (roleTarget: 'owner' | 'staff', categoryName: string) => {
    const currentList =
      roleTarget === 'owner'
        ? policy.blockedOwnerCategories
        : policy.blockedStaffCategories;
    const targetLower = categoryName.trim().toLowerCase();
    const exists = currentList.some((c) => c.trim().toLowerCase() === targetLower);
    const nextList = exists
      ? currentList.filter((c) => c.trim().toLowerCase() !== targetLower)
      : [...currentList, categoryName.trim()];
    void commitPolicy(
      roleTarget === 'owner'
        ? { blockedOwnerCategories: nextList }
        : { blockedStaffCategories: nextList },
      `${roleTarget === 'owner' ? 'Owner' : 'Staff'} category "${categoryName}" ${
        exists ? 'unblocked' : 'blocked'
      }.`
    );
  };

  const handleAddCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryInput.trim().slice(0, 80);
    if (!clean) return;
    setCustomCategories((prev) =>
      prev.some((c) => c.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    // Block for both by default when added explicitly, or keep ready in list?
    // Let's block for both Owner & Staff immediately when adding a restricted category so single action works cleanly.
    const nextOwner = policy.blockedOwnerCategories.some(
      (c) => c.toLowerCase() === clean.toLowerCase()
    )
      ? policy.blockedOwnerCategories
      : [...policy.blockedOwnerCategories, clean];
    const nextStaff = policy.blockedStaffCategories.some(
      (c) => c.toLowerCase() === clean.toLowerCase()
    )
      ? policy.blockedStaffCategories
      : [...policy.blockedStaffCategories, clean];
    void commitPolicy(
      {
        blockedOwnerCategories: nextOwner,
        blockedStaffCategories: nextStaff,
      },
      `Added & blocked category "${clean}" for Owner and Staff.`
    );
    setNewCategoryInput('');
  };

  const handleResetAllBlocks = () => {
    setReasonDraft(DEFAULT_DEVELOPER_POLICY.blockReason);
    void commitPolicy(
      {
        blockOwnerApp: false,
        blockStaffApp: false,
        blockReason: DEFAULT_DEVELOPER_POLICY.blockReason,
        blockedOwnerTabs: [],
        blockedStaffTabs: [],
        blockedOwnerCategories: [],
        blockedStaffCategories: [],
      },
      'All Owner & Staff restrictions cleared.'
    );
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    if (newPin.trim().length < 6) {
      setPinMsg({ type: 'err', text: 'PIN must be at least 6 characters.' });
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setPinMsg({ type: 'err', text: 'PINs do not match.' });
      return;
    }
    try {
      await setLocalDeveloperPin(newPin);
      setPinHasExisting(true);
      setNewPin('');
      setConfirmPin('');
      setPinMsg({ type: 'ok', text: 'Local Developer Master PIN updated securely.' });
    } catch (err) {
      setPinMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update PIN.',
      });
    }
  };

  const totalCategoryBlocks =
    policy.blockedOwnerCategories.length + policy.blockedStaffCategories.length;
  const totalModuleBlocks =
    policy.blockedOwnerTabs.length + policy.blockedStaffTabs.length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-semibold mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
            Web App Developer Super-Admin Control
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            Access, Module &amp; Category Control Center
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Suspend the entire web app, disable specific modules, or block product categories
            independently for Owner and Staff.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isCloudDeveloper && (
            <button
              type="button"
              onClick={() => void onConnectDeveloperCloud()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Cloud className="w-4 h-4 text-teal-400" />
              Connect Cloud Sync ({DEVELOPER_EMAIL})
            </button>
          )}
          <button
            type="button"
            onClick={handleResetAllBlocks}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Unblock Everything
          </button>
        </div>
      </div>

      {/* Sync / Status Feedback */}
      {saveToast && (
        <div
          role="status"
          className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs font-medium text-emerald-800"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveToast}</span>
          {cloudSaving && <span className="ml-auto text-emerald-700">Syncing to cloud...</span>}
        </div>
      )}

      {cloudError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs text-red-700"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>Cloud Policy Sync Error: {cloudError}</span>
        </div>
      )}

      {!isCloudDeveloper && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Local Browser Policy Active:</strong> Restrictions apply immediately on this
            device/browser. Sign in with the verified Developer Google Account (
            <span className="font-mono">{DEVELOPER_EMAIL}</span>) to enforce blocks globally across
            all Owner and Staff devices in Firestore.
          </div>
        </div>
      )}

      {/* Status KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className={`rounded-xl border p-4 ${
            policy.blockOwnerApp
              ? 'bg-red-50 border-red-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="text-xs font-semibold text-slate-500">Owner Web App</div>
          <div className="mt-1.5 flex items-center justify-between">
            <span
              className={`text-lg font-bold ${
                policy.blockOwnerApp ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {policy.blockOwnerApp ? 'BLOCKED' : 'ACTIVE'}
            </span>
            {policy.blockOwnerApp ? (
              <Lock className="w-5 h-5 text-red-600" />
            ) : (
              <Unlock className="w-5 h-5 text-emerald-600" />
            )}
          </div>
        </div>

        <div
          className={`rounded-xl border p-4 ${
            policy.blockStaffApp
              ? 'bg-red-50 border-red-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="text-xs font-semibold text-slate-500">Staff POS Web App</div>
          <div className="mt-1.5 flex items-center justify-between">
            <span
              className={`text-lg font-bold ${
                policy.blockStaffApp ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {policy.blockStaffApp ? 'BLOCKED' : 'ACTIVE'}
            </span>
            {policy.blockStaffApp ? (
              <Lock className="w-5 h-5 text-red-600" />
            ) : (
              <Unlock className="w-5 h-5 text-emerald-600" />
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">Blocked Modules</div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
              {totalModuleBlocks}
            </span>
            <Sliders className="w-5 h-5 text-slate-500" />
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Owner: {policy.blockedOwnerTabs.length} · Staff: {policy.blockedStaffTabs.length}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-semibold text-slate-500">Blocked Categories</div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
              {totalCategoryBlocks}
            </span>
            <Layers className="w-5 h-5 text-slate-500" />
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Owner: {policy.blockedOwnerCategories.length} · Staff:{' '}
            {policy.blockedStaffCategories.length}
          </div>
        </div>
      </div>

      {/* Section 1: Whole Web App Kill Switch */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <AlertOctagon className="w-5 h-5 text-red-600 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                1. Full Web App Access Lock (Owner &amp; Staff)
              </h2>
              <p className="text-xs text-slate-500">
                Immediately lock out Owner or Staff logins and active sessions with your custom
                developer message.
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Block Owner Switch */}
            <div
              className={`border rounded-xl p-4 flex items-center justify-between gap-4 ${
                policy.blockOwnerApp
                  ? 'border-red-300 bg-red-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div>
                <div className="text-sm font-bold text-slate-900">Block Owner Web App</div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Prevents Shop Owner from logging in or accessing any Owner portal view.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={policy.blockOwnerApp}
                onClick={() =>
                  void commitPolicy(
                    { blockOwnerApp: !policy.blockOwnerApp },
                    `Owner Web App ${!policy.blockOwnerApp ? 'BLOCKED' : 'UNBLOCKED'}.`
                  )
                }
                className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  policy.blockOwnerApp
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {policy.blockOwnerApp ? 'Blocked · Click to Unlock' : 'Active · Block Owner'}
              </button>
            </div>

            {/* Block Staff Switch */}
            <div
              className={`border rounded-xl p-4 flex items-center justify-between gap-4 ${
                policy.blockStaffApp
                  ? 'border-red-300 bg-red-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div>
                <div className="text-sm font-bold text-slate-900">Block Staff POS Web App</div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Prevents Staff cashiers from logging in or creating customer bills.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={policy.blockStaffApp}
                onClick={() =>
                  void commitPolicy(
                    { blockStaffApp: !policy.blockStaffApp },
                    `Staff Web App ${!policy.blockStaffApp ? 'BLOCKED' : 'UNBLOCKED'}.`
                  )
                }
                className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  policy.blockStaffApp
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {policy.blockStaffApp ? 'Blocked · Click to Unlock' : 'Active · Block Staff'}
              </button>
            </div>
          </div>

          {/* Custom Block Notice */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="dev-block-reason"
                className="text-xs font-semibold text-slate-700"
              >
                Block / Suspension Notice Shown to Owner &amp; Staff
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {NOTICE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setReasonDraft(preset.text);
                      void commitPolicy({ blockReason: preset.text }, 'Notice message updated.');
                    }}
                    className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                id="dev-block-reason"
                rows={2}
                maxLength={500}
                value={reasonDraft}
                onChange={(e) => setReasonDraft(e.target.value)}
                className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                placeholder="Enter custom notice displayed when blocked..."
              />
              <button
                type="button"
                onClick={() =>
                  void commitPolicy(
                    {
                      blockReason:
                        reasonDraft.trim() || DEFAULT_DEVELOPER_POLICY.blockReason,
                    },
                    'Suspension notice saved.'
                  )
                }
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap cursor-pointer self-start sm:self-stretch"
              >
                Save Notice
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Module / Feature Access Control */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-teal-700 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                2. Module &amp; Feature Level Blocking
              </h2>
              <p className="text-xs text-slate-500">
                Disable individual sections (Billing, Inventory, Khata, Reports, etc.) for Owner
                or Staff.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void commitPolicy(
                  { blockedOwnerTabs: [], blockedStaffTabs: [] },
                  'All modules enabled.'
                )
              }
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              Unblock All Modules
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">App Module</th>
                <th className="py-3 px-4">Default Access</th>
                <th className="py-3 px-4 text-center">Owner Access</th>
                <th className="py-3 px-4 text-center">Staff Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MODULE_META.map((mod) => {
                const ownerBlocked = policy.blockedOwnerTabs.includes(mod.id);
                const staffBlocked = policy.blockedStaffTabs.includes(mod.id);
                return (
                  <tr key={mod.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{mod.label}</div>
                      <div className="text-xs text-slate-500">{mod.description}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {mod.defaultRoleNote}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => toggleTabBlock('owner', mod.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          ownerBlocked
                            ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {ownerBlocked ? (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            Blocked
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Allowed
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => toggleTabBlock('staff', mod.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          staffBlocked
                            ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {staffBlocked ? (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            Blocked
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Allowed
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: Product Category Blocking */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                3. Product Category Blocking (Owner &amp; Staff)
              </h2>
              <p className="text-xs text-slate-500">
                Blocked categories cannot be billed/sold (via search, quick add, or barcode scan) or
                modified by the blocked role.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              void commitPolicy(
                { blockedOwnerCategories: [], blockedStaffCategories: [] },
                'All category blocks cleared.'
              )
            }
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer self-start lg:self-auto"
          >
            Clear All Category Blocks
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder="Search existing inventory categories..."
                aria-label="Search categories"
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <form onSubmit={handleAddCustomCategory} className="flex gap-2">
              <input
                type="text"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                placeholder="Add category to block (e.g. Tobacco)"
                aria-label="Custom category name"
                className="sm:w-64 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
              <button
                type="submit"
                disabled={!newCategoryInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add &amp; Block
              </button>
            </form>
          </div>

          {allCategories.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-xs text-slate-500">
              No product categories found matching your filter. Add a custom category above to
              pre-block it.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Category Name</th>
                    <th className="py-2.5 px-4 text-right">Products</th>
                    <th className="py-2.5 px-4 text-center">Owner Status</th>
                    <th className="py-2.5 px-4 text-center">Staff Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allCategories.map(({ name, productCount }) => {
                    const ownerCatBlocked = policy.blockedOwnerCategories.some(
                      (c) => c.trim().toLowerCase() === name.toLowerCase()
                    );
                    const staffCatBlocked = policy.blockedStaffCategories.some(
                      (c) => c.trim().toLowerCase() === name.toLowerCase()
                    );
                    return (
                      <tr key={name} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">{name}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                          {productCount} items
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => toggleCategoryBlock('owner', name)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                              ownerCatBlocked
                                ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {ownerCatBlocked ? 'Blocked' : 'Allowed'}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => toggleCategoryBlock('staff', name)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                              staffCatBlocked
                                ? 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {staffCatBlocked ? 'Blocked' : 'Allowed'}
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
      </section>

      {/* Section 4: Local Developer Security PIN */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5 bg-slate-50/70">
          <KeyRound className="w-5 h-5 text-slate-700 shrink-0" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              4. Developer Master PIN Settings (Local Browser)
            </h2>
            <p className="text-xs text-slate-500">
              Manage your optional offline Developer Master PIN (stored as a salted SHA-256 hash).
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <form onSubmit={handleSavePin} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label
                htmlFor="console-new-pin"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {pinHasExisting ? 'New Developer PIN (min 6 chars)' : 'Set Developer PIN (min 6 chars)'}
              </label>
              <input
                id="console-new-pin"
                type="password"
                autoComplete="off"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Enter new PIN"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label
                htmlFor="console-confirm-pin"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Confirm PIN
              </label>
              <input
                id="console-confirm-pin"
                type="password"
                autoComplete="off"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="Confirm PIN"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {pinHasExisting ? 'Update PIN' : 'Set PIN'}
              </button>
              {pinHasExisting && (
                <button
                  type="button"
                  onClick={() => {
                    clearLocalDeveloperPin();
                    setPinHasExisting(false);
                    setPinMsg({ type: 'ok', text: 'Local Developer PIN removed.' });
                  }}
                  title="Remove local Developer PIN"
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>
          </form>

          {pinMsg && (
            <div
              role="status"
              className={`text-xs px-3 py-2 rounded-lg border ${
                pinMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {pinMsg.text}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
