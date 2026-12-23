import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileDown,
  Pencil,
  Printer,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import { saveBlobToDevice } from '../utils/nativeFileDownload';
import {
  BengaliModeToggle,
  BengaliPhoneticSuggestions,
} from './BengaliPhoneticHelper';
import { convertCompletedLatinWords } from '../utils/bengaliTransliteration';
import type { TranslationStrings } from '../i18n/translations';
import type { CalculatedEntry, Language } from '../types/ledger';
import {
  buildCsvContent,
  formatCleanNumber,
  formatPlainTextLedger,
  normalizeNumericInput,
  normalizeWorkerKey,
} from '../utils/ledger';
import { exportDailyTallyPdf } from '../utils/pdfReport';

interface TallySheetProps {
  entries: CalculatedEntry[];
  allEntriesCount: number;
  allTotalBricks: number;
  allTotalAmount: number;
  rate: number;
  lang: Language;
  sheetTitle: string;
  sheetDate: string;
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onUpdateEntry: (id: string, name: string, qty1: number, qty2: number) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onLoadSample: () => void;
  onOpenWorkerProfile: (workerKey: string) => void;
  paidEntryIds?: Set<string>;
  t: TranslationStrings;
}

export const TallySheet: React.FC<TallySheetProps> = ({
  entries,
  allEntriesCount,
  allTotalBricks,
  allTotalAmount,
  rate,
  lang,
  sheetTitle,
  sheetDate,
  loading,
  searchQuery,
  onSearchChange,
  onUpdateEntry,
  onDeleteEntry,
  onClearAll,
  onLoadSample,
  onOpenWorkerProfile,
  paidEntryIds,
  t,
}) => {
  const { generateAndOpenPdf } = usePdfViewer();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editQty1, setEditQty1] = useState('');
  const [editQty2, setEditQty2] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [copied, setCopied] = useState(false);
  const [bnPhonetic, setBnPhonetic] = useState(true);

  const filteredTotalBricks = entries.reduce((sum, e) => sum + e.totalBricks, 0);
  const filteredTotalAmount = entries.reduce((sum, e) => sum + e.totalAmount, 0);
  const isFiltered = searchQuery.trim().length > 0;

  const startEdit = (entry: CalculatedEntry) => {
    setEditingId(entry.id);
    setEditName(entry.name);
    setEditQty1(String(entry.qty1));
    setEditQty2(String(entry.qty2));
  };

  const saveEdit = (id: string) => {
    const cleanName = editName.trim();
    const q1 = Number(editQty1);
    const q2 = Number(editQty2);
    if (!cleanName || !(Number.isFinite(q1) && q1 > 0 && Number.isFinite(q2) && q2 > 0)) {
      return;
    }
    onUpdateEntry(id, cleanName, q1, q2);
    setEditingId(null);
  };

  const handleCopy = async () => {
    if (entries.length === 0) return;
    const text = formatPlainTextLedger(entries, rate, lang, sheetTitle, sheetDate);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleExportCsv = () => {
    if (entries.length === 0) return;
    const csv = buildCsvContent(entries, rate, sheetTitle, sheetDate);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    void saveBlobToDevice(blob, `brick-kiln-sheet-${sheetDate}.csv`, 'text/csv');
  };

  const handleExportPdf = () => {
    if (entries.length === 0) return;
    void generateAndOpenPdf(() =>
      exportDailyTallyPdf({
        entries,
        sheetTitle,
        sheetDate,
        ratePerThousand: rate,
        paidEntryIds,
        lang,
      })
    );
  };

  return (
    <section
      aria-label={t.sheetTitle}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl sm:rounded-2xl overflow-hidden transition-colors"
    >
      {/* Header Toolbar */}
      <div className="no-print px-3 sm:px-5 py-2.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 space-y-2 sm:space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {t.sheetTitle}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {t.entriesCount(allEntriesCount)} · {t.rateMeta(rate)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              disabled={entries.length === 0}
              className="min-h-[32px] sm:min-h-[40px] px-2 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              )}
              <span>{copied ? t.copied : t.copyText}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={entries.length === 0}
              className="min-h-[32px] sm:min-h-[40px] px-2 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              <span>{t.exportCsv}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={entries.length === 0}
              className="min-h-[32px] sm:min-h-[40px] px-2 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              <span>{t.exportPdf}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              disabled={entries.length === 0}
              className="min-h-[32px] sm:min-h-[40px] px-2 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              <span>{t.print}</span>
            </button>

            {allEntriesCount > 0 && (
              confirmClear ? (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="min-h-[32px] sm:min-h-[40px] px-2 sm:px-3 rounded-lg sm:rounded-xl bg-red-600 text-white text-[11px] sm:text-xs font-semibold hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t.confirmClear}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[32px] sm:min-h-[40px] px-2 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[32px] sm:min-h-[40px] px-2 sm:px-3 rounded-lg sm:rounded-xl border border-red-200 dark:border-red-900/60 text-[11px] sm:text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.clearAll}
                </button>
              )
            )}
          </div>
        </div>

        {/* Search Filter */}
        {allEntriesCount > 0 && (
          <div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 dark:text-slate-500 absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  inputMode="text"
                  value={searchQuery}
                  onInput={(e) => {
                    const v = e.currentTarget.value;
                    onSearchChange(
                      bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v
                    );
                  }}
                  onCompositionEnd={(e) => onSearchChange(e.currentTarget.value)}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full h-9 sm:h-11 pl-8.5 sm:pl-10 pr-8 sm:pr-9 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600 transition-colors"
                />
                {isFiltered && (
                  <button
                    type="button"
                    onClick={() => onSearchChange('')}
                    aria-label={t.clearFilter}
                    className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-1 sm:right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <BengaliModeToggle
                enabled={bnPhonetic}
                onToggle={() => setBnPhonetic((prev) => !prev)}
                compact
              />
            </div>
            <BengaliPhoneticSuggestions
              value={searchQuery}
              enabled={bnPhonetic}
              onApply={onSearchChange}
            />
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading ? (
        <div className="p-6 space-y-3">
          {[1, 2, 3].map((k) => (
            <div
              key={k}
              className="h-11 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : allEntriesCount === 0 ? (
        <div className="px-6 py-10 text-center space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.emptyTitle}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t.emptyDesc}
          </p>
          <button
            type="button"
            onClick={onLoadSample}
            className="no-print min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-orange-600" aria-hidden="true" />
            <span>{t.loadSample}</span>
          </button>
        </div>
      ) : entries.length === 0 ? (
        <div className="px-6 py-10 text-center space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.noMatchTitle}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.noMatchDesc}</p>
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            {t.clearFilter}
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] sm:text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2 sm:py-3 pl-2.5 sm:pl-4 pr-1.5 sm:pr-2 w-7 sm:w-10">#</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2">{t.colName}</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2">{t.colCalc}</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2 text-right">{t.colBricks}</th>
                <th className="py-2 sm:py-3 px-1.5 sm:px-2 text-right">{t.colAmount}</th>
                <th className="no-print py-2 sm:py-3 pl-1 sm:pl-2 pr-2.5 sm:pr-4 text-right w-16 sm:w-24"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {entries.map((entry, idx) => {
                const isEditing = editingId === entry.id;
                const wKey = entry.workerKey || normalizeWorkerKey(entry.name);

                if (isEditing) {
                  return (
                    <tr key={entry.id} className="bg-orange-50/50 dark:bg-slate-800/40">
                      <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-xs text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="text"
                          inputMode="text"
                          value={editName}
                          maxLength={120}
                          onInput={(e) => {
                            const v = e.currentTarget.value;
                            setEditName(
                              bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v
                            );
                          }}
                          onCompositionEnd={(e) => setEditName(e.currentTarget.value)}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100"
                        />
                        <BengaliPhoneticSuggestions
                          value={editName}
                          enabled={bnPhonetic}
                          onApply={setEditName}
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editQty1}
                            onChange={(e) => setEditQty1(normalizeNumericInput(e.target.value))}
                            className="w-16 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono tabular-nums text-xs text-center text-slate-900 dark:text-slate-100"
                          />
                          <span className="text-slate-400 font-mono text-xs">×</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editQty2}
                            onChange={(e) => setEditQty2(normalizeNumericInput(e.target.value))}
                            className="w-16 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-mono tabular-nums text-xs text-center text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </td>
                      <td colSpan={2} className="py-2.5 px-2 text-right text-xs text-slate-500">
                        —
                      </td>
                      <td className="no-print py-2 pl-1 sm:pl-2 pr-2.5 sm:pr-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => saveEdit(entry.id)}
                            aria-label={t.saveAction}
                            className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center hover:bg-emerald-700 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label={t.cancelAction}
                            className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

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
                    <td className="py-2 sm:py-3 pl-2.5 sm:pl-4 pr-1.5 sm:pr-2 font-mono tabular-nums text-[11px] sm:text-xs text-slate-400 dark:text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2 sm:py-3 px-1.5 sm:px-2 font-semibold text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                        {isPaid && (
                          <span
                            className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-amber-400 text-slate-950 inline-flex items-center justify-center shrink-0"
                            title={t.paidBadgeLabel}
                          >
                            <Check className="w-2 h-2 sm:w-2.5 sm:h-2.5 stroke-[3]" aria-hidden="true" />
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenWorkerProfile(wKey)}
                          className={`text-left hover:underline transition-colors cursor-pointer truncate ${
                            isPaid
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'hover:text-orange-700 dark:hover:text-orange-400'
                          }`}
                        >
                          {entry.name}
                        </button>
                      </div>
                    </td>
                    <td className="py-2 sm:py-3 px-1.5 sm:px-2 font-mono tabular-nums text-[11px] sm:text-sm text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatCleanNumber(entry.qty1)} × {formatCleanNumber(entry.qty2)}
                    </td>
                    <td className="py-2 sm:py-3 px-1.5 sm:px-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCleanNumber(entry.totalBricks)}
                    </td>
                    <td
                      className={`py-2 sm:py-3 px-1.5 sm:px-2 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                        isPaid
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatCleanNumber(entry.totalAmount)}{' '}
                      <span className="text-[10px] sm:text-xs font-sans font-medium">{t.currencyShort}</span>
                    </td>
                    <td className="no-print py-1.5 sm:py-2 pl-1 sm:pl-2 pr-2 sm:pr-4 text-right">
                      <div className="inline-flex items-center gap-0.5 sm:gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(entry)}
                          aria-label={t.editAction}
                          title={t.editAction}
                          className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry.id)}
                          aria-label={t.deleteAction}
                          title={t.deleteAction}
                          className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 font-bold">
                <td colSpan={3} className="py-2.5 sm:py-3.5 pl-2.5 sm:pl-4 pr-1.5 sm:pr-2 text-[11px] sm:text-sm text-slate-800 dark:text-slate-200">
                  {isFiltered ? t.filteredTotal : t.grandTotal} ({t.entriesCount(entries.length)})
                </td>
                <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-2 text-right font-mono tabular-nums text-xs sm:text-base text-slate-950 dark:text-white whitespace-nowrap">
                  {formatCleanNumber(isFiltered ? filteredTotalBricks : allTotalBricks)}
                </td>
                <td className="py-2.5 sm:py-3.5 px-1.5 sm:px-2 text-right font-mono tabular-nums text-xs sm:text-base text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  {formatCleanNumber(isFiltered ? filteredTotalAmount : allTotalAmount)}{' '}
                  <span className="text-[10px] sm:text-xs font-sans font-semibold">{t.currencyUnit}</span>
                </td>
                <td className="no-print" />
              </tr>
              {isFiltered && (
                <tr className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                  <td colSpan={3} className="py-2 sm:py-2.5 pl-2.5 sm:pl-4 pr-1.5 sm:pr-2">
                    {t.allEntriesTotal} ({t.entriesCount(allEntriesCount)})
                  </td>
                  <td className="py-2 sm:py-2.5 px-1.5 sm:px-2 text-right font-mono tabular-nums">
                    {formatCleanNumber(allTotalBricks)}
                  </td>
                  <td className="py-2 sm:py-2.5 px-1.5 sm:px-2 text-right font-mono tabular-nums">
                    {formatCleanNumber(allTotalAmount)} {t.currencyUnit}
                  </td>
                  <td className="no-print" />
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};
