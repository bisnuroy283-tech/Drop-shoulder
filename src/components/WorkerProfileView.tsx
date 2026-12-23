import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  MessageSquare,
  Pencil,
  Trash2,
  Wallet,
} from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import { saveBlobToDevice } from '../utils/nativeFileDownload';
import { BengaliSoftKeyboard } from './BengaliSoftKeyboard';
import {
  BengaliModeToggle,
  BengaliPhoneticSuggestions,
} from './BengaliPhoneticHelper';
import { convertCompletedLatinWords } from '../utils/bengaliTransliteration';
import type { TranslationStrings } from '../i18n/translations';
import type {
  Language,
  LedgerEntry,
  PaymentRecord,
  TallySheetDoc,
  WorkerPeriodFilter,
  WorkerProfileDoc,
} from '../types/ledger';
import {
  buildWorkerCsvContent,
  formatCleanNumber,
  formatMonthKeyLabel,
  formatSheetDateParts,
  formatWorkerPlainTextFile,
  getTodayIsoDate,
  shiftIsoDate,
  summarizeWorkerByMonth,
  toCalculatedEntries,
} from '../utils/ledger';
import {
  buildPaymentReceiptText,
  entriesToReceiptWorkItems,
  formatPaymentMethodLabel,
} from '../utils/paymentNotifications';
import { getPaidEntryIdsForPayment } from '../utils/paidEntriesTracker';
import { sendTextBeeSms } from '../services/textbeePublisher';
import {
  getSentSmsIdSet,
  hasSmsBeenSentForId,
  markSmsSentForId,
  releaseSmsLock,
  subscribeSmsSentRegistry,
  tryAcquireSmsLock,
} from '../utils/smsSentTracker';
import {
  exportPaymentReceiptPdf,
  exportWorkerProfilePdf,
} from '../utils/pdfReport';

interface WorkerProfileViewProps {
  workerKey: string;
  workerProfile: WorkerProfileDoc | null;
  workerEntries: LedgerEntry[];
  workerPayments: PaymentRecord[];
  sheets: TallySheetDoc[];
  paidEntryIds?: Set<string>;
  lang: Language;
  onBackToDirectory: () => void;
  onOpenSheet: (sheetId: string) => void;
  onOpenPaymentModal: () => void;
  onDeletePayment: (paymentId: string) => Promise<void>;
  onDeleteEntry?: (
    sheetId: string,
    entryId: string,
    ratePerThousand: number
  ) => Promise<void>;
  onDeleteWorker?: (workerKey: string) => Promise<void>;
  onSaveBiodata: (params: {
    workerKey: string;
    name: string;
    phone: string;
    address: string;
    roleNote: string;
    lastSheetDate: string;
  }) => Promise<void>;
  t: TranslationStrings;
}

