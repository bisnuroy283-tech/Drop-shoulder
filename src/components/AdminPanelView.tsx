import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { Calendar, FileDown, Search } from 'lucide-react';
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
  TallySheetDoc,
  UserAccountDoc,
  WorkerProfileDoc,
} from '../types/ledger';
import {
  formatCleanNumber,
  formatMonthKeyLabel,
  formatSheetDateParts,
  toCalculatedEntries,
} from '../utils/ledger';
import { exportAllSheetsPdf, exportDailyTallyPdf } from '../utils/pdfReport';

interface AdminPanelViewProps {
  user: User | null;
  isAdmin: boolean;
  offlineMode: boolean;
  lang: Language;
  localSheets: TallySheetDoc[];
  localWorkers: WorkerProfileDoc[];
  localEntries: LedgerEntry[];
  onOpenLocalSheet: (sheetId: string) => void;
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
  onOpenLocalSheet,
  t,
}) => {
  const [globalSheets, setGlobalSheets] = useState<TallySheetDoc[]>([]);
  const [globalWorkers, setGlobalWorkers] = useState<WorkerProfileDoc[]>([]);
  const [globalEntries, setGlobalEntries] = useState<LedgerEntry[]>([]);
  const [globalUsers, setGlobalUsers] = useState<UserAccountDoc[]>([]);

  const [ownerFilter, setOwnerFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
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
              {t.sheetsCount(filteredSheets.length)} · {t.workersCount(effectiveWorkers.length)} ·{' '}
              {t.entriesCount(effectiveEntries.length)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (filteredSheets.length === 0) return;
              void generateAndOpenPdf(() => exportAllSheetsPdf(filteredSheets, lang));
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
              {effectiveWorkers.length}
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

        {/* Filters */}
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
                                          lang,
                                        })
                                      : exportAllSheetsPdf([s], lang)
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
