import React, { useMemo, useState } from 'react';
import { Check, ChevronRight, FileDown, Search, User, Wallet } from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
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
  formatCleanNumber,
  normalizeWorkerKey,
  toCalculatedEntries,
} from '../utils/ledger';
import { computePaidEntryIds } from '../utils/paidEntriesTracker';
import {
  exportWorkerProfilePdf,
  exportWorkersDirectoryPdf,
} from '../utils/pdfReport';

interface WorkersDirectoryProps {
  workers: WorkerProfileDoc[];
  allEntries: LedgerEntry[];
  allPayments: PaymentRecord[];
  sheets: TallySheetDoc[];
  lang: Language;
  onSelectWorker: (workerKey: string) => void;
  onPayWorker: (workerKey: string, workerName: string) => void;
  t: TranslationStrings;
}

export const WorkersDirectory: React.FC<WorkersDirectoryProps> = ({
  workers,
  allEntries,
  allPayments,
  sheets,
  lang,
  onSelectWorker,
  onPayWorker,
  t,
}) => {
  const { generateAndOpenPdf } = usePdfViewer();
  const [search, setSearch] = useState('');
  const [bnPhonetic, setBnPhonetic] = useState(lang === 'bn');

  const sheetTitleById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of sheets) {
      map[s.id] = s.title;
    }
    return map;
  }, [sheets]);

  const workerRows = useMemo(() => {
    const calculated = toCalculatedEntries(allEntries);
    const statsByKey = new Map<
      string,
      {
        name: string;
        dates: Set<string>;
        totalBricks: number;
        totalAmount: number;
        totalPaid: number;
        lastDate: string;
      }
    >();

    for (const w of workers) {
      statsByKey.set(w.workerKey, {
        name: w.name,
        dates: new Set<string>(),
        totalBricks: 0,
        totalAmount: 0,
        totalPaid: 0,
        lastDate: w.lastSheetDate || '',
      });
    }

    for (const e of calculated) {
      const key = e.workerKey || normalizeWorkerKey(e.name);
      const current = statsByKey.get(key);
      if (current) {
        current.dates.add(e.sheetDate);
        current.totalBricks = Math.round((current.totalBricks + e.totalBricks) * 1000) / 1000;
        current.totalAmount = Math.round((current.totalAmount + e.totalAmount) * 100) / 100;
        if (e.sheetDate > current.lastDate) current.lastDate = e.sheetDate;
      } else {
        statsByKey.set(key, {
          name: e.name,
          dates: new Set([e.sheetDate]),
          totalBricks: e.totalBricks,
          totalAmount: e.totalAmount,
          totalPaid: 0,
          lastDate: e.sheetDate,
        });
      }
    }

    for (const p of allPayments) {
      const key = p.workerKey || normalizeWorkerKey(p.workerName);
      const current = statsByKey.get(key);
      if (current) {
        current.totalPaid = Math.round((current.totalPaid + p.amount) * 100) / 100;
        if (p.paymentDate > current.lastDate) current.lastDate = p.paymentDate;
      } else {
        statsByKey.set(key, {
          name: p.workerName,
          dates: new Set<string>(),
          totalBricks: 0,
          totalAmount: 0,
          totalPaid: p.amount,
          lastDate: p.paymentDate,
        });
      }
    }

    const profileMap = new Map(workers.map((w) => [w.workerKey, w]));

    const list = Array.from(statsByKey.entries()).map(([workerKey, stat]) => {
      const profile = profileMap.get(workerKey);
      const due = Math.round((stat.totalAmount - stat.totalPaid) * 100) / 100;
      return {
        workerKey,
        name: profile?.name || stat.name,
        phone: profile?.phone || '',
        address: profile?.address || '',
        roleNote: profile?.roleNote || '',
        dayCount: stat.dates.size,
        totalBricks: stat.totalBricks,
        totalAmount: stat.totalAmount,
        totalPaid: stat.totalPaid,
        due,
        lastDate: stat.lastDate,
      };
    });

    list.sort((a, b) => b.totalBricks - a.totalBricks || a.name.localeCompare(b.name));
    return list;
  }, [workers, allEntries, allPayments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return workerRows;
    return workerRows.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.phone.toLowerCase().includes(q) ||
        w.address.toLowerCase().includes(q) ||
        w.roleNote.toLowerCase().includes(q)
    );
  }, [workerRows, search]);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.workersDirectoryTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.workersCount(workerRows.length)} · {t.workersDirectoryHint}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (filtered.length === 0) return;
              void generateAndOpenPdf(() =>
                exportWorkersDirectoryPdf({
                  workers: filtered,
                  lang,
                })
              );
            }}
            disabled={filtered.length === 0}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.downloadWorkersPdf}</span>
          </button>
        </div>

        {workerRows.length > 0 && (
          <div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  inputMode="text"
                  value={search}
                  onInput={(e) => {
                    const v = e.currentTarget.value;
                    setSearch(bnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                  }}
                  onCompositionEnd={(e) => setSearch(e.currentTarget.value)}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchWorkerPlaceholder}
                  className="w-full h-11 pl-10 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600"
                />
              </div>
              <BengaliModeToggle
                enabled={bnPhonetic}
                onToggle={() => setBnPhonetic((prev) => !prev)}
                compact
              />
            </div>
            <BengaliPhoneticSuggestions
              value={search}
              enabled={bnPhonetic}
              onApply={setSearch}
            />
          </div>
        )}
      </div>

      {workerRows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.noWorkersYet}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {t.noMatchTitle}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filtered.map((w) => {
            const isFullyPaid = w.totalPaid > 0 && w.due <= 0;
            const hasPayment = w.totalPaid > 0;
            const profileDoc = workers.find((doc) => doc.workerKey === w.workerKey) || null;

            return (
              <div
                key={w.workerKey}
                className={`p-4 sm:px-5 flex items-center justify-between gap-3 transition-colors ${
                  isFullyPaid
                    ? 'bg-blue-50/75 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/45'
                    : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectWorker(w.workerKey)}
                  className="flex-1 flex items-center justify-between gap-3 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                        isFullyPaid
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isFullyPaid ? (
                        <Check className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <User className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-sm font-bold truncate ${
                            isFullyPaid
                              ? 'text-blue-900 dark:text-blue-200'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {w.name}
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
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        {t.daysCount(w.dayCount)}
                        {w.phone ? ` · ${w.phone}` : ''}
                        {w.lastDate ? ` · ${w.lastDate}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div
                      className={`text-sm font-bold ${
                        isFullyPaid
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatCleanNumber(w.totalAmount)} {t.currencyShort}
                    </div>
                    {w.totalPaid > 0 ? (
                      <div
                        className={`text-[11px] font-semibold ${
                          isFullyPaid
                            ? 'text-blue-700 dark:text-blue-300'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {w.due > 0
                          ? `${t.remainingDueLabel}: ${formatCleanNumber(w.due)} ${t.currencyShort}`
                          : w.due < 0
                          ? `${t.advancePaidLabel}: ${formatCleanNumber(Math.abs(w.due))} ${t.currencyShort}`
                          : `${t.totalPaidLabel}: ${formatCleanNumber(w.totalPaid)} ${t.currencyShort}`}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {formatCleanNumber(w.totalBricks)} {t.bricksUnit}
                      </div>
                    )}
                  </div>
                </button>

                <div className="no-print flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const wEntries = toCalculatedEntries(
                        allEntries.filter(
                          (e) => (e.workerKey || normalizeWorkerKey(e.name)) === w.workerKey
                        )
                      ).sort((a, b) => b.sheetDate.localeCompare(a.sheetDate));
                      const wPayments = allPayments.filter(
                        (p) => (p.workerKey || normalizeWorkerKey(p.workerName)) === w.workerKey
                      );
                      const paidIds = computePaidEntryIds(allEntries, allPayments);
                      void generateAndOpenPdf(() =>
                        exportWorkerProfilePdf({
                          workerName: w.name,
                          profile: profileDoc,
                          periodLabel: t.periodAll,
                          entries: wEntries,
                          payments: wPayments,
                          sheetTitleById,
                          paidEntryIds: paidIds,
                          lifetimeEarned: w.totalAmount,
                          lifetimePaid: w.totalPaid,
                          lang,
                        })
                      );
                    }}
                    title={t.exportPdf}
                    aria-label={`${t.exportPdf} - ${w.name}`}
                    className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t.exportPdf}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPayWorker(w.workerKey, w.name)}
                    className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      isFullyPaid
                        ? 'border-blue-300 dark:border-blue-800 bg-blue-600 text-white hover:bg-blue-700'
                        : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {isFullyPaid ? t.paidBadgeLabel : t.payNowShort}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectWorker(w.workerKey)}
                    aria-label={w.name}
                    className="w-8 h-9 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