export const WorkerProfileView: React.FC<WorkerProfileViewProps> = ({
  workerKey,
  workerProfile,
  workerEntries,
  workerPayments,
  sheets,
  paidEntryIds,
  lang,
  onBackToDirectory,
  onOpenSheet,
  onOpenPaymentModal,
  onDeletePayment,
  onDeleteEntry,
  onDeleteWorker,
  onSaveBiodata,
  t,
}) => {
  const { generateAndOpenPdf } = usePdfViewer();
  const displayName =
    workerProfile?.name || workerEntries[0]?.name || workerPayments[0]?.workerName || workerKey;

  const [editingBio, setEditingBio] = useState(false);
  const [bioName, setBioName] = useState(displayName);
  const [bioPhone, setBioPhone] = useState(workerProfile?.phone || '');
  const [bioAddress, setBioAddress] = useState(workerProfile?.address || '');
  const [bioRole, setBioRole] = useState(workerProfile?.roleNote || '');
  const [bioSaving, setBioSaving] = useState(false);
  const [bioBnPhonetic, setBioBnPhonetic] = useState(lang === 'bn');
  const [bioKbTarget, setBioKbTarget] = useState<'name' | 'address' | 'role' | null>(null);
  const bioNameRef = React.useRef<HTMLInputElement>(null);
  const bioPhoneRef = React.useRef<HTMLInputElement>(null);
  const bioAddressRef = React.useRef<HTMLInputElement>(null);
  const bioRoleRef = React.useRef<HTMLInputElement>(null);

  const [period, setPeriod] = useState<WorkerPeriodFilter>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getTodayIsoDate().slice(0, 7)
  );
  const [copied, setCopied] = useState(false);
  const [confirmDeleteWorker, setConfirmDeleteWorker] = useState(false);
  const [deletingWorker, setDeletingWorker] = useState(false);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  const calculatedAll = useMemo(() => {
    const calc = toCalculatedEntries(workerEntries);
    return calc.sort(
      (a, b) => b.sheetDate.localeCompare(a.sheetDate) || b.createdAt - a.createdAt
    );
  }, [workerEntries]);

  const monthlySummaries = useMemo(
    () => summarizeWorkerByMonth(calculatedAll, lang),
    [calculatedAll, lang]
  );

  const availableMonths = useMemo(
    () => monthlySummaries.map((m) => m.monthKey),
    [monthlySummaries]
  );

  const activeMonth = availableMonths.includes(selectedMonth)
    ? selectedMonth
    : availableMonths[0] || getTodayIsoDate().slice(0, 7);

  const filteredEntries = useMemo(() => {
    if (period === 'all') return calculatedAll;
    if (period === 'week') {
      const cutoff = shiftIsoDate(getTodayIsoDate(), -6);
      return calculatedAll.filter((e) => e.sheetDate >= cutoff);
    }
    return calculatedAll.filter((e) => e.sheetDate.startsWith(activeMonth));
  }, [calculatedAll, period, activeMonth]);

  const entriesByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        dateIso: string;
        entries: typeof filteredEntries;
        totalBricks: number;
        totalAmount: number;
      }
    >();
    for (const entry of filteredEntries) {
      const existing = map.get(entry.sheetDate);
      if (existing) {
        existing.entries.push(entry);
        existing.totalBricks = Math.round((existing.totalBricks + entry.totalBricks) * 1000) / 1000;
        existing.totalAmount = Math.round((existing.totalAmount + entry.totalAmount) * 100) / 100;
      } else {
        map.set(entry.sheetDate, {
          dateIso: entry.sheetDate,
          entries: [entry],
          totalBricks: entry.totalBricks,
          totalAmount: entry.totalAmount,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [filteredEntries]);

  const paymentsByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        dateIso: string;
        payments: PaymentRecord[];
        totalAmount: number;
      }
    >();
    for (const p of workerPayments) {
      const dateKey = p.paymentDate || '—';
      const existing = map.get(dateKey);
      if (existing) {
        existing.payments.push(p);
        existing.totalAmount = Math.round((existing.totalAmount + p.amount) * 100) / 100;
      } else {
        map.set(dateKey, {
          dateIso: dateKey,
          payments: [p],
          totalAmount: p.amount,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [workerPayments]);

  const totalBricks = filteredEntries.reduce((sum, e) => sum + e.totalBricks, 0);
  const totalAmount = filteredEntries.reduce((sum, e) => sum + e.totalAmount, 0);
  const lifetimeEarned = useMemo(
    () =>
      Math.round(
        calculatedAll.reduce((sum, e) => sum + e.totalAmount, 0) * 100
      ) / 100,
    [calculatedAll]
  );
  const lifetimePaid = useMemo(
    () =>
      Math.round(
        workerPayments.reduce((sum, p) => sum + p.amount, 0) * 100
      ) / 100,
    [workerPayments]
  );
  const remainingDue = Math.round((lifetimeEarned - lifetimePaid) * 100) / 100;
  const [smsSendingId, setSmsSendingId] = useState<string | null>(null);
  const [sentSmsIds, setSentSmsIds] = useState<Set<string>>(() => getSentSmsIdSet());
  const [smsFeedbackById, setSmsFeedbackById] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  useEffect(() => {
    return subscribeSmsSentRegistry(() => setSentSmsIds(getSentSmsIdSet()));
  }, []);
  const sheetTitleById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of sheets) {
      map[s.id] = s.title;
    }
    return map;
  }, [sheets]);
  const allReceiptWorkItems = useMemo(
    () => entriesToReceiptWorkItems(calculatedAll, sheetTitleById, t.sheetTitle),
    [calculatedAll, sheetTitleById, t.sheetTitle]
  );
  const lifetimeDays = new Set(calculatedAll.map((e) => e.sheetDate)).size;
  const lastDate =
    calculatedAll[0]?.sheetDate || workerProfile?.lastSheetDate || '';

  const periodLabel =
    period === 'all'
      ? t.periodAll
      : period === 'week'
      ? t.periodWeek
      : formatMonthKeyLabel(activeMonth, lang);

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bioSaving) return;
    setBioSaving(true);
    try {
      const liveName = (bioNameRef.current?.value ?? bioName).trim() || displayName;
      const livePhone = (bioPhoneRef.current?.value ?? bioPhone).trim();
      const liveAddress = (bioAddressRef.current?.value ?? bioAddress).trim();
      const liveRole = (bioRoleRef.current?.value ?? bioRole).trim();
      await onSaveBiodata({
        workerKey,
        name: liveName,
        phone: livePhone,
        address: liveAddress,
        roleNote: liveRole,
        lastSheetDate: lastDate || getTodayIsoDate(),
      });
      setEditingBio(false);
    } finally {
      setBioSaving(false);
    }
  };

  const handleCopy = async () => {
    if (filteredEntries.length === 0) return;
    const text = formatWorkerPlainTextFile(displayName, periodLabel, filteredEntries, lang);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleCsv = () => {
    if (filteredEntries.length === 0) return;
    const csv = buildWorkerCsvContent(
      displayName,
      periodLabel,
      filteredEntries,
      workerProfile?.phone,
      workerProfile?.address,
      workerProfile?.roleNote
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const fileName = `worker-${workerKey.replace(/[^a-z0-9]/gi, '-')}.csv`;
    void saveBlobToDevice(blob, fileName, 'text/csv');
  };

  const handlePdf = () => {
    if (filteredEntries.length === 0) return;
    void generateAndOpenPdf(() =>
      exportWorkerProfilePdf({
        workerName: displayName,
        profile: workerProfile,
        periodLabel,
        entries: filteredEntries,
        payments: workerPayments,
        sheetTitleById,
        paidEntryIds,
        lifetimeEarned,
        lifetimePaid,
        lang,
      })
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Back */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToDirectory}
            className="no-print min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{t.backToAllProfiles}</span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={filteredEntries.length === 0}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t.copied : t.copyText}</span>
            </button>
            <button
              type="button"
              onClick={handleCsv}
              disabled={filteredEntries.length === 0}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.exportCsv}</span>
            </button>
            <button
              type="button"
              onClick={handlePdf}
              disabled={filteredEntries.length === 0}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{t.downloadMonthlyPdf}</span>
            </button>
            <button
              type="button"
              onClick={onOpenPaymentModal}
              className="no-print min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.makePaymentAction}</span>
            </button>
            {onDeleteWorker && (
              <button
                type="button"
                onClick={() => setConfirmDeleteWorker((prev) => !prev)}
                aria-label={lang === 'bn' ? 'প্রোফাইল ডিলিট করুন' : 'Delete profile'}
                title={lang === 'bn' ? 'প্রোফাইল ডিলিট করুন' : 'Delete profile'}
                className="no-print min-h-[40px] px-3 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'প্রোফাইল ডিলিট' : 'Delete Profile'}</span>
              </button>
            )}
          </div>
        </div>

        {confirmDeleteWorker && onDeleteWorker && (
          <div className="no-print rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-red-800 dark:text-red-200">
              {lang === 'bn'
                ? `“${displayName}” প্রোফাইল ও এর সব হিসাব/পেমেন্ট মুছে ফেলবেন?`
                : `Delete “${displayName}” profile and all associated entries and payments?`}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={deletingWorker}
                onClick={async () => {
                  setDeletingWorker(true);
                  try {
                    await onDeleteWorker(workerKey);
                  } finally {
                    setDeletingWorker(false);
                    setConfirmDeleteWorker(false);
                  }
                }}
                className="min-h-[36px] px-3.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {deletingWorker
                  ? lang === 'bn'
                    ? 'ডিলিট হচ্ছে...'
                    : 'Deleting...'
                  : lang === 'bn'
                  ? 'হ্যাঁ, ডিলিট করুন'
                  : 'Yes, Delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteWorker(false)}
                className="min-h-[36px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t.cancelAction}
              </button>
            </div>
          </div>
        )}

        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {t.workerFileTitle(displayName)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {t.lifetimeStatsLabel}: {t.daysCount(lifetimeDays)}
            {lastDate ? ` · ${t.lastWorkedLabel}: ${lastDate}` : ''}
          </p>
        </div>

        {/* Balance & Payment Summary Strip */}
        <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.totalEarnedLabel}
            </div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCleanNumber(lifetimeEarned)} {t.currencyShort}
            </div>
          </div>
          <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-3">
            <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              {t.totalPaidLabel}
            </div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-800 dark:text-amber-300 mt-0.5">
              {formatCleanNumber(lifetimePaid)} {t.currencyShort}
            </div>
          </div>
          <div
            className={`rounded-xl border p-3 ${
              lifetimePaid > 0 && remainingDue <= 0
                ? 'bg-amber-400 border-amber-500 text-slate-950'
                : remainingDue > 0
                ? 'bg-red-50/85 dark:bg-red-950/30 border-red-200 dark:border-red-900/60'
                : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50'
            }`}
          >
            <div
              className={`text-[11px] font-semibold ${
                lifetimePaid > 0 && remainingDue <= 0
                  ? 'text-slate-900'
                  : remainingDue > 0
                  ? 'text-red-700 dark:text-red-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {lifetimePaid > 0 && remainingDue === 0
                ? t.paidBadgeLabel
                : remainingDue < 0
                ? t.advancePaidLabel
                : t.remainingDueLabel}
            </div>
            <div
              className={`text-sm sm:text-base font-bold font-mono tabular-nums mt-0.5 ${
                lifetimePaid > 0 && remainingDue <= 0
                  ? 'text-slate-950'
                  : remainingDue > 0
                  ? 'text-red-700 dark:text-red-300'
                  : 'text-emerald-800 dark:text-emerald-300'
              }`}
            >
              {lifetimePaid > 0 && remainingDue === 0
                ? `${formatCleanNumber(lifetimePaid)} ${t.currencyShort}`
                : `${formatCleanNumber(Math.abs(remainingDue))} ${t.currencyShort}`}
            </div>
          </div>
        </div>
      </div>

      {/* Biodata */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 transition-colors">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.biodataTitle}
          </h3>
          {!editingBio && (
            <button
              type="button"
              onClick={() => {
                setBioName(displayName);
                setBioPhone(workerProfile?.phone || '');
                setBioAddress(workerProfile?.address || '');
                setBioRole(workerProfile?.roleNote || '');
                setEditingBio(true);
              }}
              className="no-print min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.editBiodata}</span>
            </button>
          )}
        </div>

        {editingBio ? (
          <form onSubmit={(e) => void handleSaveBio(e)} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pb-1">
              <BengaliModeToggle
                enabled={bioBnPhonetic}
                onToggle={() => setBioBnPhonetic((prev) => !prev)}
                compact
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'name', label: 'নাম (বাংলা)' },
                    { id: 'address', label: 'ঠিকানা (বাংলা)' },
                    { id: 'role', label: 'নোট (বাংলা)' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setBioKbTarget((prev) => (prev === btn.id ? null : btn.id))}
                    className={`h-7 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      bioKbTarget === btn.id
                        ? 'bg-orange-600 border-orange-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.nameLabel}
              </label>
              <input
                ref={bioNameRef}
                type="text"
                inputMode="text"
                maxLength={120}
                value={bioName}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  setBioName(bioBnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                }}
                onCompositionEnd={(e) => setBioName(e.currentTarget.value)}
                onPaste={() => window.setTimeout(() => setBioName(bioNameRef.current?.value ?? ''), 0)}
                onChange={(e) => setBioName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
              <BengaliPhoneticSuggestions
                value={bioName}
                enabled={bioBnPhonetic}
                onApply={setBioName}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.phoneLabel}
              </label>
              <input
                ref={bioPhoneRef}
                type="tel"
                inputMode="tel"
                maxLength={40}
                value={bioPhone}
                onInput={(e) => setBioPhone(e.currentTarget.value)}
                onCompositionEnd={(e) => setBioPhone(e.currentTarget.value)}
                onPaste={() => window.setTimeout(() => setBioPhone(bioPhoneRef.current?.value ?? ''), 0)}
                onBlur={(e) => setBioPhone(e.currentTarget.value)}
                onChange={(e) => setBioPhone(e.target.value)}
                placeholder={t.phonePlaceholder}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.addressLabel}
              </label>
              <input
                ref={bioAddressRef}
                type="text"
                inputMode="text"
                maxLength={240}
                value={bioAddress}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  setBioAddress(bioBnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                }}
                onCompositionEnd={(e) => setBioAddress(e.currentTarget.value)}
                onPaste={() => window.setTimeout(() => setBioAddress(bioAddressRef.current?.value ?? ''), 0)}
                onChange={(e) => setBioAddress(e.target.value)}
                placeholder={t.addressPlaceholder}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
              <BengaliPhoneticSuggestions
                value={bioAddress}
                enabled={bioBnPhonetic}
                onApply={setBioAddress}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.roleNoteLabel}
              </label>
              <input
                ref={bioRoleRef}
                type="text"
                inputMode="text"
                maxLength={240}
                value={bioRole}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  setBioRole(bioBnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                }}
                onCompositionEnd={(e) => setBioRole(e.currentTarget.value)}
                onPaste={() => window.setTimeout(() => setBioRole(bioRoleRef.current?.value ?? ''), 0)}
                onChange={(e) => setBioRole(e.target.value)}
                placeholder={t.roleNotePlaceholder}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
              <BengaliPhoneticSuggestions
                value={bioRole}
                enabled={bioBnPhonetic}
                onApply={setBioRole}
              />
            </div>
            {bioKbTarget && (
              <div className="sm:col-span-2">
                <BengaliSoftKeyboard
                  onInsert={(ch) => {
                    if (bioKbTarget === 'name') setBioName((prev) => `${prev}${ch}`);
                    else if (bioKbTarget === 'address') setBioAddress((prev) => `${prev}${ch}`);
                    else setBioRole((prev) => `${prev}${ch}`);
                  }}
                  onBackspace={() => {
                    if (bioKbTarget === 'name') setBioName((prev) => Array.from(prev).slice(0, -1).join(''));
                    else if (bioKbTarget === 'address') setBioAddress((prev) => Array.from(prev).slice(0, -1).join(''));
                    else setBioRole((prev) => Array.from(prev).slice(0, -1).join(''));
                  }}
                  onClose={() => setBioKbTarget(null)}
                />
              </div>
            )}
            <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setBioKbTarget(null);
                  setEditingBio(false);
                }}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {t.cancelAction}
              </button>
              <button
                type="submit"
                disabled={bioSaving}
                className="min-h-[40px] px-5 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
              >
                {t.saveBiodata}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-slate-400 dark:text-slate-500">{t.phoneLabel}</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                {workerProfile?.phone || '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-400 dark:text-slate-500">{t.addressLabel}</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {workerProfile?.address || '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-400 dark:text-slate-500">{t.roleNoteLabel}</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {workerProfile?.roleNote || '—'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Period Filters & Monthly Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Period filter"
            className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl"
          >
            {(['all', 'week', 'month'] as WorkerPeriodFilter[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  period === p
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {p === 'all' ? t.periodAll : p === 'week' ? t.periodWeek : t.periodMonth}
              </button>
            ))}
          </div>

          {period === 'month' && availableMonths.length > 0 && (
            <select
              value={activeMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label={t.selectMonthLabel}
              className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthKeyLabel(mk, lang)}
                </option>
              ))}
            </select>
          )}
        </div>

        {monthlySummaries.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
              {t.monthlySummaryTitle}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {monthlySummaries.map((m) => (
                <button
                  key={m.monthKey}
                  type="button"
                  onClick={() => {
                    setSelectedMonth(m.monthKey);
                    setPeriod('month');
                  }}
                  className="text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {m.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {t.daysCount(m.dayCount)} · {t.entriesCount(m.entryCount)}
                  </div>
                  <div className="mt-1.5 font-mono tabular-nums text-sm font-bold text-emerald-700 dark:text-emerald-400">
                    {formatCleanNumber(m.totalBricks)} {t.bricksUnit} · {formatCleanNumber(m.totalAmount)}{' '}
                    {t.currencyShort}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Date-by-Date Divided Work Entries */}
      <div className="space-y-3">
        {entriesByDate.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.noMatchTitle}
          </div>
        ) : (
          entriesByDate.map((group) => {
            const dParts = formatSheetDateParts(group.dateIso, lang);
            return (
              <div
                key={group.dateIso}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
              >
                <div className="px-4 sm:px-5 py-3 bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Calendar className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {dParts.isoDate} · {dParts.weekday}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      ({t.entriesCount(group.entries.length)})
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
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {group.entries.map((entry) => {
                        const isPaid = paidEntryIds?.has(entry.id) ?? false;
                        return (
                          <tr
                            key={entry.id}
                            className={`transition-colors ${
                              isPaid
                                ? 'bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/30'
                                : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-3 pl-4 pr-2 font-mono tabular-nums text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-nowrap">
                              <div className="flex flex-wrap items-center gap-2">
                                <span>
                                  {formatCleanNumber(entry.qty1)} × {formatCleanNumber(entry.qty2)}
                                </span>
                                {isPaid && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-bold whitespace-nowrap">
                                    <Check className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" />
                                    <span>{t.paidBadgeLabel}</span>
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {formatCleanNumber(entry.totalBricks)} {t.bricksUnit}
                            </td>
                            <td
                              className={`py-3 px-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                                isPaid
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {formatCleanNumber(entry.totalAmount)} {t.currencyShort}
                            </td>
                            <td className="no-print py-2 pl-2 pr-3 text-right whitespace-nowrap w-20">
                              <div className="inline-flex items-center justify-end gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenSheet(entry.sheetId)}
                                  title={t.openFullSheet}
                                  aria-label={t.openFullSheet}
                                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                {onDeleteEntry && (
                                  <button
                                    type="button"
                                    disabled={deletingEntryId === entry.id}
                                    onClick={async () => {
                                      setDeletingEntryId(entry.id);
                                      try {
                                        await onDeleteEntry(
                                          entry.sheetId,
                                          entry.id,
                                          entry.ratePerThousand
                                        );
                                      } finally {
                                        setDeletingEntryId(null);
                                      }
                                    }}
                                    title={t.deleteAction}
                                    aria-label={t.deleteAction}
                                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}

        {/* Overall Grand Total */}
        <div className="bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-700 rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 font-bold">
          <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-200">
            {t.grandTotal} ({t.daysCount(entriesByDate.length)} · {t.entriesCount(filteredEntries.length)})
          </div>
          <div className="font-mono tabular-nums text-sm sm:text-base flex items-center gap-4">
            <span className="text-slate-950 dark:text-white">
              {formatCleanNumber(totalBricks)} {t.bricksUnit}
            </span>
            <span className="text-emerald-700 dark:text-emerald-400">
              {formatCleanNumber(totalAmount)} {t.currencyUnit}
            </span>
          </div>
        </div>
      </div>

      {/* Payment History & Free SMS Receipts */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.paymentHistoryTitle}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {t.freeSmsNoCostNote}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPaymentModal}
            className="no-print min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.makePaymentAction}</span>
          </button>
        </div>

        {workerPayments.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.noPaymentsYet}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {paymentsByDate.map((pGroup) => {
              const pParts =
                pGroup.dateIso && pGroup.dateIso !== '—'
                  ? formatSheetDateParts(pGroup.dateIso, lang)
                  : null;
              return (
                <div key={pGroup.dateIso}>
                  <div className="px-4 sm:px-5 py-2.5 bg-slate-50/90 dark:bg-slate-950/70 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                      <span>
                        {pParts ? `${pParts.isoDate} · ${pParts.weekday}` : pGroup.dateIso}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-xs font-bold text-blue-700 dark:text-blue-300">
                      {formatCleanNumber(pGroup.totalAmount)} {t.currencyShort}
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pGroup.payments.map((p) => {
                      const targetPhone = p.workerPhone || workerProfile?.phone || '';
                      const mappedIds = getPaidEntryIdsForPayment(p.id);
                      const mappedIdSet = new Set(mappedIds);
                      const paymentEntries =
                        mappedIds.length > 0
                          ? calculatedAll.filter((e) => mappedIdSet.has(e.id))
                          : [];
                      const paymentWorkItems =
                        paymentEntries.length > 0
                          ? entriesToReceiptWorkItems(paymentEntries, sheetTitleById, t.sheetTitle)
                          : allReceiptWorkItems;
                      const paymentBricks = paymentWorkItems.reduce(
                        (sum, item) => sum + item.totalBricks,
                        0
                      );
                      const receiptMsg = buildPaymentReceiptText({
                        workerName: displayName,
                        amount: p.amount,
                        paymentDate: p.paymentDate,
                        method: p.method,
                        note: p.note,
                        totalEarned: lifetimeEarned,
                        totalPaidAfter: lifetimePaid,
                        remainingDue,
                        workItems: paymentWorkItems,
                        lang,
                      });
                      const smsFb = smsFeedbackById[p.id];
                      return (
                        <div
                          key={p.id}
                          className="p-4 sm:px-5 bg-amber-50/40 dark:bg-amber-950/15 flex flex-col gap-2.5"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {displayName}
                                </span>
                                {paymentBricks > 0 && (
                                  <span className="font-mono tabular-nums text-xs font-semibold text-amber-800 dark:text-amber-300">
                                    · {formatCleanNumber(paymentBricks)} {t.bricksUnit}
                                  </span>
                                )}
                                <span className="font-mono tabular-nums text-sm font-bold text-amber-700 dark:text-amber-400">
                                  · {formatCleanNumber(p.amount)} {t.currencyUnit}
                                </span>
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-bold">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" aria-hidden="true" />
                                  <span>{formatPaymentMethodLabel(p.method, lang)}</span>
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {p.paymentDate}
                                {targetPhone ? ` · ${targetPhone}` : ''}
                                {p.note ? ` · ${p.note}` : ''}
                              </div>
                            </div>

                            <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  void generateAndOpenPdf(() =>
                                    exportPaymentReceiptPdf({
                                      workerName: displayName,
                                      workerPhone: targetPhone,
                                      amount: p.amount,
                                      paymentDate: p.paymentDate,
                                      note: p.note,
                                      totalEarned: lifetimeEarned,
                                      totalPaidAfter: lifetimePaid,
                                      remainingDue,
                                      workItems: paymentWorkItems,
                                      lang,
                                    })
                                  );
                                }}
                                className="min-h-[34px] px-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-[11px] font-semibold text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t.downloadReceiptPdf}</span>
                              </button>

                              {(() => {
                                const smsAlreadySent = sentSmsIds.has(p.id);
                                return (
                                  <button
                                    type="button"
                                    disabled={
                                      smsAlreadySent ||
                                      smsSendingId === p.id ||
                                      !targetPhone.trim()
                                    }
                                    title={
                                      smsAlreadySent
                                        ? lang === 'bn'
                                          ? 'একবার SMS পাঠানো হয়েছে — দ্বিতীয়বার পাঠানো যাবে না'
                                          : 'SMS already sent once — locked'
                                        : undefined
                                    }
                                    onClick={async () => {
                                      if (!targetPhone.trim()) return;
                                      if (
                                        hasSmsBeenSentForId(p.id) ||
                                        !tryAcquireSmsLock(p.id)
                                      ) {
                                        setSentSmsIds(getSentSmsIdSet());
                                        return;
                                      }
                                      setSmsSendingId(p.id);
                                      setSmsFeedbackById((prev) => {
                                        const next = { ...prev };
                                        delete next[p.id];
                                        return next;
                                      });
                                      try {
                                        const res = await sendTextBeeSms(
                                          targetPhone.trim(),
                                          receiptMsg,
                                          lang
                                        );
                                        if (res.ok) {
                                          markSmsSentForId(p.id, targetPhone.trim());
                                          setSentSmsIds(getSentSmsIdSet());
                                        }
                                        setSmsFeedbackById((prev) => ({
                                          ...prev,
                                          [p.id]: {
                                            ok: res.ok,
                                            text: res.ok
                                              ? t.textBeeSmsSentSuccess
                                              : res.error ||
                                                (lang === 'bn'
                                                  ? 'SMS পাঠানো যায়নি।'
                                                  : 'Failed to send SMS.'),
                                          },
                                        }));
                                      } catch (err) {
                                        setSmsFeedbackById((prev) => ({
                                          ...prev,
                                          [p.id]: {
                                            ok: false,
                                            text:
                                              err instanceof Error
                                                ? err.message
                                                : 'SMS error',
                                          },
                                        }));
                                      } finally {
                                        releaseSmsLock(p.id);
                                        setSmsSendingId(null);
                                      }
                                    }}
                                    className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 ${
                                      smsAlreadySent
                                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700 cursor-not-allowed'
                                        : 'bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer'
                                    }`}
                                  >
                                    {smsAlreadySent ? (
                                      <Check
                                        className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <MessageSquare
                                        className="w-3.5 h-3.5"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>
                                      {smsAlreadySent
                                        ? lang === 'bn'
                                          ? 'একবার পাঠানো হয়েছে'
                                          : 'Sent Once'
                                        : smsSendingId === p.id
                                        ? lang === 'bn'
                                          ? 'পাঠানো হচ্ছে...'
                                          : 'Sending...'
                                        : t.sendFreeSmsButton}
                                    </span>
                                  </button>
                                );
                              })()}

                              <button
                                type="button"
                                onClick={() => void onDeletePayment(p.id)}
                                aria-label={t.deleteAction}
                                className="w-8 h-[34px] rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                          {smsFb && (
                            <div
                              className={`text-[11px] font-semibold ${
                                smsFb.ok
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {smsFb.text}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
