import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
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

  const [period, setPeriod] = useState<WorkerPeriodFilter>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getTodayIsoDate().slice(0, 7)
  );
  const [copied, setCopied] = useState(false);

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
  const [smsFeedbackById, setSmsFeedbackById] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});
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
      await onSaveBiodata({
        workerKey,
        name: bioName.trim() || displayName,
        phone: bioPhone,
        address: bioAddress,
        roleNote: bioRole,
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
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `worker-${workerKey.replace(/[^a-z0-9]/gi, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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
          </div>
        </div>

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
          <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-900/60 p-3">
            <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
              {t.totalPaidLabel}
            </div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-blue-800 dark:text-blue-200 mt-0.5">
              {formatCleanNumber(lifetimePaid)} {t.currencyShort}
            </div>
          </div>
          <div
            className={`rounded-xl border p-3 ${
              lifetimePaid > 0 && remainingDue <= 0
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50'
            }`}
          >
            <div
              className={`text-[11px] ${
                lifetimePaid > 0 && remainingDue <= 0
                  ? 'text-blue-100'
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
                  ? 'text-white'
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
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.nameLabel}
              </label>
              <input
                type="text"
                maxLength={120}
                value={bioName}
                onChange={(e) => setBioName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.phoneLabel}
              </label>
              <input
                type="text"
                maxLength={40}
                value={bioPhone}
                onChange={(e) => setBioPhone(e.target.value)}
                placeholder={t.phonePlaceholder}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.addressLabel}
              </label>
              <input
                type="text"
                maxLength={240}
                value={bioAddress}
                onChange={(e) => setBioAddress(e.target.value)}
                placeholder={t.addressPlaceholder}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                {t.roleNoteLabel}
              </label>
              <input
                type="text"
                maxLength={240}
                value={bioRole}
                onChange={(e) => setBioRole(e.target.value)}
                placeholder={t.roleNotePlaceholder}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingBio(false)}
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

      {/* Entries Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 pl-4 pr-2">{t.colDate}</th>
                <th className="py-3 px-2">{t.colCalc}</th>
                <th className="py-3 px-2 text-right">{t.colBricks}</th>
                <th className="py-3 px-2 text-right">{t.colAmount}</th>
                <th className="no-print py-3 pl-2 pr-4 text-right w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredEntries.map((entry) => {
                const dParts = formatSheetDateParts(entry.sheetDate, lang);
                const isPaid = paidEntryIds?.has(entry.id) ?? false;
                return (
                  <tr
                    key={entry.id}
                    className={`transition-colors ${
                      isPaid
                        ? 'bg-blue-50/80 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/45'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2 text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={isPaid ? 'text-blue-800 dark:text-blue-200 font-semibold' : ''}>
                          {dParts.isoDate} · {dParts.weekday}
                        </span>
                        {isPaid && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-bold whitespace-nowrap">
                            <Check className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>{t.paidBadgeLabel}</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2 font-mono tabular-nums text-xs sm:text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatCleanNumber(entry.qty1)} × {formatCleanNumber(entry.qty2)}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCleanNumber(entry.totalBricks)}
                    </td>
                    <td
                      className={`py-3 px-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                        isPaid
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatCleanNumber(entry.totalAmount)} {t.currencyShort}
                    </td>
                    <td className="no-print py-2 pl-2 pr-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenSheet(entry.sheetId)}
                        title={t.openFullSheet}
                        aria-label={t.openFullSheet}
                        className="w-9 h-9 rounded-lg text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 inline-flex items-center justify-center cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 font-bold">
                <td colSpan={2} className="py-3.5 pl-4 pr-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                  {t.grandTotal} ({t.entriesCount(filteredEntries.length)})
                </td>
                <td className="py-3.5 px-2 text-right font-mono tabular-nums text-sm sm:text-base text-slate-950 dark:text-white whitespace-nowrap">
                  {formatCleanNumber(totalBricks)}
                </td>
                <td className="py-3.5 px-2 text-right font-mono tabular-nums text-sm sm:text-base text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  {formatCleanNumber(totalAmount)} {t.currencyUnit}
                </td>
                <td className="no-print" />
              </tr>
            </tfoot>
          </table>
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
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {workerPayments.map((p) => {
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
                  className="p-4 sm:px-5 bg-blue-50/35 dark:bg-blue-950/15 flex flex-col gap-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {displayName}
                        </span>
                        {paymentBricks > 0 && (
                          <span className="font-mono tabular-nums text-xs font-semibold text-blue-800 dark:text-blue-200">
                            · {formatCleanNumber(paymentBricks)} {t.bricksUnit}
                          </span>
                        )}
                        <span className="font-mono tabular-nums text-sm font-bold text-blue-700 dark:text-blue-300">
                          · {formatCleanNumber(p.amount)} {t.currencyUnit}
                        </span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-bold">
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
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

                      <button
                        type="button"
                        disabled={smsSendingId === p.id || !targetPhone.trim()}
                        onClick={async () => {
                          if (!targetPhone.trim() || smsSendingId === p.id) return;
                          setSmsSendingId(p.id);
                          setSmsFeedbackById((prev) => {
                            const next = { ...prev };
                            delete next[p.id];
                            return next;
                          });
                          try {
                            const res = await sendTextBeeSms(targetPhone.trim(), receiptMsg, lang);
                            setSmsFeedbackById((prev) => ({
                              ...prev,
                              [p.id]: {
                                ok: res.ok,
                                text: res.ok
                                  ? t.textBeeSmsSentSuccess
                                  : res.error || (lang === 'bn' ? 'SMS পাঠানো যায়নি।' : 'Failed to send SMS.'),
                              },
                            }));
                          } catch (err) {
                            setSmsFeedbackById((prev) => ({
                              ...prev,
                              [p.id]: {
                                ok: false,
                                text: err instanceof Error ? err.message : 'SMS error',
                              },
                            }));
                          } finally {
                            setSmsSendingId(null);
                          }
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {smsSendingId === p.id
                            ? lang === 'bn'
                              ? 'পাঠানো হচ্ছে...'
                              : 'Sending...'
                            : t.sendFreeSmsButton}
                        </span>
                      </button>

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
        )}
      </div>
    </div>
  );
};
