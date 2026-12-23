import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  FileUp,
  HardDriveDownload,
  LogOut,
  Monitor,
  Moon,
  Printer,
  RefreshCw,
  Send,
  Smartphone,
  Sun,
  WifiOff,
} from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import { saveBlobToDevice } from '../utils/nativeFileDownload';
import type { TranslationStrings } from '../i18n/translations';
import type { OfflineWorkspaceData } from '../services/localOfflineLedger';
import {
  checkTelegramStatus,
  flushTelegramOutbox,
  getPendingTelegramCount,
  testTelegramConnection,
  type TelegramStatusResult,
} from '../services/telegramPublisher';
import type {
  Language,
  LedgerEntry,
  PaymentRecord,
  TallySheetDoc,
  ThemeMode,
  WorkerProfileDoc,
} from '../types/ledger';
import {
  buildAllSheetsCsvContent,
  normalizeWorkerKey,
  toCalculatedEntries,
} from '../utils/ledger';
import { computeWorkerPaymentSummaries } from '../utils/paidEntriesTracker';
import {
  exportFullLedgerPdf,
  type WorkerDirectoryPdfRow,
} from '../utils/pdfReport';
import { AdminApiPanel } from './AdminApiPanel';
import { AppUpdateSettingsCard } from './AppUpdateSettingsCard';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppUpdateManifest, InstalledAppVersion } from '../utils/appUpdater';

interface SettingsViewProps {
  user: User | null;
  isAdmin?: boolean;
  offlineMode: boolean;
  lang: Language;
  theme: ThemeMode;
  sheets: TallySheetDoc[];
  workers: WorkerProfileDoc[];
  entries: LedgerEntry[];
  payments: PaymentRecord[];
  onLangChange: (lang: Language) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onSignOut: () => void;
  onRestoreBackup: (data: OfflineWorkspaceData) => Promise<void>;
  onAppUpdateFound?: (manifest: AppUpdateManifest, installed: InstalledAppVersion) => void;
  t: TranslationStrings;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  isAdmin = false,
  offlineMode,
  lang,
  theme,
  sheets,
  workers,
  entries,
  payments,
  onLangChange,
  onThemeChange,
  onSignOut,
  onRestoreBackup,
  onAppUpdateFound,
  t,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const { generateAndOpenPdf, isGenerating } = usePdfViewer();

  const [tgStatus, setTgStatus] = useState<TelegramStatusResult | null>(null);
  const [tgChecking, setTgChecking] = useState(false);
  const [tgTesting, setTgTesting] = useState(false);
  const [tgSyncing, setTgSyncing] = useState(false);
  const [tgPendingCount, setTgPendingCount] = useState(() => getPendingTelegramCount());
  const [tgFeedback, setTgFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [desktopMode, setDesktopMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('brick_kiln_desktop_mode_v1') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    if (desktopMode) {
      meta.setAttribute('content', 'width=1180, initial-scale=0.35, user-scalable=yes');
    } else {
      meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
    }
    try {
      window.localStorage.setItem('brick_kiln_desktop_mode_v1', desktopMode ? 'true' : 'false');
    } catch {
      // Ignore storage error
    }
  }, [desktopMode]);

