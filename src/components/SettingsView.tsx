import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Download,
  ImagePlus,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Store,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { APP_BRAND } from '../constants/branding';
import {
  DEFAULT_INVOICE_TERMS_BY_LANG,
  isDefaultInvoiceTerms,
  resolveInvoiceTermsForLanguage,
} from '../constants/terms';
import { useLanguage } from '../i18n/LanguageContext';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeSwitcher } from './ThemeSwitcher';
import {
  createDatabaseBackupJson,
  generateId,
  getTodayISO,
  parseImportedDatabaseJson,
  resizeLogoImageFile,
} from '../services/storage';
import {
  ShopBillProfile,
  ShopDatabase,
  ShopSettings,
  StaffAccount,
  StaffPermissions,
} from '../types/shop';

interface SettingsViewProps {
  database: ShopDatabase;
  settings: ShopSettings;
  cloudUser: { uid: string; email: string } | null;
  cloudSyncing: boolean;
  onUpdateSettings: (next: ShopSettings) => void;
  onImportDatabase: (nextDb: ShopDatabase) => void;
  onResetDemoData: () => void;
  onConnectCloud: () => Promise<void>;
  onDisconnectCloud: () => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onSaveStaffAccount: (staff: Omit<StaffAccount, 'id' | 'updatedAt'>, existingId?: string) => void;
  onToggleStaffActive: (staffId: string) => void;
  onDeleteStaffAccount: (staffId: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  database,
  settings,
  cloudUser,
  cloudSyncing,
  onUpdateSettings,
  onImportDatabase,
  onResetDemoData,
  onConnectCloud,
  onDisconnectCloud,
  onPushLocalToCloud,
  onSaveStaffAccount,
  onToggleStaffActive,
  onDeleteStaffAccount,
}) => {
  const { language, t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  // Selected profile being edited in the form (defaults to activeProfileId)
  const [editingProfileId, setEditingProfileId] = useState<string>(
    settings.activeProfileId || settings.shopProfiles[0]?.id || 'profile-1'
  );
  const editingProfile =
    settings.shopProfiles.find((p) => p.id === editingProfileId) ??
    settings.shopProfiles[0] ?? {
      id: 'profile-1',
      ownerName: settings.ownerName || 'Shop Owner',
      shopName: settings.shopName,
      shopLogo: settings.shopLogo || '',
      address: settings.address,
      phone: settings.phone,
      gstin: settings.gstin,
      upiId: settings.upiId || '',
    };

  const [ownerName, setOwnerName] = useState(editingProfile.ownerName);
  const [shopName, setShopName] = useState(editingProfile.shopName);
  const [shopLogo, setShopLogo] = useState(editingProfile.shopLogo);
  const [address, setAddress] = useState(editingProfile.address);
  const [phone, setPhone] = useState(editingProfile.phone);
  const [gstin, setGstin] = useState(editingProfile.gstin);
  const [upiId, setUpiId] = useState(editingProfile.upiId ?? settings.upiId ?? '');
  const [logoError, setLogoError] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);

  // Global defaults
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol);
  const [defaultGstRate, setDefaultGstRate] = useState(String(settings.defaultGstRate));
  const [minStockThreshold, setMinStockThreshold] = useState(String(settings.minStockThreshold));
  const [thresholdMode, setThresholdMode] = useState<'global' | 'per-product'>(
    settings.thresholdMode
  );
  const [invoiceTerms, setInvoiceTerms] = useState(() =>
    resolveInvoiceTermsForLanguage(settings.invoiceTerms, language)
  );
  const [defaultsSaved, setDefaultsSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Automatically update standard Terms & Conditions preview when switching language
  useEffect(() => {
    setInvoiceTerms((prev) =>
      isDefaultInvoiceTerms(prev) ? DEFAULT_INVOICE_TERMS_BY_LANG[language] : prev
    );
  }, [language]);

  // Cloud status feedback
  const [cloudMessage, setCloudMessage] = useState('');
  const [cloudError, setCloudError] = useState('');

  // Staff Accounts form state
  const [staffDisplayName, setStaffDisplayName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [staffError, setStaffError] = useState('');

  // JSON Backup & Import state
  const [pendingImport, setPendingImport] = useState<{
    database: ShopDatabase;
    summary: {
      products: number;
      purchases: number;
      sales: number;
      expenses: number;
      profiles: number;
    };
    fileName: string;
  } | null>(null);
  const [importError, setImportError] = useState('');
  const [importSuccess, setImportSuccess] = useState('');

  const handleExportDatabase = () => {
    const jsonString = createDatabaseBackupJson(database);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `billbox-backup-${getTodayISO()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportSuccess('');
    setPendingImport(null);

    try {
      const text = await file.text();
      const result = parseImportedDatabaseJson(text);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setPendingImport({
        database: result.database,
        summary: result.summary,
        fileName: file.name,
      });
    } catch {
      setImportError('Failed to read the selected backup file.');
    } finally {
      if (backupFileInputRef.current) backupFileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const restored = pendingImport.database;
    onImportDatabase(restored);

    const activeProf =
      restored.settings.shopProfiles.find((p) => p.id === restored.settings.activeProfileId) ??
      restored.settings.shopProfiles[0];
    if (activeProf) {
      loadProfileIntoEditor(activeProf);
    }
    setCurrencySymbol(restored.settings.currencySymbol);
    setDefaultGstRate(String(restored.settings.defaultGstRate));
    setMinStockThreshold(String(restored.settings.minStockThreshold));
    setThresholdMode(restored.settings.thresholdMode);
    setInvoiceTerms(resolveInvoiceTermsForLanguage(restored.settings.invoiceTerms, language));

    setImportSuccess(
      `Restored ${pendingImport.summary.products} products, ${pendingImport.summary.sales} invoices, ${pendingImport.summary.purchases} purchases, and ${pendingImport.summary.expenses} expenses.`
    );
    setPendingImport(null);
  };

  const loadProfileIntoEditor = (profile: ShopBillProfile) => {
    setEditingProfileId(profile.id);
    setOwnerName(profile.ownerName);
    setShopName(profile.shopName);
    setShopLogo(profile.shopLogo);
    setAddress(profile.address);
    setPhone(profile.phone);
    setGstin(profile.gstin);
    setUpiId(profile.upiId ?? '');
    setLogoError('');
    setProfileSaved(false);
  };

  const handleActivateProfile = (profile: ShopBillProfile) => {
    onUpdateSettings({
      ...settings,
      activeProfileId: profile.id,
      ownerName: profile.ownerName,
      shopName: profile.shopName,
      shopLogo: profile.shopLogo,
      address: profile.address,
      phone: profile.phone,
      gstin: profile.gstin,
      upiId: profile.upiId ?? settings.upiId,
    });
  };

  const handleCreateNewProfile = () => {
    const newProfile: ShopBillProfile = {
      id: generateId('profile'),
      ownerName: 'New Owner',
      shopName: 'New Shop Name',
      shopLogo: '',
      address: '',
      phone: '',
      gstin: '',
      upiId: '',
    };
    const nextProfiles = [...settings.shopProfiles, newProfile];
    onUpdateSettings({
      ...settings,
      shopProfiles: nextProfiles,
      activeProfileId: newProfile.id,
      ownerName: newProfile.ownerName,
      shopName: newProfile.shopName,
      shopLogo: newProfile.shopLogo,
      address: newProfile.address,
      phone: newProfile.phone,
      gstin: newProfile.gstin,
      upiId: newProfile.upiId ?? '',
    });
    loadProfileIntoEditor(newProfile);
  };

  const handleDeleteProfile = (profileId: string) => {
    if (settings.shopProfiles.length <= 1) return;
    const remaining = settings.shopProfiles.filter((p) => p.id !== profileId);
    const nextActive =
      settings.activeProfileId === profileId
        ? remaining[0]
        : remaining.find((p) => p.id === settings.activeProfileId) ?? remaining[0];

    onUpdateSettings({
      ...settings,
      shopProfiles: remaining,
      activeProfileId: nextActive.id,
      ownerName: nextActive.ownerName,
      shopName: nextActive.shopName,
      shopLogo: nextActive.shopLogo,
      address: nextActive.address,
      phone: nextActive.phone,
      gstin: nextActive.gstin,
      upiId: nextActive.upiId ?? '',
    });

    if (editingProfileId === profileId) {
      loadProfileIntoEditor(nextActive);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoError('Please upload a valid PNG, JPG, or WEBP image.');
      return;
    }
    try {
      setLogoError('');
      const dataUrl = await resizeLogoImageFile(file, 240);
      setShopLogo(dataUrl);
    } catch {
      setLogoError('Could not process the selected image. Try a smaller PNG or JPG file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedProfile: ShopBillProfile = {
      id: editingProfile.id,
      ownerName: ownerName.trim() || 'Shop Owner',
      shopName: shopName.trim() || 'My Retail Shop',
      shopLogo,
      address: address.trim(),
      phone: phone.trim(),
      gstin: gstin.trim().toUpperCase(),
      upiId: upiId.trim(),
    };

    const updatedProfiles = settings.shopProfiles.map((p) =>
      p.id === updatedProfile.id ? updatedProfile : p
    );

    const isEditingActive = settings.activeProfileId === updatedProfile.id;

    onUpdateSettings({
      ...settings,
      shopProfiles: updatedProfiles,
      ...(isEditingActive
        ? {
            ownerName: updatedProfile.ownerName,
            shopName: updatedProfile.shopName,
            shopLogo: updatedProfile.shopLogo,
            address: updatedProfile.address,
            phone: updatedProfile.phone,
            gstin: updatedProfile.gstin,
            upiId: updatedProfile.upiId ?? '',
          }
        : {}),
    });

    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2000);
  };

  const handleSaveDefaults = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...settings,
      currencySymbol: currencySymbol.trim() || '₹',
      defaultGstRate: Math.max(0, Number(defaultGstRate) || 0),
      minStockThreshold: Math.max(0, parseInt(minStockThreshold, 10) || 0),
      thresholdMode,
      invoiceTerms: invoiceTerms.trim().slice(0, 1000),
    });
    setDefaultsSaved(true);
    setTimeout(() => setDefaultsSaved(false), 2000);
  };

  const handleTogglePermission = (key: keyof StaffPermissions) => {
    onUpdateSettings({
      ...settings,
      staffPermissions: {
        ...settings.staffPermissions,
        [key]: !settings.staffPermissions[key],
      },
    });
  };

  const handleAddStaff = (e: React.FormEvent) => {
    e.preventDefault();
    const uname = staffUsername.trim().toLowerCase();
    const dname = staffDisplayName.trim();
    const pin = staffPin.trim();
    if (!dname || !uname || !pin) {
      setStaffError('Display name, username, and PIN/password are required.');
      return;
    }
    if (uname === 'admin') {
      setStaffError('Username "admin" is reserved for the Owner account.');
      return;
    }
    if (database.staffAccounts.some((s) => s.username.toLowerCase() === uname)) {
      setStaffError(`Username "${uname}" already exists.`);
      return;
    }
    setStaffError('');
    onSaveStaffAccount({
      displayName: dname,
      username: uname,
      pinCode: pin,
      active: true,
    });
    setStaffDisplayName('');
    setStaffUsername('');
    setStaffPin('');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t('settingsTitle')}</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {t('settingsSubtitle')}
        </p>
      </div>

      {/* Application Language Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">{t('languageCardTitle')}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{t('languageCardDesc')}</p>
        </div>
        <LanguageSwitcher />
      </div>

      {/* Application Theme Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Appearance &amp; Themes (Light, Dark, Color Palettes &amp; High Contrast)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose any visual theme for this device. Invoices and barcode labels always print cleanly on white paper.
          </p>
        </div>
        <ThemeSwitcher />
      </div>

      {/* Locked Application Brand Card (Immutable) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-24 h-14 rounded-lg border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
            <img
              src={APP_BRAND.logoUrl}
              alt={APP_BRAND.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.75]"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">{APP_BRAND.name}</h2>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                Locked App Brand
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              The {APP_BRAND.name} software name and logo are system-locked and cannot be altered by any owner or staff account.
            </p>
          </div>
        </div>
      </div>

      {/* Multi-Owner Shop Bill Profiles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Profiles List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">Owner Shop Profiles</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Different owners can add &amp; select their own shop bill identity
              </p>
            </div>
            <button
              type="button"
              onClick={handleCreateNewProfile}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Owner
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {settings.shopProfiles.map((profile) => {
              const isActive = settings.activeProfileId === profile.id;
              const isEditing = editingProfileId === profile.id;

              return (
                <div
                  key={profile.id}
                  className={`p-4 transition-colors ${
                    isEditing ? 'bg-slate-50' : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0 p-0.5">
                        {profile.shopLogo ? (
                          <img
                            src={profile.shopLogo}
                            alt={`${profile.shopName} logo`}
                            className="max-w-full max-h-full object-contain"
                          />
                        ) : (
                          <Store className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {profile.shopName}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          Owner: {profile.ownerName}
                          {isActive && (
                            <span className="text-teal-700 font-semibold"> · Active on Bills</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {settings.shopProfiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteProfile(profile.id)}
                        aria-label={`Delete ${profile.shopName}`}
                        className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => handleActivateProfile(profile)}
                        className="px-2.5 py-1 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md cursor-pointer"
                      >
                        Use on Bills
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => loadProfileIntoEditor(profile)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer"
                    >
                      {isEditing ? 'Editing' : 'Edit Name & Logo'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Profile Editor + Live Bill Header Preview */}
        <div className="lg:col-span-7 space-y-5">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                Edit Shop Bill Profile
              </h2>
              {settings.activeProfileId !== editingProfile.id && (
                <button
                  type="button"
                  onClick={() => handleActivateProfile(editingProfile)}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  Set as Active for Bills
                </button>
              )}
            </div>

            {/* Shop Logo Upload */}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">
                Shop Logo (Displayed on Customer Bills)
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <div className="w-20 h-20 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden p-1.5 shrink-0">
                  {shopLogo ? (
                    <img
                      src={shopLogo}
                      alt="Shop bill logo preview"
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <Store className="w-7 h-7 text-slate-400" />
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleLogoUpload}
                      className="hidden"
                      id="shop-logo-upload"
                    />
                    <label
                      htmlFor="shop-logo-upload"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      {shopLogo ? 'Change Shop Logo' : 'Upload Shop Logo'}
                    </label>

                    {shopLogo && (
                      <button
                        type="button"
                        onClick={() => setShopLogo('')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Remove Logo
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    PNG, JPG, or WEBP. Automatically scaled to fit cleanly on printed bills.
                  </p>
                  {logoError && <p className="text-xs text-red-600">{logoError}</p>}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Owner Name
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Nilesh Singh"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Shop Name (On Bill)
                </label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Shree Ganesh Retail Mart"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Shop Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  GSTIN (Optional)
                </label>
                <input
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Shop UPI ID (For Bill QR)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. shopname@okaxis"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>

            {/* Live Bill Header Preview */}
            <div className="pt-2">
              <div className="text-xs font-medium text-slate-500 mb-2">
                Live Customer Bill Header Preview
              </div>
              <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  {shopLogo && (
                    <div className="w-12 h-12 rounded-md border border-slate-200 bg-white flex items-center justify-center overflow-hidden p-0.5 shrink-0">
                      <img
                        src={shopLogo}
                        alt="Preview logo"
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                  )}
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {shopName || 'Shop Name'}
                    </div>
                    {address && <div className="text-xs text-slate-600 mt-0.5">{address}</div>}
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {phone && <span>Ph: {phone}</span>}
                      {phone && gstin && <span> · </span>}
                      {gstin && <span className="font-mono">GSTIN: {gstin}</span>}
                      {(phone || gstin) && upiId && <span> · </span>}
                      {upiId && <span className="font-mono">UPI: {upiId}</span>}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Tax Invoice
                  </div>
                  <div className="text-xs font-mono font-bold text-slate-800">INV-2026-1005</div>
                </div>
              </div>
            </div>

            <div className="pt-1 flex items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {profileSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                {profileSaved ? 'Profile Saved' : 'Save Shop Profile'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* General Billing & Threshold Defaults */}
      <form
        onSubmit={handleSaveDefaults}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-bold text-slate-900">{t('billingDefaultsTitle')}</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Currency Symbol</label>
            <input
              type="text"
              maxLength={4}
              value={currencySymbol}
              onChange={(e) => setCurrencySymbol(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Default GST (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={defaultGstRate}
              onChange={(e) => setDefaultGstRate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Threshold Mode
            </label>
            <select
              value={thresholdMode}
              onChange={(e) => setThresholdMode(e.target.value as 'global' | 'per-product')}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            >
              <option value="global">Global Minimum</option>
              <option value="per-product">Per-Product Minimum</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Global Min Stock
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={minStockThreshold}
              onChange={(e) => setMinStockThreshold(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <label
              htmlFor="settings-invoice-terms"
              className="block text-sm font-medium text-slate-700"
            >
              {t('invoiceTermsLabel')}
            </label>
            <button
              type="button"
              onClick={() => setInvoiceTerms(DEFAULT_INVOICE_TERMS_BY_LANG[language])}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
            >
              {t('resetStandardTerms')}
            </button>
          </div>
          <textarea
            id="settings-invoice-terms"
            rows={3}
            maxLength={1000}
            value={invoiceTerms}
            onChange={(e) => setInvoiceTerms(e.target.value)}
            placeholder="e.g. Goods once sold will not be returned or exchanged without original bill within 7 days."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
          <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
            <span>Shown at the bottom of customer invoices (A4 PDF, print, and thermal receipts).</span>
            <span className="font-mono tabular-nums">{invoiceTerms.length}/1000</span>
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {defaultsSaved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {defaultsSaved ? t('defaultsTermsSaved') : t('saveDefaultsTerms')}
          </button>
        </div>
      </form>

      {/* Firebase Cloud Sync */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                cloudUser
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              {cloudUser ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Firebase Cloud Sync &amp; Real-Time Backup
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {cloudUser
                  ? `Connected as ${cloudUser.email} · Shop inventory, invoices, expenses, and Udhar Khata sync automatically across devices.`
                  : 'Currently running in Local Browser Storage mode. Connect your Google account to sync all shop data to Firebase Firestore in real time.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {cloudUser ? (
              <>
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={async () => {
                    setCloudError('');
                    setCloudMessage('');
                    try {
                      await onPushLocalToCloud();
                      setCloudMessage('All local shop records synced to Firebase cloud.');
                    } catch (err) {
                      setCloudError(err instanceof Error ? err.message : 'Cloud sync failed.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {cloudSyncing ? 'Syncing...' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  onClick={() => void onDisconnectCloud()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Disconnect Cloud
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={async () => {
                  setCloudError('');
                  setCloudMessage('');
                  try {
                    await onConnectCloud();
                    setCloudMessage('Connected to Firebase Cloud Sync.');
                  } catch (err) {
                    setCloudError(err instanceof Error ? err.message : 'Could not connect Google Cloud Sync.');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-60"
              >
                <Cloud className="w-3.5 h-3.5" />
                {cloudSyncing ? 'Connecting...' : 'Connect Google Cloud Sync'}
              </button>
            )}
          </div>
        </div>

        {cloudMessage && (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">
            {cloudMessage}
          </div>
        )}
        {cloudError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
            {cloudError}
          </div>
        )}
      </div>

      {/* Staff Accounts & Granular Permissions */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Staff Accounts &amp; Cashier Permissions
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Manage multiple cashier logins and control which actions staff can perform. Purchase prices, COGS, expenses, and profit margins always remain strictly hidden from all staff accounts.
            </p>
          </div>
        </div>

        {/* Staff Permissions Checkboxes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {(
            [
              {
                key: 'canApplyDiscount',
                title: 'Allow Staff Discounts',
                desc: 'Cashiers can enter flat or % bill discounts at POS',
              },
              {
                key: 'canViewSalesHistory',
                title: 'Access Sales History',
                desc: 'Cashiers can browse past bills (without profit column)',
              },
              {
                key: 'canProcessReturns',
                title: 'Process Sales Returns',
                desc: 'Cashiers can mark bills returned and restore stock',
              },
              {
                key: 'canManageUdhar',
                title: 'Manage Udhar Khata',
                desc: 'Cashiers can create credit bills & record customer payments',
              },
            ] as const
          ).map((perm) => (
            <label
              key={perm.key}
              className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={settings.staffPermissions[perm.key]}
                onChange={() => handleTogglePermission(perm.key)}
                className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <div>
                <div className="text-xs font-semibold text-slate-900">{perm.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{perm.desc}</div>
              </div>
            </label>
          ))}
        </div>

        {/* Staff List + Create New Staff */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-100">
          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              Registered Staff / Cashier Logins ({database.staffAccounts.length})
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {database.staffAccounts.map((st) => (
                <div
                  key={st.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 bg-white text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      {st.displayName}{' '}
                      <span
                        className={
                          st.active ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'
                        }
                      >
                        · {st.active ? 'Active' : 'Deactivated'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      Username: {st.username} · PIN: {st.pinCode}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleStaffActive(st.id)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer"
                    >
                      {st.active ? 'Disable' : 'Enable'}
                    </button>
                    {database.staffAccounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteStaffAccount(st.id)}
                        aria-label={`Delete ${st.username}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleAddStaff}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <UserPlus className="w-3.5 h-3.5 text-teal-700" />
              Add Staff Cashier Account
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={staffDisplayName}
                onChange={(e) => setStaffDisplayName(e.target.value)}
                placeholder="e.g. Rahul Counter 2"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={staffUsername}
                  onChange={(e) => setStaffUsername(e.target.value)}
                  placeholder="e.g. rahul"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  PIN / Password
                </label>
                <input
                  type="text"
                  value={staffPin}
                  onChange={(e) => setStaffPin(e.target.value)}
                  placeholder="e.g. 5678"
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
            </div>
            {staffError && <div className="text-[11px] text-red-600">{staffError}</div>}
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              Create Staff Account
            </button>
          </form>
        </div>
      </div>

      {/* Full Database Backup & Restore (JSON Export / Import) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Database Backup &amp; Restore (JSON)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Export all shop records (products, invoices, purchases, expenses, and owner shop profiles) to a portable JSON file, or restore from a previous backup.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleExportDatabase}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup (.json)
            </button>

            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleSelectBackupFile}
              className="hidden"
              id="database-import-json"
            />
            <label
              htmlFor="database-import-json"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Backup (.json)
            </label>
          </div>
        </div>

        {/* Current Store Record Counts */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <div className="text-slate-500">Products</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {database.products.length}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <div className="text-slate-500">Sales Invoices</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {database.sales.length}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <div className="text-slate-500">Purchases</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {database.purchases.length}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <div className="text-slate-500">Expenses</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {database.expenses.length}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            <div className="text-slate-500">Shop Profiles</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {database.settings.shopProfiles.length}
            </div>
          </div>
        </div>

        {importError && (
          <div
            role="alert"
            className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
          >
            {importError}
          </div>
        )}

        {importSuccess && (
          <div
            role="status"
            className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex items-center gap-2"
          >
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{importSuccess}</span>
          </div>
        )}

        {pendingImport && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-amber-900 space-y-1">
              <div className="font-bold">
                Ready to restore backup: <span className="font-mono">{pendingImport.fileName}</span>
              </div>
              <div>
                Contains{' '}
                <strong className="font-mono">{pendingImport.summary.products}</strong> products,{' '}
                <strong className="font-mono">{pendingImport.summary.sales}</strong> invoices,{' '}
                <strong className="font-mono">{pendingImport.summary.purchases}</strong> purchases,{' '}
                <strong className="font-mono">{pendingImport.summary.expenses}</strong> expenses, and{' '}
                <strong className="font-mono">{pendingImport.summary.profiles}</strong> shop profiles.
                Restoring will replace current browser data.
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmImport}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                Confirm Restore
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Data Management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Reset Sample Demo Data</h2>
          <p className="text-xs text-slate-500 mt-1">
            Restore pre-loaded products, invoices, expenses, and purchase logs in local storage.
          </p>
        </div>

        {confirmReset ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onResetDemoData();
                setConfirmReset(false);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
            >
              Confirm Reset
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Demo Data
          </button>
        )}
      </div>
    </div>
  );
};
