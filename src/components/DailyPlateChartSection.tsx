import React, { useState } from 'react';
import { Check, ChevronRight, CloudUpload, FileDown, Wallet } from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import type { TranslationStrings } from '../i18n/translations';
import type {
  Language,
  LedgerEntry,
  PartySummary,
  PaymentRecord,
  WorkerProfileDoc,
} from '../types/ledger';
import {
  formatCleanNumber,
  formatSheetDateParts,
  normalizeWorkerKey,
  toCalculatedEntries,
} from '../utils/ledger';
import type { WorkerPaymentSummary } from '../utils/paidEntriesTracker';
import {
  exportCompleteDailyReportPdf,
  exportDailyPlateChartPdf,
} from '../utils/pdfReport';

interface DailyPlateChartSectionProps {
  summaries: PartySummary[];
  sheetTitle: string;
  sheetDate: string;
  totalBricks: number;
  totalAmount: number;
  lang: Language;
  hasEntries: boolean;
  allEntries?: LedgerEntry[];
  sheetEntries?: LedgerEntry[];
  allPayments?: PaymentRecord[];
  workers?: WorkerProfileDoc[];
  workerPaymentMap?: Map<string, WorkerPaymentSummary>;
  paidEntryIds?: Set<string>;
  onSaveChartToDatabase: () => Promise<string | void>;
  onOpenWorkerProfile: (workerKey: string) => void;
  onPayWorker?: (workerKey: string, workerName: string) => void;
  t: TranslationStrings;
}