  const refreshTelegramDiagnostics = useCallback(async () => {
    setTgChecking(true);
    try {
      const status = await checkTelegramStatus();
      setTgStatus(status);
      setTgPendingCount(getPendingTelegramCount());
    } finally {
      setTgChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshTelegramDiagnostics();
  }, [refreshTelegramDiagnostics]);

  const workerPdfRows = useMemo<WorkerDirectoryPdfRow[]>(() => {
    const calculated = toCalculatedEntries(entries);
    const paymentSummaryMap = computeWorkerPaymentSummaries(entries, payments);
    const map = new Map<
      string,
      {
        name: string;
        phone: string;
        daysSet: Set<string>;
        totalBricks: number;
        totalAmount: number;
      }
    >();

    for (const w of workers) {
      map.set(w.workerKey, {
        name: w.name,
        phone: w.phone || '',
        daysSet: new Set<string>(),
        totalBricks: 0,
        totalAmount: 0,
      });
    }

    for (const e of calculated) {
      const key = e.workerKey || normalizeWorkerKey(e.name);
      const existing = map.get(key) || {
        name: e.name,
        phone: '',
        daysSet: new Set<string>(),
        totalBricks: 0,
        totalAmount: 0,
      };
      existing.daysSet.add(e.sheetDate);
      existing.totalBricks += e.totalBricks;
      existing.totalAmount =
        Math.round((existing.totalAmount + e.totalAmount) * 100) / 100;
      map.set(key, existing);
    }

    for (const p of payments) {
      const key = p.workerKey || normalizeWorkerKey(p.workerName);
      if (!map.has(key)) {
        map.set(key, {
          name: p.workerName,
          phone: p.workerPhone || '',
          daysSet: new Set<string>(),
          totalBricks: 0,
          totalAmount: 0,
        });
      }
    }

    return Array.from(map.entries())
      .map(([key, row]) => {
        const pay = paymentSummaryMap.get(key);
        const totalPaid = pay?.totalPaid ?? 0;
        const due = Math.round((row.totalAmount - totalPaid) * 100) / 100;
        return {
          name: row.name,
          phone: row.phone,
          dayCount: row.daysSet.size,
          totalBricks: row.totalBricks,
          totalAmount: row.totalAmount,
          totalPaid,
          due,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [workers, entries, payments]);

  const handleTestTelegram = async () => {
    setTgTesting(true);
    setTgFeedback(null);
    try {
      const res = await testTelegramConnection(lang);
      await refreshTelegramDiagnostics();
      if (res.ok) {
        setTgFeedback({
          ok: true,
          text:
            lang === 'bn'
              ? `সফল! বট (@${res.botUsername?.replace(/^@/, '') || 'bot'}) থেকে আপনার Telegram চ্যানেলে টেস্ট মেসেজ পাঠানো হয়েছে।`
              : `Success! Sent a test message from @${res.botUsername?.replace(/^@/, '') || 'bot'} to your Telegram channel.`,
        });
      } else {
        setTgFeedback({
          ok: false,
          text:
            res.error ||
            (lang === 'bn'
              ? 'Telegram-এ পাঠানো যায়নি। সার্ভার Secrets ও বট অ্যাডমিন পারমিশন যাচাই করুন।'
              : 'Failed to send to Telegram. Check server Secrets and channel admin permissions.'),
        });
      }
    } finally {
      setTgTesting(false);
    }
  };

  const handleFlushPendingTelegram = async () => {
    setTgSyncing(true);
    setTgFeedback(null);
    try {
      const summary = await flushTelegramOutbox();
      setTgPendingCount(summary.remainingCount);
      if (summary.sentCount > 0 && summary.remainingCount === 0) {
        setTgFeedback({
          ok: true,
          text:
            lang === 'bn'
              ? `অপেক্ষমাণ সব ${summary.sentCount}টি হিসাব Telegram চ্যানেলে পাঠানো হয়েছে!`
              : `Sent all ${summary.sentCount} pending items to Telegram!`,
        });
      } else if (summary.sentCount > 0) {
        setTgFeedback({
          ok: false,
          text:
            lang === 'bn'
              ? `${summary.sentCount}টি পাঠানো হয়েছে, আরও ${summary.remainingCount}টি বাকি (${summary.lastError || summary.lastErrorCode || ''}).`
              : `Sent ${summary.sentCount}, ${summary.remainingCount} remaining (${summary.lastError || summary.lastErrorCode || ''}).`,
        });
      } else if (summary.remainingCount === 0) {
        setTgFeedback({
          ok: true,
          text:
            lang === 'bn'
              ? 'কোনো অপেক্ষমাণ পোস্ট নেই।'
              : 'No pending posts in queue.',
        });
      } else {
        setTgFeedback({
          ok: false,
          text:
            summary.lastError ||
            (summary.lastErrorCode === 'TELEGRAM_NOT_CONFIGURED'
              ? t.telegramConfiguredMissing
              : lang === 'bn'
              ? 'পোস্ট পাঠানো যায়নি।'
              : 'Could not flush queued posts.'),
        });
      }
    } finally {
      setTgSyncing(false);
    }
  };

  const handleDownloadAll = () => {
    if (sheets.length === 0) return;
    const csv = buildAllSheetsCsvContent(sheets, lang);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const fileName = `brick-kiln-all-sheets-${new Date().toISOString().slice(0, 10)}.csv`;
    void saveBlobToDevice(blob, fileName, 'text/csv');
  };

  const handleExportJsonBackup = () => {
    if (
      sheets.length === 0 &&
      workers.length === 0 &&
      entries.length === 0 &&
      payments.length === 0
    ) {
      return;
    }
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      sheets,
      workers,
      entries,
      payments,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const fileName = `brick-kiln-backup-${new Date().toISOString().slice(0, 10)}.json`;
    void saveBlobToDevice(blob, fileName, 'application/json');
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<OfflineWorkspaceData>;
      const validSheets = Array.isArray(parsed.sheets) ? parsed.sheets : [];
      const validWorkers = Array.isArray(parsed.workers) ? parsed.workers : [];
      const validEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
      const validPayments = Array.isArray(parsed.payments) ? parsed.payments : [];
      if (
        validSheets.length === 0 &&
        validWorkers.length === 0 &&
        validEntries.length === 0 &&
        validPayments.length === 0
      ) {
        setBackupNotice(
          lang === 'bn'
            ? 'ফাইলটিতে কোনো শিট বা হিসাব পাওয়া যায়নি।'
            : 'No ledger data found in file.'
        );
        return;
      }
      await onRestoreBackup({
        sheets: validSheets,
        workers: validWorkers,
        entries: validEntries,
        payments: validPayments,
      });
      setBackupNotice(
        lang === 'bn'
          ? `${validSheets.length}টি শিট সফলভাবে লোড হয়েছে।`
          : `Restored ${validSheets.length} sheets.`
      );
    } catch {
      setBackupNotice(
        lang === 'bn' ? 'সঠিক ব্যাকআপ JSON ফাইল বাছাই করুন।' : 'Invalid JSON backup file.'
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 transition-colors">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {t.settingsTitle}
        </h2>

        {/* Language Selection */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {t.languageLabel}
          </span>
          <div
            role="group"
            aria-label={t.languageLabel}
            className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0"
          >
            <button
              type="button"
              onClick={() => onLangChange('bn')}
              aria-pressed={lang === 'bn'}
              className={`min-h-[40px] px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'bn'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => onLangChange('en')}
              aria-pressed={lang === 'en'}
              className={`min-h-[40px] px-4 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'en'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              English
            </button>
          </div>
        </div>

        {/* Night / Light Mode */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {t.themeLabel}
          </span>
          <div
            role="group"
            aria-label={t.themeLabel}
            className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0"
          >
            <button
              type="button"
              onClick={() => onThemeChange('light')}
              aria-pressed={theme === 'light'}
              className={`min-h-[40px] px-3.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.themeLight}</span>
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('dark')}
              aria-pressed={theme === 'dark'}
              className={`min-h-[40px] px-3.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                theme === 'dark'
                  ? 'bg-slate-700 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.themeDark}</span>
            </button>
          </div>
        </div>

        {/* Mobile / Desktop Mode (OFF by default on mobile) */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200 block">
              {lang === 'bn' ? 'ডেক্সটপ মোড' : 'Desktop Mode'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {lang === 'bn'
                ? 'মোবাইল ভার্সনে ডিফল্টভাবে অফ থাকে'
                : 'OFF by default on mobile'}
            </span>
          </div>
          <div
            role="group"
            aria-label={lang === 'bn' ? 'ডেক্সটপ মোড' : 'Desktop Mode'}
            className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0"
          >
            <button
              type="button"
              onClick={() => setDesktopMode(false)}
              aria-pressed={!desktopMode}
              className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                !desktopMode
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'অফ' : 'Off'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDesktopMode(true)}
              aria-pressed={desktopMode}
              className={`min-h-[40px] px-3 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                desktopMode
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'অন' : 'On'}</span>
            </button>
          </div>
        </div>

        {/* Tools & Backups */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {t.toolsLabel}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void generateAndOpenPdf(() =>
                  exportFullLedgerPdf({
                    sheets,
                    workers: workerPdfRows,
                    lang,
                  })
                )
              }
              disabled={(sheets.length === 0 && workerPdfRows.length === 0) || isGenerating}
              className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 disabled:opacity-40 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-4 h-4" aria-hidden="true" />
              <span>{isGenerating ? t.pdfGenerating : t.downloadFullLedgerPdf}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>{t.printCurrentView}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadAll}
              disabled={sheets.length === 0}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{t.downloadAllCsv}</span>
            </button>

            <button
              type="button"
              onClick={handleExportJsonBackup}
              disabled={sheets.length === 0 && entries.length === 0}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <HardDriveDownload className="w-4 h-4" aria-hidden="true" />
              <span>{lang === 'bn' ? 'JSON ব্যাকআপ সেভ' : 'Export JSON Backup'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-4 h-4" aria-hidden="true" />
              <span>{lang === 'bn' ? 'ব্যাকআপ রিস্টোর' : 'Restore Backup'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleBackupFileSelected(e)}
              className="hidden"
            />

            <PWAInstallButton lang={lang} />
          </div>

          {backupNotice && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {backupNotice}
            </p>
          )}
        </div>

        {/* Telegram Channel Auto-Post Diagnostics & Test */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              <Send className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <span>{t.telegramSectionTitle}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshTelegramDiagnostics()}
              disabled={tgChecking}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${tgChecking ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
            </button>
          </div>

          <div
            className={`rounded-xl border p-3.5 text-xs space-y-2 ${
              tgStatus?.configured
                ? 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900/60 text-sky-950 dark:text-sky-100'
                : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-950 dark:text-amber-100'
            }`}
          >
            <div className="flex items-start gap-2 font-semibold">
              {tgStatus?.configured ? (
                <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div>
                {tgStatus === null
                  ? lang === 'bn'
                    ? 'টেলিগ্রাম স্ট্যাটাস যাচাই হচ্ছে...'
                    : 'Checking Telegram configuration...'
                  : tgStatus.configured
                  ? tgStatus.mode === 'direct'
                    ? lang === 'bn'
                      ? 'টেলিগ্রাম বট চালু আছে (সরাসরি অ্যাপ মোড — সার্ভার ছাড়াই)'
                      : 'Telegram Bot is ready (Direct in-app mode — no server)'
                    : t.telegramConfiguredReady
                  : t.telegramConfiguredMissing}
              </div>
            </div>

            {tgStatus && !tgStatus.configured && (
              <div className="text-[11px] opacity-90 pl-6 space-y-1">
                <div>
                  • <code>TELEGRAM_BOT_TOKEN</code>:{' '}
                  {tgStatus.hasToken
                    ? lang === 'bn'
                      ? 'সেট করা আছে ✓'
                      : 'Set ✓'
                    : lang === 'bn'
                    ? 'নেই (সার্ভার Secrets-এ যোগ করুন)'
                    : 'Missing (add in server Secrets)'}
                </div>
                <div>
                  • <code>TELEGRAM_CHANNEL_ID</code>:{' '}
                  {tgStatus.hasChannelId
                    ? lang === 'bn'
                      ? 'সেট করা আছে ✓'
                      : 'Set ✓'
                    : lang === 'bn'
                    ? 'নেই (@channel_username বা -100... দিন)'
                    : 'Missing (set @channel_username or -100...)'}
                </div>
              </div>
            )}

            {tgStatus && (
              <div className="text-[11px] opacity-90 pl-6">
                •{' '}
                {lang === 'bn' ? 'TextBee SMS API' : 'TextBee SMS API'}:{' '}
                {tgStatus.hasTextBeeApiKey
                  ? lang === 'bn'
                    ? 'সেট আছে ✓'
                    : 'Set ✓'
                  : lang === 'bn'
                  ? 'খালি (এডমিন প্যানেলে সেট করুন)'
                  : 'Not set (configure in Admin Panel)'}
              </div>
            )}

            {tgPendingCount > 0 && (
              <div className="text-[11px] font-semibold pl-6">
                •{' '}
                {lang === 'bn'
                  ? `অপেক্ষমাণ (কিউয়ে জমে আছে): ${tgPendingCount}টি পোস্ট`
                  : `Queued pending posts: ${tgPendingCount}`}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleTestTelegram()}
              disabled={tgTesting}
              className="min-h-[40px] px-4 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {tgTesting
                  ? lang === 'bn'
                    ? 'টেস্ট পাঠানো হচ্ছে...'
                    : 'Sending test...'
                  : t.telegramTestButton}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleFlushPendingTelegram()}
              disabled={tgSyncing}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${tgSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {t.telegramSyncPendingButton}
                {tgPendingCount > 0 ? ` (${tgPendingCount})` : ''}
              </span>
            </button>
          </div>

          {tgFeedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
                tgFeedback.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200'
              }`}
            >
              {tgFeedback.text}
            </div>
          )}
        </div>

        {/* Admin Panel (Password-Protected API Settings) */}
        <AdminApiPanel
          lang={lang}
          onConfigUpdated={() => {
            void refreshTelegramDiagnostics();
            window.dispatchEvent(new CustomEvent('telegram-manual-flush'));
          }}
        />

        {/* Self-Hosted In-App APK Updater */}
        <AppUpdateSettingsCard
          lang={lang}
          onUpdateFound={(manifest, installed) => {
            onAppUpdateFound?.(manifest, installed);
          }}
        />

        {/* Account Section */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
            {t.accountLabel}
          </div>

          {offlineMode || !user ? (
            <div className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4">
              <WifiOff className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'bn' ? 'লোকাল ডিভাইস স্টোরেজ' : 'Local Device Storage'}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {lang === 'bn'
                    ? 'এই ডিভাইসে সরাসরি সব হিসাব, প্রোফাইল ও পেমেন্ট সেভ হচ্ছে — লগইন করার প্রয়োজন নেই।'
                    : 'All sheets, profiles, and payments save directly on this device — no login required.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {user.displayName || user.email}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                  {isAdmin ? ` · ${t.navAdmin}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[42px] px-4 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>{t.signOut}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
