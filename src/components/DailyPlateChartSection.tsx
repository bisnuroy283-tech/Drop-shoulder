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
  allPayments = [],
  workers = [],
  workerPaymentMap,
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
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
    >
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t.dailyPlateChartTitle}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {dateParts.fullText} · {t.workersCount(summaries.length)} · {t.partySummaryHint}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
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
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-4 h-4" aria-hidden="true" />
            <span>
              {lang === 'bn' ? 'সম্পূর্ণ দিনের PDF' : 'Complete Day PDF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (summaries.length === 0) return;
              const paidWorkerKeys = new Set<string>();
              if (workerPaymentMap) {
                for (const [k, info] of workerPaymentMap.entries()) {
                  if (info.isFullyPaid) paidWorkerKeys.add(k);
                }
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
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-4 h-4" aria-hidden="true" />
            <span>{t.downloadChartPdf}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!hasEntries || saving}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            {savedNotice ? (
              <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
            ) : (
              <CloudUpload className="w-4 h-4" aria-hidden="true" />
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
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 pl-4 pr-2 w-10">#</th>
                <th className="py-3 px-2">{t.colName}</th>
                <th className="py-3 px-2 text-right">{t.colCount}</th>
                <th className="py-3 px-2 text-right">{t.colBricks}</th>
                <th className="py-3 px-2 text-right">{t.colAmount}</th>
                <th className="no-print py-3 pl-2 pr-4 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {summaries.map((item, idx) => {
                const payStatus = workerPaymentMap?.get(item.workerKey);
                const isFullyPaid = payStatus?.isFullyPaid ?? false;
                const hasPayment = payStatus?.hasAnyPayment ?? false;

                return (
                  <tr
                    key={item.workerKey}
                    onClick={() => onOpenWorkerProfile(item.workerKey)}
                    className={`transition-colors cursor-pointer ${
                      isFullyPaid
                        ? 'bg-blue-50/80 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/45'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2 font-mono tabular-nums text-xs text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-2 font-semibold text-slate-900 dark:text-slate-100">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={isFullyPaid ? 'text-blue-800 dark:text-blue-300' : ''}>
                          {item.name}
                        </span>
                        {isFullyPaid ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-bold whitespace-nowrap">
                            <Check className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>{t.paidBadgeLabel}</span>
                          </span>
                        ) : hasPayment ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 text-[10px] font-semibold whitespace-nowrap">
                            <span>{t.partiallyPaidBadge}</span>
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                      {item.entryCount}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCleanNumber(item.totalBricks)}
                    </td>
                    <td
                      className={`py-3 px-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                        isFullyPaid
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatCleanNumber(item.totalAmount)}{' '}
                      <span className="text-xs font-sans font-medium">{t.currencyShort}</span>
                    </td>
                    <td className="no-print py-2 pl-2 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {onPayWorker && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPayWorker(item.workerKey, item.name);
                            }}
                            title={t.makePaymentAction}
                            aria-label={`${t.makePaymentAction} - ${item.name}`}
                            className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              isFullyPaid
                                ? 'border-blue-300 dark:border-blue-800 bg-blue-600 text-white hover:bg-blue-700'
                                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                            }`}
                          >
                            <Wallet className="w-3 h-3" aria-hidden="true" />
                            <span>{isFullyPaid ? t.paidBadgeLabel : t.payNowShort}</span>
                          </button>
                        )}
                        <ChevronRight className="w-4 h-4 inline text-slate-400" aria-hidden="true" />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 font-bold">
                <td colSpan={3} className="py-3.5 pl-4 pr-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200">
                  {t.grandTotal} ({t.workersCount(summaries.length)})
                </td>
                <td className="py-3.5 px-2 text-right font-mono tabular-nums text-sm sm:text-base text-slate-950 dark:text-white whitespace-nowrap">
                  {formatCleanNumber(totalBricks)}
                </td>
                <td className="py-3.5 px-2 text-right font-mono tabular-nums text-sm sm:text-base text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  {formatCleanNumber(totalAmount)}{' '}
                  <span className="text-xs font-sans font-semibold">{t.currencyUnit}</span>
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