export const DailyPlateChartSection: React.FC<DailyPlateChartSectionProps> = ({
  summaries,
  sheetTitle,
  sheetDate,
  totalBricks,
  totalAmount,
  lang,
  hasEntries,
  allEntries = [],
  sheetEntries,
  allPayments = [],
  workers = [],
  workerPaymentMap: _workerPaymentMap,
  paidEntryIds,
  onSaveChartToDatabase,
  onOpenWorkerProfile,
  onPayWorker,
  t,
}) => {
  const { generateAndOpenPdf } = usePdfViewer();
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const dateParts = formatSheetDateParts(sheetDate, lang);

  // Per-day paid status: strictly computed from THIS sheet's entries, never yesterday's payments
  const dayStatusByWorker = React.useMemo(() => {
    const sourceEntries = sheetEntries ?? allEntries.filter((e) => e.sheetDate === sheetDate);
    const map = new Map<string, { total: number; paid: number }>();
    for (const e of sourceEntries) {
      const key = e.workerKey || normalizeWorkerKey(e.name);
      const curr = map.get(key) || { total: 0, paid: 0 };
      curr.total += 1;
      if (paidEntryIds?.has(e.id)) curr.paid += 1;
      map.set(key, curr);
    }
    return map;
  }, [sheetEntries, allEntries, sheetDate, paidEntryIds]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const customMsg = await onSaveChartToDatabase();
      setSavedNotice(customMsg || t.chartSavedNotice);
      window.setTimeout(() => setSavedNotice(null), 4000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label={t.dailyPlateChartTitle}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl sm:rounded-2xl overflow-hidden transition-colors"
    >
      <div className="px-3 sm:px-5 py-2.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            {t.dailyPlateChartTitle}
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {dateParts.fullText} · {t.workersCount(summaries.length)} · {t.partySummaryHint}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const hasDayPayments = allPayments.some((p) => p.paymentDate === sheetDate);
              if (!hasEntries && !hasDayPayments) return;
              const calcAll = toCalculatedEntries(allEntries);
              void generateAndOpenPdf(() =>
                exportCompleteDailyReportPdf({
                  sheetDate,
                  sheetTitle,
                  allEntries: calcAll,
                  allPayments,
                  workers,
                  paidEntryIds,
                  lang,
                })
              );
            }}
            disabled={!hasEntries && !allPayments.some((p) => p.paymentDate === sheetDate)}
            className="min-h-[34px] sm:min-h-[44px] px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-semibold disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
            <span>
              {lang === 'bn' ? 'সম্পূর্ণ দিনের PDF' : 'Complete Day PDF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (summaries.length === 0) return;
              const paidWorkerKeys = new Set<string>();
              for (const [k, info] of dayStatusByWorker.entries()) {
                if (info.total > 0 && info.paid === info.total) paidWorkerKeys.add(k);
              }
              void generateAndOpenPdf(() =>
                exportDailyPlateChartPdf({
                  summaries,
                  sheetTitle,
                  sheetDate,
                  totalBricks,
                  totalAmount,
                  paidWorkerKeys,
                  lang,
                })
              );
            }}
            disabled={!hasEntries}
            className="min-h-[34px] sm:min-h-[44px] px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
            <span>{t.downloadChartPdf}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!hasEntries || saving}
            className="min-h-[34px] sm:min-h-[44px] px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-[11px] sm:text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer"
          >
            {savedNotice ? (
              <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300" aria-hidden="true" />
            ) : (
              <CloudUpload className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
            )}
            <span>
              {saving
                ? t.savingChartButton
                : savedNotice
                ? t.savedNotice
                : t.saveChartButton}
            </span>
          </button>
        </div>
      </div>

      {savedNotice && (
        <div
          role="status"
          className="no-print px-4 sm:px-5 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900/60 text-xs font-medium text-emerald-800 dark:text-emerald-200"
        >
          {savedNotice}
        </div>
      )}

      {summaries.length === 0 ? (
        <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.emptyTitle}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2 sm:py-3 pl-2.5 sm:pl-4 pr-1.5 sm:pr-2 w-7 sm:w-10">#</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2">{t.colName}</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2 text-right">{t.colCount}</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2 text-right">{t.colBricks}</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2 text-right">{t.colAmount}</th>
                <th className="no-print py-2 sm:py-3 pl-1 sm:pl-2 pr-2.5 sm:pr-4 w-8 sm:w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {summaries.map((item, idx) => {
                const dayStatus = dayStatusByWorker.get(item.workerKey);
                const isDayFullyPaid = Boolean(
                  dayStatus && dayStatus.total > 0 && dayStatus.paid === dayStatus.total
                );
                const isDayPartiallyPaid = Boolean(
                  dayStatus && dayStatus.paid > 0 && dayStatus.paid < dayStatus.total
                );

                return (
                  <tr
                    key={item.workerKey}
                    onClick={() => onOpenWorkerProfile(item.workerKey)}
                    className={`transition-colors cursor-pointer ${
                      isDayFullyPaid
                        ? 'bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2 sm:py-3 pl-2.5 sm:pl-4 pr-1.5 sm:pr-2 font-mono tabular-nums text-[11px] sm:text-xs text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2 sm:py-3 px-1.5 sm:px-2 font-semibold text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                        {isDayFullyPaid || isDayPartiallyPaid ? (
                          <span
                            className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-amber-400 text-slate-950 inline-flex items-center justify-center shrink-0"
                            title={isDayFullyPaid ? t.paidBadgeLabel : t.partiallyPaidBadge}
                          >
                            <Check className="w-2 h-2 sm:w-2.5 sm:h-2.5 stroke-[3]" aria-hidden="true" />
                          </span>
                        ) : null}
                        <span
                          className={`truncate ${
                            isDayFullyPaid ? 'text-amber-800 dark:text-amber-300' : ''
                          }`}
                        >
                          {item.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 sm:py-3 px-1.5 sm:px-2 text-right font-mono tabular-nums text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                      {item.entryCount}
                    </td>
                    <td className="py-2 sm:py-3 px-1.5 sm:px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCleanNumber(item.totalBricks)}
                    </td>
                    <td
                      className={`py-2 sm:py-3 px-1.5 sm:px-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                        isDayFullyPaid
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatCleanNumber(item.totalAmount)}{' '}
                      <span className="text-[10px] sm:text-xs font-sans font-medium">{t.currencyShort}</span>
                    </td>
                    <td className="no-print py-1.5 sm:py-2 pl-1 sm:pl-2 pr-2 sm:pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5 sm:gap-1">
                        {onPayWorker && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPayWorker(item.workerKey, item.name);
                            }}
                            title={t.makePaymentAction}
                            aria-label={`${t.makePaymentAction} - ${item.name}`}
                            className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-lg border text-[10px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              isDayFullyPaid
                                ? 'border-amber-400 dark:border-amber-600 bg-amber-400 text-slate-950 hover:bg-amber-500'
                                : 'border-red-200 dark:border-red-900/60 bg-red-600 text-white hover:bg-red-700'
                            }`}
                          >
                            <Wallet className="w-2.5 h-2.5 sm:w-3 sm:h-3" aria-hidden="true" />
                            <span>{isDayFullyPaid ? t.paidBadgeLabel : t.payNowShort}</span>
                          </button>
                        )}
                        <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 inline text-slate-400" aria-hidden="true" />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 font-bold">
                <td colSpan={3} className="py-2.5 sm:py-3.5 pl-2.5 sm:pl-4 pr-1.5 sm:pr-2 text-[11px] sm:text-sm text-slate-800 dark:text-slate-200">
                  {t.grandTotal} ({t.workersCount(summaries.length)})
                </td>
                <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-2 text-right font-mono tabular-nums text-xs sm:text-base text-slate-950 dark:text-white whitespace-nowrap">
                  {formatCleanNumber(totalBricks)}
                </td>
                <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-2 text-right font-mono tabular-nums text-xs sm:text-base text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  {formatCleanNumber(totalAmount)}{' '}
                  <span className="text-[10px] sm:text-xs font-sans font-semibold">{t.currencyUnit}</span>
                </td>
                <td className="no-print" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};
