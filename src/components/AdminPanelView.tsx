import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Calendar,
  Check,
  ExternalLink,
  FileDown,
  Keyboard,
  MapPin,
  Phone,
  Plus,
  Save,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { BengaliSoftKeyboard } from './BengaliSoftKeyboard';
import {
  BengaliModeToggle,
  BengaliPhoneticSuggestions,
} from './BengaliPhoneticHelper';
import { convertCompletedLatinWords } from '../utils/bengaliTransliteration';
import type { TranslationStrings } from '../i18n/translations';
import {
  subscribeAdminAllEntries,
  subscribeAdminAllSheets,
  subscribeAdminAllUsers,
  subscribeAdminAllWorkers,
} from '../services/firestoreLedger';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import type {
  Language,
  LedgerEntry,
  PaymentRecord,
  TallySheetDoc,
  UserAccountDoc,
  WorkerProfileDoc,
} from '../types/ledger';
import {
  formatCleanNumber,
  formatMonthKeyLabel,
  formatSheetDateParts,
  getTodayIsoDate,
  normalizeWorkerKey,
  toCalculatedEntries,
} from '../utils/ledger';
import { computePaidEntryIds } from '../utils/paidEntriesTracker';
import { exportAllSheetsPdf, exportDailyTallyPdf } from '../utils/pdfReport';

interface WorkerContactRow {
  workerKey: string;
  name: string;
  phone: string;
  address: string;
  roleNote: string;
  lastSheetDate: string;
  entryCount: number;
}

interface WorkerContactDraft {
  name: string;
  phone: string;
  address: string;
}

