import React, { useMemo, useState } from 'react';
import { Calendar, Download, FileDown, Plus, Trash2 } from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import { saveBlobToDevice } from '../utils/nativeFileDownload';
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
  WorkerProfileDoc,
} from '../types/ledger';
import {
  buildAllSheetsCsvContent,
  formatCleanNumber,
  formatSheetDateParts,
  getTodayIsoDate,
  toCalculatedEntries,
} from '../utils/ledger';
import { computePaidEntryIds } from '../utils/paidEntriesTracker';
import {
  exportAllSheetsPdf,
  exportCompleteDailyReportPdf,
  exportDailyTallyPdf,
} from '../utils/pdfReport';

interface SheetsTabViewProps {
  sheets: TallySheetDoc[];
  allEntries: LedgerEntry[];
  allPayments?: PaymentRecord[];
  workers?: WorkerProfileDoc[];
  activeSheetId: string | null;
  loading: boolean;
  lang: Language;
  onSelectSheet: (sheetId: string) => void;
  onNewSheet: (title: string, sheetDate: string) => Promise<void>;
  onDeleteSheet: (sheetId: string) => Promise<void>;
  t: TranslationStrings;
}

export const SheetsTabView: React.FC<SheetsTabViewProps> = ({
  sheets,
  allEntries,
  allPayments = [],
  workers = [],
  activeSheetId,
  loading,
  lang,
  onSelectSheet,
  onNewSheet,
  onDeleteSheet,
  t,
}) => {
  const { generateAndOpenPdf } = usePdfViewer();
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(() => getTodayIsoDate());
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bnPhonetic, setBnPhonetic] = useState(lang === 'bn');

  const paidEntryIds = useMemo(
    () => computePaidEntryIds(allEntries, allPayments),
    [allEntries, allPayments]
  );

  const paidSheetIds = useMemo(() => {
    const result = new Set<string>();
    const entriesBySheet = new Map<string, LedgerEntry[]>();
    for (const e of allEntries) {
      const list = entriesBySheet.get(e.sheetId) || [];
      list.push(e);
      entriesBySheet.set(e.sheetId, list);
    }
    for (const s of sheets) {
      const sEntries = entriesBySheet.get(s.id) || [];
      if (sEntries.length > 0 && sEntries.every((e) => paidEntryIds.has(e.id))) {
        result.add(s.id);
      }
    }
    return result;
  }, [sheets, allEntries, paidEntryIds]);

  const sheetsByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        dateIso: string;
        sheets: TallySheetDoc[];
        totalBricks: number;
        totalAmount: number;
      }
    >();
    for (const s of sheets) {
      const existing = map.get(s.sheetDate);
      if (existing) {
        existing.sheets.push(s);
        existing.totalBricks = Math.round((existing.totalBricks + s.totalBricks) * 1000) / 1000;
        existing.totalAmount = Math.round((existing.totalAmount + s.totalAmount) * 100) / 100;
      } else {
        map.set(s.sheetDate, {
          dateIso: s.sheetDate,
          sheets: [s],
          totalBricks: s.totalBricks,
          totalAmount: s.totalAmount,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [sheets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      await onNewSheet(newTitle, newDate);
      setNewTitle('');
      setShowNewForm(false);
    } finally {
      setCreating(false);
    }
  };

  const handleDownloadAllCsv = () => {
    if (sheets.length === 0) return;
    const csv = buildAllSheetsCsvContent(sheets, lang);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    void saveBlobToDevice(blob, `brick-kiln-all-sheets-${getTodayIsoDate()}.csv`, 'text/csv');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.savedSheetsTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {t.sheetsCount(sheets.length)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (sheets.length === 0) return;
                void generateAndOpenPdf(() => exportAllSheetsPdf(sheets, lang, paidSheetIds));
              }}
              disabled={sheets.length === 0}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.downloadAllSheetsPdf}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadAllCsv}
              disabled={sheets.length === 0}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.downloadAllCsv}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowNewForm((prev) => !prev)}
              className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.newSheetButton}</span>
            </button>
          </div>
        </div>

        {showNewForm && (
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-3 items-end"
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="new-sheet-title"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  {t.sheetTitleLabel}
                </label>
                <BengaliModeToggle
                  enabled={bnPhonetic}
                  onToggle={() => setBnPhonetic((prev) => !prev)}
                  compact
                />
              </div>
              <input
                id="new-sheet-title"
                type="text"
                inputMode="text"
                maxLength={120}
                value={newTitle}
                onInput={(e) => {
                  const v = e.currentTarget.value;
                  setNewTitle(bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                }}
                onCompositionEnd={(e) => setNewTitle(e.currentTarget.value)}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t.sheetTitlePlaceholder}
                className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-slate-100"
              />
              <BengaliPhoneticSuggestions
                value={newTitle}
                enabled={bnPhonetic}
                onApply={setNewTitle}
              />
            </div>

            <div>
              <label
                htmlFor="new-sheet-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t.sheetDateLabel}
              </label>
              <input
                id="new-sheet-date"
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="h-11 px-5 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 whitespace-nowrap cursor-pointer"
            >
              {t.saveAction}
            </button>
          </form>
        )}
      </div>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500">
          {t.loadingSheets}
        </div>
      ) : sheets.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.noSheetsYet}
        </div>
      ) : (
        <div className="space-y-3">
          {sheetsByDate.map((group) => {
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
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <div className="font-mono tabular-nums text-xs sm:text-sm font-bold flex items-center gap-3">
                      <span className="text-slate-700 dark:text-slate-300">
                        {formatCleanNumber(group.totalBricks)} {t.bricksUnit}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {formatCleanNumber(group.totalAmount)} {t.currencyShort}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const calcAll = toCalculatedEntries(allEntries);
                        void generateAndOpenPdf(() =>
                          exportCompleteDailyReportPdf({
                            sheetDate: group.dateIso,
                            sheetTitle: group.sheets.length === 1 ? group.sheets[0].title : undefined,
                            allEntries: calcAll,
                            allPayments,
                            workers,
                            paidEntryIds,
                            lang,
                          })
                        );
                      }}
                      className="min-h-[32px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{lang === 'bn' ? 'দিনের সম্পূর্ণ PDF' : 'Full Day PDF'}</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {group.sheets.map((sheet) => {
                    const isActive = sheet.id === activeSheetId;
                    return (
                      <div
                        key={sheet.id}
                        className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                          isActive
                            ? 'bg-orange-50/50 dark:bg-orange-950/20'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectSheet(sheet.id)}
                          className="text-left min-w-0 flex-1 space-y-1 cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {sheet.title || parts.fullText}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {t.entriesCount(sheet.entryCount)} · {t.rateMeta(sheet.ratePerThousand)}
                          </div>
                        </button>

                        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                          <div className="text-left sm:text-right font-mono tabular-nums">
                            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                              {formatCleanNumber(sheet.totalBricks)} {t.bricksUnit}
                            </div>
                            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatCleanNumber(sheet.totalAmount)} {t.currencyUnit}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const sheetRows = toCalculatedEntries(
                                  allEntries.filter((e) => e.sheetId === sheet.id),
                                  sheet.ratePerThousand
                                );
                                void generateAndOpenPdf(() =>
                                  sheetRows.length > 0
                                    ? exportDailyTallyPdf({
                                        entries: sheetRows,
                                        sheetTitle: sheet.title || parts.fullText,
                                        sheetDate: sheet.sheetDate,
                                        ratePerThousand: sheet.ratePerThousand,
                                        paidEntryIds,
                                        lang,
                                      })
                                    : exportAllSheetsPdf([sheet], lang, paidSheetIds)
                                );
                              }}
                              aria-label={t.downloadSheetPdf}
                              title={t.downloadSheetPdf}
                              className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t.exportPdf}</span>
                            </button>

                            {confirmDeleteId === sheet.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onDeleteSheet(sheet.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  {t.confirmDeleteSheet}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  {t.cancel}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(sheet.id)}
                                aria-label={t.deleteSheetAction}
                                title={t.deleteSheetAction}
                                className="w-10 h-10 rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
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
  );
};