interface AdminPanelViewProps {
  user: User | null;
  isAdmin: boolean;
  offlineMode: boolean;
  lang: Language;
  localSheets: TallySheetDoc[];
  localWorkers: WorkerProfileDoc[];
  localEntries: LedgerEntry[];
  localPayments?: PaymentRecord[];
  onOpenLocalSheet: (sheetId: string) => void;
  onSaveWorkerBiodata?: (params: {
    workerKey: string;
    name: string;
    phone: string;
    address: string;
    roleNote: string;
    lastSheetDate: string;
  }) => Promise<void>;
  onOpenWorkerProfile?: (workerKey: string) => void;
  t: TranslationStrings;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  user,
  isAdmin,
  offlineMode,
  lang,
  localSheets,
  localWorkers,
  localEntries,
  localPayments = [],
  onOpenLocalSheet,
  onSaveWorkerBiodata,
  onOpenWorkerProfile,
  t,
}) => {
  const [globalSheets, setGlobalSheets] = useState<TallySheetDoc[]>([]);
  const [globalWorkers, setGlobalWorkers] = useState<WorkerProfileDoc[]>([]);
  const [globalEntries, setGlobalEntries] = useState<LedgerEntry[]>([]);
  const [globalUsers, setGlobalUsers] = useState<UserAccountDoc[]>([]);

  const [ownerFilter, setOwnerFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [contactSearch, setContactSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, WorkerContactDraft>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [addingWorker, setAddingWorker] = useState(false);
  const [bnTarget, setBnTarget] = useState<'name' | 'address' | null>(null);
  const [bnPhonetic, setBnPhonetic] = useState(true);
  const newNameRef = React.useRef<HTMLInputElement>(null);
  const newPhoneRef = React.useRef<HTMLInputElement>(null);
  const newAddressRef = React.useRef<HTMLInputElement>(null);
  const rowInputRefs = React.useRef<
    Record<string, { name?: HTMLInputElement | null; phone?: HTMLInputElement | null; address?: HTMLInputElement | null }>
  >({});

  const { generateAndOpenPdf, isGenerating } = usePdfViewer();

  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!uid || !isAdmin || offlineMode) return;
    const unsubSheets = subscribeAdminAllSheets(setGlobalSheets);
    const unsubWorkers = subscribeAdminAllWorkers(setGlobalWorkers);
    const unsubEntries = subscribeAdminAllEntries(setGlobalEntries);
    const unsubUsers = subscribeAdminAllUsers(setGlobalUsers);
    return () => {
      unsubSheets();
      unsubWorkers();
      unsubEntries();
      unsubUsers();
    };
  }, [uid, isAdmin, offlineMode]);

  const effectiveUsers = useMemo<UserAccountDoc[]>(() => {
    if (user && isAdmin && !offlineMode) return globalUsers;
    return [
      {
        uid: user?.uid || 'local-offline-user',
        email: user?.email || (lang === 'bn' ? 'লোকাল ডিভাইস' : 'Local Device'),
        displayName: user?.displayName || t.offlineModeBadge,
        defaultRate: 350,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      },
    ];
  }, [user, isAdmin, offlineMode, globalUsers, lang, t.offlineModeBadge]);

  const effectiveSheets = user && isAdmin && !offlineMode ? globalSheets : localSheets;
  const effectiveWorkers = user && isAdmin && !offlineMode ? globalWorkers : localWorkers;
  const effectiveEntries = user && isAdmin && !offlineMode ? globalEntries : localEntries;

  const contactRows = useMemo<WorkerContactRow[]>(() => {
    const map = new Map<string, WorkerContactRow>();
    for (const w of effectiveWorkers) {
      const key = normalizeWorkerKey(w.workerKey || w.name);
      if (!key) continue;
      map.set(key, {
        workerKey: key,
        name: w.name,
        phone: w.phone || '',
        address: w.address || '',
        roleNote: w.roleNote || '',
        lastSheetDate: w.lastSheetDate || getTodayIsoDate(),
        entryCount: 0,
      });
    }
    for (const e of effectiveEntries) {
      const key = normalizeWorkerKey(e.workerKey || e.name);
      if (!key) continue;
      const existing = map.get(key);
      if (existing) {
        existing.entryCount += 1;
        if (e.sheetDate && e.sheetDate > existing.lastSheetDate) {
          existing.lastSheetDate = e.sheetDate;
        }
      } else {
        map.set(key, {
          workerKey: key,
          name: e.name,
          phone: '',
          address: '',
          roleNote: '',
          lastSheetDate: e.sheetDate || getTodayIsoDate(),
          entryCount: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, lang === 'bn' ? 'bn' : 'en')
    );
  }, [effectiveWorkers, effectiveEntries, lang]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contactRows;
    return contactRows.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        row.phone.toLowerCase().includes(q) ||
        row.address.toLowerCase().includes(q)
    );
  }, [contactRows, contactSearch]);

  const getDraft = (row: WorkerContactRow): WorkerContactDraft =>
    drafts[row.workerKey] ?? {
      name: row.name,
      phone: row.phone,
      address: row.address,
    };

  const updateDraftField = (
    row: WorkerContactRow,
    field: keyof WorkerContactDraft,
    value: string
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [row.workerKey]: {
        ...(prev[row.workerKey] ?? {
          name: row.name,
          phone: row.phone,
          address: row.address,
        }),
        [field]: value,
      },
    }));
  };

  const isRowDirty = (row: WorkerContactRow): boolean => {
    const d = drafts[row.workerKey];
    if (!d) return false;
    return (
      d.name.trim() !== row.name.trim() ||
      d.phone.trim() !== row.phone.trim() ||
      d.address.trim() !== row.address.trim()
    );
  };

  const handleSaveRow = async (row: WorkerContactRow) => {
    if (!onSaveWorkerBiodata) return;
    const d = getDraft(row);
    const liveRefs = rowInputRefs.current[row.workerKey];
    const cleanName = (liveRefs?.name?.value ?? d.name).trim() || row.name;
    const cleanPhone = (liveRefs?.phone?.value ?? d.phone).trim();
    const cleanAddress = (liveRefs?.address?.value ?? d.address).trim();
    setSavingKey(row.workerKey);
    try {
      await onSaveWorkerBiodata({
        workerKey: row.workerKey,
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        roleNote: row.roleNote,
        lastSheetDate: row.lastSheetDate || getTodayIsoDate(),
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[row.workerKey];
        return next;
      });
      setSavedKey(row.workerKey);
      window.setTimeout(() => {
        setSavedKey((prev) => (prev === row.workerKey ? null : prev));
      }, 2000);
    } finally {
      setSavingKey(null);
    }
  };

  const handleAddNewWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveWorkerBiodata) return;
    const cleanName = (newNameRef.current?.value ?? newName).trim();
    const cleanPhone = (newPhoneRef.current?.value ?? newPhone).trim();
    const cleanAddress = (newAddressRef.current?.value ?? newAddress).trim();
    if (!cleanName) return;
    const key = normalizeWorkerKey(cleanName);
    const existing = contactRows.find((r) => r.workerKey === key);
    setAddingWorker(true);
    try {
      await onSaveWorkerBiodata({
        workerKey: key,
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        roleNote: existing?.roleNote || '',
        lastSheetDate: existing?.lastSheetDate || getTodayIsoDate(),
      });
      setNewName('');
      setNewPhone('');
      setNewAddress('');
      setShowAddForm(false);
      setSavedKey(key);
      window.setTimeout(() => {
        setSavedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } finally {
      setAddingWorker(false);
    }
  };

  const ownerLabelByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of effectiveUsers) {
      map.set(u.uid, u.email || u.displayName || u.uid.slice(0, 10));
    }
    return map;
  }, [effectiveUsers]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const s of effectiveSheets) {
      if (s.sheetDate.length >= 7) set.add(s.sheetDate.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [effectiveSheets]);

  const filteredSheets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return effectiveSheets.filter((s) => {
      if (ownerFilter !== 'all' && s.ownerId !== ownerFilter) return false;
      if (monthFilter !== 'all' && !s.sheetDate.startsWith(monthFilter)) return false;
      if (!q) return true;
      const ownerLabel = (ownerLabelByUid.get(s.ownerId) || '').toLowerCase();
      return (
        s.title.toLowerCase().includes(q) ||
        s.sheetDate.includes(q) ||
        ownerLabel.includes(q)
      );
    });
  }, [effectiveSheets, ownerFilter, monthFilter, searchQuery, ownerLabelByUid]);

  const paidEntryIds = useMemo(
    () => computePaidEntryIds(effectiveEntries, localPayments),
    [effectiveEntries, localPayments]
  );

  const paidSheetIds = useMemo(() => {
    const result = new Set<string>();
    const entriesBySheet = new Map<string, LedgerEntry[]>();
    for (const e of effectiveEntries) {
      const list = entriesBySheet.get(e.sheetId) || [];
      list.push(e);
      entriesBySheet.set(e.sheetId, list);
    }
    for (const s of effectiveSheets) {
      const sEntries = entriesBySheet.get(s.id) || [];
      if (sEntries.length > 0 && sEntries.every((e) => paidEntryIds.has(e.id))) {
        result.add(s.id);
      }
    }
    return result;
  }, [effectiveSheets, effectiveEntries, paidEntryIds]);

  const totalBricks = filteredSheets.reduce((sum, s) => sum + s.totalBricks, 0);
  const totalAmount = filteredSheets.reduce((sum, s) => sum + s.totalAmount, 0);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.adminPanelTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {t.sheetsCount(filteredSheets.length)} · {t.workersCount(contactRows.length)} ·{' '}
              {t.entriesCount(effectiveEntries.length)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (filteredSheets.length === 0) return;
              void generateAndOpenPdf(() => exportAllSheetsPdf(filteredSheets, lang, paidSheetIds));
            }}
            disabled={filteredSheets.length === 0 || isGenerating}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-4 h-4" aria-hidden="true" />
            <span>{isGenerating ? t.pdfGenerating : t.downloadAllSheetsPdf}</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.savedSheetsTitle}</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {filteredSheets.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.navProfiles}</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {contactRows.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.totalBricksLabel}</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCleanNumber(totalBricks)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t.totalAmountLabel}</div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
              {formatCleanNumber(totalAmount)} {t.currencyShort}
            </div>
          </div>
        </div>
      </div>

      {/* Worker Contacts Directory (Name, Phone, Address) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 transition-colors">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'bn'
                ? 'শ্রমিক তালিকা (নাম, ফোন নম্বর ও বাসা)'
                : 'Worker Contacts (Name, Phone & Address)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {lang === 'bn'
                ? 'সেভ করা সব নাম এখানে লিস্ট হবে। ফোন নম্বর একবার সেভ করলে পেমেন্ট করার সময় অটো বসে যাবে।'
                : 'All saved names appear here. Once saved, phone numbers autofill during payment.'}
            </p>
          </div>

          {onSaveWorkerBiodata && (
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="min-h-[38px] px-3.5 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-500 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {showAddForm ? (
                <>
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'বন্ধ করুন' : 'Close'}</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'নতুন শ্রমিক যোগ করুন' : 'Add Worker'}</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Add New Worker Inline Form */}
        {showAddForm && onSaveWorkerBiodata && (
          <form
            onSubmit={handleAddNewWorker}
            className="rounded-xl border border-orange-200 dark:border-orange-900/60 bg-orange-50/50 dark:bg-orange-950/20 p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-orange-800 dark:text-orange-300">
                {lang === 'bn' ? 'নতুন শ্রমিকের তথ্য দিন' : 'New Worker Details'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <BengaliModeToggle
                  enabled={bnPhonetic}
                  onToggle={() => setBnPhonetic((prev) => !prev)}
                  compact
                />
                <button
                  type="button"
                  onClick={() => setBnTarget((prev) => (prev === 'name' ? null : 'name'))}
                  className={`h-7 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                    bnTarget === 'name'
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Keyboard className="w-3 h-3" aria-hidden="true" />
                  <span>নাম (বাংলা)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBnTarget((prev) => (prev === 'address' ? null : 'address'))}
                  className={`h-7 px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                    bnTarget === 'address'
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Keyboard className="w-3 h-3" aria-hidden="true" />
                  <span>বাসা (বাংলা)</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                  <UserIcon className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'নাম' : 'Name'}</span>
                </label>
                <input
                  ref={newNameRef}
                  type="text"
                  inputMode="text"
                  enterKeyHint="next"
                  value={newName}
                  onInput={(e) => {
                    const v = e.currentTarget.value;
                    setNewName(bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                  }}
                  onCompositionEnd={(e) => setNewName(e.currentTarget.value)}
                  onPaste={() => window.setTimeout(() => setNewName(newNameRef.current?.value ?? ''), 0)}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={lang === 'bn' ? 'শ্রমিকের নাম লিখুন' : 'Worker name'}
                  required
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <BengaliPhoneticSuggestions
                  value={newName}
                  enabled={bnPhonetic}
                  onApply={setNewName}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'ফোন নম্বর' : 'Phone Number'}</span>
                </label>
                <input
                  ref={newPhoneRef}
                  type="tel"
                  inputMode="tel"
                  value={newPhone}
                  onInput={(e) => setNewPhone(e.currentTarget.value)}
                  onCompositionEnd={(e) => setNewPhone(e.currentTarget.value)}
                  onPaste={() => window.setTimeout(() => setNewPhone(newPhoneRef.current?.value ?? ''), 0)}
                  onBlur={(e) => setNewPhone(e.currentTarget.value)}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder={lang === 'bn' ? '01XXXXXXXXX' : 'Phone number'}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'বাসা / ঠিকানা' : 'Home / Address'}</span>
                </label>
                <input
                  ref={newAddressRef}
                  type="text"
                  inputMode="text"
                  enterKeyHint="done"
                  value={newAddress}
                  onInput={(e) => {
                    const v = e.currentTarget.value;
                    setNewAddress(bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                  }}
                  onCompositionEnd={(e) => setNewAddress(e.currentTarget.value)}
                  onPaste={() => window.setTimeout(() => setNewAddress(newAddressRef.current?.value ?? ''), 0)}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder={lang === 'bn' ? 'গ্রাম / বাসার ঠিকানা' : 'Address / Village'}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
                <BengaliPhoneticSuggestions
                  value={newAddress}
                  enabled={bnPhonetic}
                  onApply={setNewAddress}
                />
              </div>
            </div>
            {bnTarget && (
              <BengaliSoftKeyboard
                onInsert={(ch) => {
                  if (bnTarget === 'name') {
                    setNewName((prev) => `${prev}${ch}`);
                  } else {
                    setNewAddress((prev) => `${prev}${ch}`);
                  }
                }}
                onBackspace={() => {
                  if (bnTarget === 'name') {
                    setNewName((prev) => Array.from(prev).slice(0, -1).join(''));
                  } else {
                    setNewAddress((prev) => Array.from(prev).slice(0, -1).join(''));
                  }
                }}
                onClose={() => setBnTarget(null)}
              />
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={addingWorker || !newName.trim()}
                className="min-h-[38px] px-4 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {addingWorker
                    ? lang === 'bn'
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : lang === 'bn'
                    ? 'সেভ করুন'
                    : 'Save'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Contact Search */}
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'নাম, ফোন নম্বর বা ঠিকানা দিয়ে খুঁজুন...'
                : 'Search by name, phone, or address...'
            }
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Contact List Rows */}
        {filteredContacts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {lang === 'bn'
              ? 'এখনো কোনো শ্রমিকের নাম পাওয়া যায়নি। হিসাব যোগ করুন বা "নতুন শ্রমিক যোগ করুন" বাটনে ক্লিক করুন।'
              : 'No workers found yet. Add an entry or click "Add Worker".'}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredContacts.map((row) => {
              const draft = getDraft(row);
              const dirty = isRowDirty(row);
              const isSaving = savingKey === row.workerKey;
              const isSaved = savedKey === row.workerKey;

              return (
                <div
                  key={row.workerKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 text-xs font-bold flex items-center justify-center shrink-0">
                        {(row.name || '?').slice(0, 1).toUpperCase()}
                      </div>
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {row.name}
                      </span>
                      {row.entryCount > 0 && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                          · {t.entriesCount(row.entryCount)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onOpenWorkerProfile && (
                        <button
                          type="button"
                          onClick={() => onOpenWorkerProfile(row.workerKey)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          <span>{lang === 'bn' ? 'প্রোফাইল' : 'Profile'}</span>
                        </button>
                      )}

                      {onSaveWorkerBiodata && (
                        <button
                          type="button"
                          onClick={() => void handleSaveRow(row)}
                          disabled={isSaving || (!dirty && !isSaved)}
                          className={`h-8 px-3 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            isSaved
                              ? 'bg-emerald-600 text-white'
                              : dirty
                              ? 'bg-slate-900 dark:bg-orange-600 text-white hover:bg-slate-800 dark:hover:bg-orange-500'
                              : 'bg-slate-200/70 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-default'
                          }`}
                        >
                          {isSaved ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{lang === 'bn' ? 'সেভ হয়েছে' : 'Saved'}</span>
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {isSaving
                                  ? lang === 'bn'
                                    ? 'সেভ...'
                                    : 'Saving...'
                                  : lang === 'bn'
                                  ? 'সেভ'
                                  : 'Save'}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Three Boxes: Name, Phone Number, Address */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <UserIcon className="w-3 h-3" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'নাম' : 'Name'}</span>
                      </label>
                      <input
                        ref={(el) => {
                          rowInputRefs.current[row.workerKey] = {
                            ...rowInputRefs.current[row.workerKey],
                            name: el,
                          };
                        }}
                        type="text"
                        inputMode="text"
                        value={draft.name}
                        onInput={(e) => {
                          const v = e.currentTarget.value;
                          updateDraftField(
                            row,
                            'name',
                            bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v
                          );
                        }}
                        onCompositionEnd={(e) => updateDraftField(row, 'name', e.currentTarget.value)}
                        onPaste={() =>
                          window.setTimeout(() => {
                            const val = rowInputRefs.current[row.workerKey]?.name?.value;
                            if (typeof val === 'string') updateDraftField(row, 'name', val);
                          }, 0)
                        }
                        onChange={(e) => updateDraftField(row, 'name', e.target.value)}
                        readOnly={!onSaveWorkerBiodata}
                        placeholder={lang === 'bn' ? 'নাম লিখুন' : 'Name'}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Phone className="w-3 h-3" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'ফোন নম্বর' : 'Phone Number'}</span>
                      </label>
                      <input
                        ref={(el) => {
                          rowInputRefs.current[row.workerKey] = {
                            ...rowInputRefs.current[row.workerKey],
                            phone: el,
                          };
                        }}
                        type="tel"
                        inputMode="tel"
                        value={draft.phone}
                        onInput={(e) => updateDraftField(row, 'phone', e.currentTarget.value)}
                        onCompositionEnd={(e) => updateDraftField(row, 'phone', e.currentTarget.value)}
                        onPaste={() =>
                          window.setTimeout(() => {
                            const val = rowInputRefs.current[row.workerKey]?.phone?.value;
                            if (typeof val === 'string') updateDraftField(row, 'phone', val);
                          }, 0)
                        }
                        onBlur={(e) => updateDraftField(row, 'phone', e.currentTarget.value)}
                        onChange={(e) => updateDraftField(row, 'phone', e.target.value)}
                        readOnly={!onSaveWorkerBiodata}
                        placeholder={lang === 'bn' ? 'ফোন নম্বর লিখুন' : '01XXXXXXXXX'}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'বাসা কোথায় / ঠিকানা' : 'Home / Address'}</span>
                      </label>
                      <input
                        ref={(el) => {
                          rowInputRefs.current[row.workerKey] = {
                            ...rowInputRefs.current[row.workerKey],
                            address: el,
                          };
                        }}
                        type="text"
                        inputMode="text"
                        value={draft.address}
                        onInput={(e) => {
                          const v = e.currentTarget.value;
                          updateDraftField(
                            row,
                            'address',
                            bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v
                          );
                        }}
                        onCompositionEnd={(e) => updateDraftField(row, 'address', e.currentTarget.value)}
                        onPaste={() =>
                          window.setTimeout(() => {
                            const val = rowInputRefs.current[row.workerKey]?.address?.value;
                            if (typeof val === 'string') updateDraftField(row, 'address', val);
                          }, 0)
                        }
                        onChange={(e) => updateDraftField(row, 'address', e.target.value)}
                        readOnly={!onSaveWorkerBiodata}
                        placeholder={lang === 'bn' ? 'বাসা / গ্রামের নাম' : 'Village / Address'}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sheet Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 transition-colors">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {t.savedSheetsTitle}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label={t.monthLabel}
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            <option value="all">{t.allParties} ({t.monthLabel})</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthKeyLabel(m, lang)}
              </option>
            ))}
          </select>

          {effectiveUsers.length > 1 && (
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              aria-label="Owner filter"
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              <option value="all">{t.allParties}</option>
              {effectiveUsers.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.email || u.displayName}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Date-by-Date Divided Sheets */}
      <div className="space-y-3">
        {filteredSheets.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.noSheetsYet}
          </div>
        ) : (
          Array.from(
            filteredSheets.reduce((map, s) => {
              const existing = map.get(s.sheetDate) || {
                dateIso: s.sheetDate,
                sheets: [] as TallySheetDoc[],
                totalBricks: 0,
                totalAmount: 0,
              };
              existing.sheets.push(s);
              existing.totalBricks = Math.round((existing.totalBricks + s.totalBricks) * 1000) / 1000;
              existing.totalAmount = Math.round((existing.totalAmount + s.totalAmount) * 100) / 100;
              map.set(s.sheetDate, existing);
              return map;
            }, new Map<string, { dateIso: string; sheets: TallySheetDoc[]; totalBricks: number; totalAmount: number }>())
              .values()
          )
            .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
            .map((group) => {
              const parts = formatSheetDateParts(group.dateIso, lang);
              return (
                <div
                  key={group.dateIso}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
                >
                  <div className="px-4 sm:px-5 py-3 bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {parts.isoDate} · {parts.weekday}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        ({t.sheetsCount(group.sheets.length)})
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-xs sm:text-sm font-bold flex items-center gap-3 shrink-0">
                      <span className="text-slate-700 dark:text-slate-300">
                        {formatCleanNumber(group.totalBricks)} {t.bricksUnit}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {formatCleanNumber(group.totalAmount)} {t.currencyShort}
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                        {group.sheets.map((s) => (
                          <tr
                            key={s.id}
                            onClick={() => {
                              if (s.ownerId === (user?.uid || 'local-offline-user')) {
                                onOpenLocalSheet(s.id);
                              }
                            }}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                          >
                            <td className="py-3 pl-4 pr-2 font-semibold text-slate-900 dark:text-slate-100">
                              <div>{s.title}</div>
                              {effectiveUsers.length > 1 && (
                                <div className="text-[11px] font-normal text-slate-400">
                                  {ownerLabelByUid.get(s.ownerId) || s.ownerId.slice(0, 8)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {t.entriesCount(s.entryCount)}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {formatCleanNumber(s.totalBricks)} {t.bricksUnit}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              {formatCleanNumber(s.totalAmount)} {t.currencyShort}
                            </td>
                            <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap w-24">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const sEntries = toCalculatedEntries(
                                    effectiveEntries.filter((entry) => entry.sheetId === s.id),
                                    s.ratePerThousand
                                  );
                                  void generateAndOpenPdf(() =>
                                    sEntries.length > 0
                                      ? exportDailyTallyPdf({
                                          entries: sEntries,
                                          sheetTitle: s.title || s.sheetDate,
                                          sheetDate: s.sheetDate,
                                          ratePerThousand: s.ratePerThousand,
                                          paidEntryIds,
                                          lang,
                                        })
                                      : exportAllSheetsPdf([s], lang, paidSheetIds)
                                  );
                                }}
                                disabled={isGenerating}
                                aria-label={t.downloadSheetPdf}
                                title={t.downloadSheetPdf}
                                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t.exportPdf}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })
        )}
      </div>
    </div>
  );
};
