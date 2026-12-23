import { onAuthStateChanged, type User } from 'firebase/auth';
import { Bell, Download, Rocket, Send } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminPanelView } from './components/AdminPanelView';
import { AppUpdateModal } from './components/AppUpdateModal';
import { BottomNav } from './components/BottomNav';
import { BrandMark } from './components/BrandMark';
import { DailyPlateChartSection } from './components/DailyPlateChartSection';
import { EntryForm } from './components/EntryForm';
import { NotificationDrawer } from './components/NotificationDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaymentModal, type PaymentModalTarget } from './components/PaymentModal';
import { PdfPreviewModal } from './components/PdfPreviewModal';
import { RateSettingBar } from './components/RateSettingBar';
import { SettingsView } from './components/SettingsView';
import { SheetDateHeader } from './components/SheetDateHeader';
import { SheetsTabView } from './components/SheetsTabView';
import { TallySheet } from './components/TallySheet';
import { WorkerProfileView } from './components/WorkerProfileView';
import { WorkersDirectory } from './components/WorkersDirectory';
import { PdfViewerProvider } from './contexts/PdfViewerContext';
import {
  auth,
  signOutUser,
} from './firebase';
import { translations } from './i18n/translations';
import {
  addCloudEntry,
  addCloudPayment,
  checkIsAdmin,
  clearCloudSheetEntries,
  createCloudSheet,
  deleteCloudEntry,
  deleteCloudPayment,
  deleteCloudSheet,
  importOfflineDataToCloud,
  saveCloudWorkerBiodata,
  subscribeUserEntries,
  subscribeUserPayments,
  subscribeUserSheets,
  subscribeUserWorkers,
  syncCloudDailyChart,
  updateCloudEntry,
  updateCloudSheetMeta,
  updateUserDefaultRate,
  upsertUserProfile,
} from './services/firestoreLedger';
import {
  hasOfflineData,
  loadOfflineWorkspace,
  offlineAddEntry,
  offlineAddPayment,
  offlineClearSheetEntries,
  offlineCreateNewSheet,
  offlineDeleteEntry,
  offlineDeletePayment,
  offlineDeleteSheet,
  offlineDeleteWorker,
  offlineEnsureSheetForDate,
  offlineSaveWorkerBiodata,
  offlineSyncDailyChart,
  offlineUpdateEntry,
  offlineUpdateSheetMeta,
  offlineUpdateWorkerPhone,
  saveOfflineWorkspace,
  type OfflineWorkspaceData,
} from './services/localOfflineLedger';
import {
  enqueueAndFlushTelegram,
  flushTelegramOutbox,
  formatTelegramStatusMessage,
  getPendingTelegramCount,
} from './services/telegramPublisher';
import type {
  AppNotificationItem,
  Language,
  LedgerEntry,
  PaymentMethod,
  PaymentRecord,
  ReceiptWorkItem,
  TallySheetDoc,
  ThemeMode,
  WorkerProfileDoc,
  WorkspaceTab,
} from './types/ledger';
import {
  calculateAmount,
  calculateBricks,
  clearLegacyLocalEntries,
  formatCleanNumber,
  getDefaultSheetTitle,
  getTodayIsoDate,
  loadLegacyLocalEntries,
  loadStoredLang,
  loadStoredTheme,
  normalizeWorkerKey,
  saveStoredLang,
  saveStoredTheme,
  summarizeByParty,
  toCalculatedEntries,
} from './utils/ledger';
import {
  computePaidEntryIds,
  computeWorkerPaymentSummaries,
  recordPaidEntriesForPayment,
  removePaidEntriesForPayment,
} from './utils/paidEntriesTracker';
import {
  buildPaymentReceiptText,
  loadStoredNotifications,
  saveStoredNotifications,
  triggerDevicePaymentNotification,
} from './utils/paymentNotifications';
import {
  checkForAppUpdate,
  getDismissedVersionCode,
  getInstalledAppVersion,
  loadUpdateConfig,
  sendUpdateDeviceNotification,
  type AppUpdateManifest,
  type InstalledAppVersion,
} from './utils/appUpdater';

const OFFLINE_MODE_PREF_KEY = 'brick_kiln_offline_mode_pref_v1';

export default function App() {
  const [lang, setLang] = useState<Language>(() => loadStoredLang());
  const [theme, setTheme] = useState<ThemeMode>(() => loadStoredTheme());
  const t = translations[lang];

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [offlineMode, setOfflineMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(OFFLINE_MODE_PREF_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('chart');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIsoDate());
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWorkerKey, setSelectedWorkerKey] = useState<string | null>(null);

  const [cloudSheets, setCloudSheets] = useState<TallySheetDoc[]>([]);
  const [cloudWorkers, setCloudWorkers] = useState<WorkerProfileDoc[]>([]);
  const [cloudEntries, setCloudEntries] = useState<LedgerEntry[]>([]);
  const [cloudPayments, setCloudPayments] = useState<PaymentRecord[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [defaultRate, setDefaultRate] = useState<number>(350);

  const [paymentModalTarget, setPaymentModalTarget] =
    useState<PaymentModalTarget | null>(null);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>(() =>
    loadStoredNotifications()
  );
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [paymentToast, setPaymentToast] = useState<AppNotificationItem | null>(null);
  const [telegramNotice, setTelegramNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [offlineData, setOfflineData] = useState<OfflineWorkspaceData>(() =>
    loadOfflineWorkspace()
  );

  const [syncError, setSyncError] = useState<string | null>(null);
  const [autoSyncedCount, setAutoSyncedCount] = useState(0);
  const [legacyBannerDismissed, setLegacyBannerDismissed] = useState(false);
  const [legacyLocalEntries, setLegacyLocalEntries] = useState(() =>
    loadLegacyLocalEntries()
  );

  const [draftTitle, setDraftTitle] = useState<string>(() =>
    getDefaultSheetTitle(getTodayIsoDate(), loadStoredLang())
  );
  const [draftRate, setDraftRate] = useState<number>(350);
  const metaDebounceRef = useRef<number | null>(null);
  const autoSyncAttemptedRef = useRef<string | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateManifest, setUpdateManifest] = useState<AppUpdateManifest | null>(null);
  const [installedAppVersion, setInstalledAppVersion] = useState<InstalledAppVersion>(() =>
    getInstalledAppVersion()
  );
  const lastUpdateCheckMsRef = useRef<number>(0);
  const updateManifestRef = useRef<AppUpdateManifest | null>(null);

  useEffect(() => {
    updateManifestRef.current = updateManifest;
  }, [updateManifest]);

  const notifyAndRecordUpdate = useCallback(
    (
      manifest: AppUpdateManifest,
      installed: InstalledAppVersion,
      options?: { openModal?: boolean; forceDeviceNotif?: boolean }
    ) => {
      setInstalledAppVersion(installed);
      setUpdateManifest(manifest);
      if (options?.openModal !== false) {
        setUpdateModalOpen(true);
      }

      const title =
        lang === 'bn'
          ? `নতুন আপডেট পাওয়া গেছে (v${manifest.versionName})`
          : `New Update Available (v${manifest.versionName})`;
      const fallbackBody =
        lang === 'bn'
          ? `বর্তমান v${installed.versionName} থেকে v${manifest.versionName} ইনস্টল করতে ট্যাপ করুন।`
          : `Tap to update from v${installed.versionName} to v${manifest.versionName}.`;
      const body = manifest.releaseNotes.trim() || fallbackBody;
      const notifId = `app-update-${manifest.versionCode}`;

      setNotifications((prev) => {
        const exists = prev.find((n) => n.id === notifId);
        const updateItem: AppNotificationItem = {
          id: notifId,
          kind: 'update',
          title,
          body,
          workerKey: '',
          workerName: '',
          workerPhone: '',
          amount: 0,
          remainingDue: 0,
          paymentDate: getTodayIsoDate(),
          method: 'other',
          smsText: '',
          updateVersionCode: manifest.versionCode,
          updateVersionName: manifest.versionName,
          createdAtMs: Date.now(),
          read: exists ? exists.read : false,
        };
        const rest = prev.filter((n) => n.id !== notifId);
        const next = [updateItem, ...rest].slice(0, 25);
        saveStoredNotifications(next);
        return next;
      });

      void sendUpdateDeviceNotification({
        title,
        body,
        versionCode: manifest.versionCode,
        force: options?.forceDeviceNotif,
        onOpenUpdate: () => {
          setInstalledAppVersion(installed);
          setUpdateManifest(manifest);
          setUpdateModalOpen(true);
        },
      });
    },
    [lang]
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveStoredTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    saveStoredLang(lang);
  }, [lang]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    try {
      const enabled = window.localStorage.getItem('brick_kiln_desktop_mode_v1') === 'true';
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) {
        meta.setAttribute(
          'content',
          enabled ? 'width=1180, initial-scale=0.35, user-scalable=yes' : 'width=device-width, initial-scale=1.0'
        );
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setOfflineMode(false);
        try {
          window.localStorage.removeItem(OFFLINE_MODE_PREF_KEY);
        } catch {
          // Ignore
        }
        try {
          const [rate, adminStatus] = await Promise.all([
            upsertUserProfile(nextUser, 350),
            checkIsAdmin(nextUser),
          ]);
          setDefaultRate(rate);
          setDraftRate(rate);
          setIsAdmin(adminStatus);
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : String(err));
        }
      } else {
        setIsAdmin(false);
        setCloudSheets([]);
        setCloudWorkers([]);
        setCloudEntries([]);
        setCloudPayments([]);
      }
    });
    return unsub;
  }, []);

  const isUsingOffline = !user && offlineMode;

  const uid = user?.uid ?? null;

  // Subscribe to user's Firestore data when authenticated
  useEffect(() => {
    if (!authReady || !uid) {
      setCloudLoading(false);
      return;
    }
    setCloudLoading(true);
    let firstLoaded = true;
    const unsubSheets = subscribeUserSheets(
      uid,
      (list) => {
        setCloudSheets(list);
        if (firstLoaded) {
          firstLoaded = false;
          setCloudLoading(false);
        }
      },
      (err) => {
        setCloudLoading(false);
        setSyncError(err.message);
      }
    );
    const unsubWorkers = subscribeUserWorkers(uid, setCloudWorkers, (err) =>
      setSyncError(err.message)
    );
    const unsubEntries = subscribeUserEntries(uid, setCloudEntries, (err) =>
      setSyncError(err.message)
    );
    const unsubPayments = subscribeUserPayments(uid, setCloudPayments, (err) =>
      setSyncError(err.message)
    );

    return () => {
      unsubSheets();
      unsubWorkers();
      unsubEntries();
      unsubPayments();
    };
  }, [authReady, uid]);

  // Auto-sync any offline data when user signs into Google while online
  useEffect(() => {
    if (!user || !navigator.onLine) return;
    if (autoSyncAttemptedRef.current === user.uid) return;
    if (!hasOfflineData(offlineData)) return;

    autoSyncAttemptedRef.current = user.uid;
    void (async () => {
      try {
        const count = await importOfflineDataToCloud(user.uid, offlineData);
        if (count > 0) {
          setAutoSyncedCount(count);
          const cleared: OfflineWorkspaceData = {
            sheets: [],
            workers: [],
            entries: [],
            payments: [],
          };
          saveOfflineWorkspace(cleared);
          setOfflineData(cleared);
        }
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : String(err));
      }
    })();
  }, [user, offlineData]);

  // Auto-flush queued Telegram posts on app load, reconnect, foreground resume, and periodic retry
  useEffect(() => {
    let retryTimer: number | null = null;

    const runAutoSync = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (getPendingTelegramCount() === 0) return;
      void flushTelegramOutbox().then((summary) => {
        if (summary.sentCount > 0) {
          showTelegramNotice(
            true,
            lang === 'bn'
              ? `ইন্টারনেট যুক্ত হওয়ায় লোকাল স্টোরেজে থাকা ${summary.sentCount}টি হিসাব Telegram-এ পাঠানো হয়েছে!`
              : `Synced ${summary.sentCount} queued ${summary.sentCount === 1 ? 'post' : 'posts'} to Telegram!`
          );
        } else if (
          summary.remainingCount > 0 &&
          summary.lastErrorCode &&
          summary.lastErrorCode !== 'OFFLINE_NETWORK' &&
          summary.lastErrorCode !== 'TELEGRAM_NETWORK_ERROR'
        ) {
          showTelegramNotice(
            false,
            formatTelegramStatusMessage(
              {
                ok: false,
                code: summary.lastErrorCode,
                error: summary.lastError,
              },
              lang
            )
          );
        }
      });
    };

    const handleOnline = () => {
      runAutoSync();
      if (retryTimer) window.clearTimeout(retryTimer);
      // Follow-up retry in case DNS/socket finishes settling shortly after 'online'
      retryTimer = window.setTimeout(runAutoSync, 2000);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runAutoSync();
      }
    };

    runAutoSync();
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', runAutoSync);
    window.addEventListener('telegram-manual-flush', runAutoSync);
    document.addEventListener('visibilitychange', handleVisibility);
    const intervalId = window.setInterval(runAutoSync, 25000);

    return () => {
      if (retryTimer) window.clearTimeout(retryTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', runAutoSync);
      window.removeEventListener('telegram-manual-flush', runAutoSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [lang]);

  // Silent auto-check for self-hosted APK updates on open, resume, focus, online, and every 30 min
  useEffect(() => {
    let cancelled = false;

    const runUpdateCheck = (force = false) => {
      const cfg = loadUpdateConfig();
      if (!cfg.autoCheckOnOpen || !cfg.manifestUrl) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const now = Date.now();
      if (!force && now - lastUpdateCheckMsRef.current < 2 * 60 * 1000) return;
      lastUpdateCheckMsRef.current = now;

      void checkForAppUpdate(cfg.manifestUrl).then((res) => {
        if (cancelled || !res.ok || !res.hasUpdate || !res.manifest) return;
        const dismissed = getDismissedVersionCode();
        const shouldOpenModal =
          res.manifest.forceUpdate || res.manifest.versionCode > dismissed;
        notifyAndRecordUpdate(res.manifest, res.installed, {
          openModal: shouldOpenModal,
        });
      });
    };

    const timer = window.setTimeout(() => runUpdateCheck(true), 600);
    const intervalId = window.setInterval(() => runUpdateCheck(false), 30 * 60 * 1000);
    const handleOnline = () => runUpdateCheck(false);
    const handleFocus = () => runUpdateCheck(false);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runUpdateCheck(false);
      }
    };
    const handleOpenFromNativeNotif = () => {
      if (updateManifestRef.current) {
        setUpdateModalOpen(true);
        return;
      }
      const cfg = loadUpdateConfig();
      if (cfg.manifestUrl) {
        void checkForAppUpdate(cfg.manifestUrl).then((res) => {
          if (cancelled || !res.ok || !res.hasUpdate || !res.manifest) return;
          setInstalledAppVersion(res.installed);
          setUpdateManifest(res.manifest);
          setUpdateModalOpen(true);
        });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('android-open-update-modal', handleOpenFromNativeNotif);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('android-open-update-modal', handleOpenFromNativeNotif);
    };
  }, [notifyAndRecordUpdate]);

  const sheets = isUsingOffline ? offlineData.sheets : cloudSheets;
  const workers = isUsingOffline ? offlineData.workers : cloudWorkers;
  const allEntries = isUsingOffline ? offlineData.entries : cloudEntries;
  const allPayments = isUsingOffline ? offlineData.payments || [] : cloudPayments;

  const paidEntryIds = useMemo(
    () => computePaidEntryIds(allEntries, allPayments),
    [allEntries, allPayments]
  );

  const workerPaymentMap = useMemo(
    () => computeWorkerPaymentSummaries(allEntries, allPayments),
    [allEntries, allPayments]
  );

  // Match activeSheetId or find sheet for selectedDate
  const activeSheet = useMemo(() => {
    if (activeSheetId) {
      const found = sheets.find((s) => s.id === activeSheetId);
      if (found) return found;
    }
    return sheets.find((s) => s.sheetDate === selectedDate) || null;
  }, [sheets, activeSheetId, selectedDate]);

  useEffect(() => {
    if (activeSheet) {
      setDraftTitle(activeSheet.title);
      setDraftRate(activeSheet.ratePerThousand);
    } else {
      setDraftTitle(getDefaultSheetTitle(selectedDate, lang));
      setDraftRate(defaultRate);
    }
  }, [activeSheet?.id, selectedDate, lang, defaultRate]);

  const currentSheetDate = activeSheet?.sheetDate || selectedDate;
  const currentSheetTitle = draftTitle;
  const currentRate = draftRate;

  const sheetEntries = useMemo(() => {
    if (!activeSheet) return [];
    return allEntries.filter((e) => e.sheetId === activeSheet.id);
  }, [allEntries, activeSheet]);

  const calculatedEntries = useMemo(
    () => toCalculatedEntries(sheetEntries, currentRate),
    [sheetEntries, currentRate]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return calculatedEntries;
    return calculatedEntries.filter((e) => e.name.toLowerCase().includes(q));
  }, [calculatedEntries, searchQuery]);

  const allTotalBricks = useMemo(
    () => calculatedEntries.reduce((sum, e) => sum + e.totalBricks, 0),
    [calculatedEntries]
  );
  const allTotalAmount = useMemo(
    () => calculatedEntries.reduce((sum, e) => sum + e.totalAmount, 0),
    [calculatedEntries]
  );

  const partySummaries = useMemo(
    () => summarizeByParty(calculatedEntries),
    [calculatedEntries]
  );

  const existingNames = useMemo(() => {
    const seen = new Map<string, string>();
    for (const w of workers) {
      const k = normalizeWorkerKey(w.name);
      if (!seen.has(k)) seen.set(k, w.name);
    }
    for (const e of allEntries) {
      const k = normalizeWorkerKey(e.name);
      if (!seen.has(k)) seen.set(k, e.name);
    }
    return Array.from(seen.values());
  }, [workers, allEntries]);

  const selectedWorkerProfile = useMemo(() => {
    if (!selectedWorkerKey) return null;
    return workers.find((w) => w.workerKey === selectedWorkerKey) || null;
  }, [workers, selectedWorkerKey]);

  const selectedWorkerEntries = useMemo(() => {
    if (!selectedWorkerKey) return [];
    return allEntries.filter(
      (e) => (e.workerKey || normalizeWorkerKey(e.name)) === selectedWorkerKey
    );
  }, [allEntries, selectedWorkerKey]);

  const selectedWorkerPayments = useMemo(() => {
    if (!selectedWorkerKey) return [];
    return allPayments.filter(
      (p) => (p.workerKey || normalizeWorkerKey(p.workerName)) === selectedWorkerKey
    );
  }, [allPayments, selectedWorkerKey]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const ensureActiveSheetId = async (): Promise<string> => {
    if (activeSheet) return activeSheet.id;
    if (isUsingOffline) {
      const { next, sheetId } = offlineEnsureSheetForDate(offlineData, {
        sheetDate: selectedDate,
        title: currentSheetTitle,
        ratePerThousand: currentRate,
      });
      setOfflineData(next);
      setActiveSheetId(sheetId);
      return sheetId;
    }
    if (!user) throw new Error('Not signed in');
    const sheetId = await createCloudSheet({
      ownerId: user.uid,
      sheetDate: selectedDate,
      title: currentSheetTitle,
      ratePerThousand: currentRate,
    });
    setActiveSheetId(sheetId);
    return sheetId;
  };

  const handleSignOut = async () => {
    await signOutUser();
    setOfflineMode(true);
    setActiveSheetId(null);
    setWorkspaceTab('chart');
  };

  const scheduleMetaUpdate = (
    nextTitle: string,
    nextDate: string,
    nextRate: number
  ) => {
    if (!activeSheet) return;
    if (isUsingOffline) {
      const next = offlineUpdateSheetMeta(offlineData, activeSheet.id, {
        title: nextTitle,
        sheetDate: nextDate,
        ratePerThousand: nextRate,
      });
      setOfflineData(next);
      return;
    }
    if (metaDebounceRef.current) window.clearTimeout(metaDebounceRef.current);
    const targetSheetId = activeSheet.id;
    const targetEntries = sheetEntries;
    metaDebounceRef.current = window.setTimeout(() => {
      void updateCloudSheetMeta({
        sheetId: targetSheetId,
        title: nextTitle,
        sheetDate: nextDate,
        ratePerThousand: nextRate,
        sheetEntries: targetEntries,
      }).catch((err) =>
        setSyncError(err instanceof Error ? err.message : String(err))
      );
    }, 800);
  };

  const handleTitleChange = (nextTitle: string) => {
    setDraftTitle(nextTitle);
    scheduleMetaUpdate(nextTitle, currentSheetDate, currentRate);
  };

  const handleDateChange = (nextDate: string) => {
    setSelectedDate(nextDate);
    setActiveSheetId(null);
    setSearchQuery('');
  };

  const handleRateChange = (nextRate: number) => {
    setDraftRate(nextRate);
    setDefaultRate(nextRate);
    if (activeSheet) {
      scheduleMetaUpdate(currentSheetTitle, currentSheetDate, nextRate);
    }
    if (user && !isUsingOffline) {
      if (metaDebounceRef.current) {
        // Sheet update also persists rate; additionally update user profile default gently
      }
      void updateUserDefaultRate(user.uid, nextRate).catch(() => {});
    }
  };

  const showTelegramNotice = (ok: boolean, text: string) => {
    setTelegramNotice({ ok, text });
    window.setTimeout(() => {
      setTelegramNotice((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  };

  const handleAddEntry = async (
    name: string,
    qty1: number,
    qty2: number
  ) => {
    try {
      const sheetId = await ensureActiveSheetId();
      const totalBricks = calculateBricks(qty1, qty2);
      const totalAmount = calculateAmount(totalBricks, currentRate);

      if (isUsingOffline) {
        setOfflineData((prev) =>
          offlineAddEntry(prev, {
            sheetId,
            sheetDate: currentSheetDate,
            name,
            qty1,
            qty2,
            ratePerThousand: currentRate,
          })
        );
        void enqueueAndFlushTelegram({
          type: 'entry',
          idempotencyKey: `offline_${sheetId}_${currentSheetDate}_${qty1}_${qty2}_${Date.now()}`,
          lang,
          data: {
            name,
            sheetTitle: currentSheetTitle,
            sheetDate: currentSheetDate,
            qty1,
            qty2,
            totalBricks,
            ratePerThousand: currentRate,
            totalAmount,
          },
        }).then((tgRes) => {
          showTelegramNotice(tgRes.ok, formatTelegramStatusMessage(tgRes, lang));
        });
      } else if (user) {
        const entryId = await addCloudEntry({
          ownerId: user.uid,
          sheetId,
          sheetDate: currentSheetDate,
          ratePerThousand: currentRate,
          name,
          qty1,
          qty2,
          currentEntries: sheetEntries,
        });

        void enqueueAndFlushTelegram({
          type: 'entry',
          idempotencyKey: `entry:${entryId}`,
          lang,
          data: {
            name,
            sheetTitle: currentSheetTitle,
            sheetDate: currentSheetDate,
            qty1,
            qty2,
            totalBricks,
            ratePerThousand: currentRate,
            totalAmount,
          },
        }).then((tgRes) => {
          showTelegramNotice(tgRes.ok, formatTelegramStatusMessage(tgRes, lang));
        });
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateEntry = async (
    entryId: string,
    name: string,
    qty1: number,
    qty2: number
  ) => {
    if (!activeSheet) return;
    try {
      if (isUsingOffline) {
        setOfflineData((prev) =>
          offlineUpdateEntry(prev, {
            sheetId: activeSheet.id,
            sheetDate: currentSheetDate,
            entryId,
            name,
            qty1,
            qty2,
            ratePerThousand: currentRate,
          })
        );
      } else if (user) {
        await updateCloudEntry({
          ownerId: user.uid,
          sheetId: activeSheet.id,
          sheetDate: currentSheetDate,
          entryId,
          name,
          qty1,
          qty2,
          ratePerThousand: currentRate,
          currentEntries: sheetEntries,
        });
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!activeSheet) return;
    try {
      if (isUsingOffline) {
        setOfflineData((prev) =>
          offlineDeleteEntry(prev, {
            sheetId: activeSheet.id,
            entryId,
            ratePerThousand: currentRate,
          })
        );
      } else {
        await deleteCloudEntry({
          sheetId: activeSheet.id,
          entryId,
          ratePerThousand: currentRate,
          currentEntries: sheetEntries,
        });
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearAll = async () => {
    if (!activeSheet) return;
    try {
      if (isUsingOffline) {
        setOfflineData((prev) => offlineClearSheetEntries(prev, activeSheet.id));
      } else {
        await clearCloudSheetEntries({
          sheetId: activeSheet.id,
          currentEntries: sheetEntries,
        });
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLoadSample = async () => {
    const samples =
      lang === 'bn'
        ? [
            { name: 'বিষ্ণু', qty1: 12, qty2: 25 },
            { name: 'রহিম', qty1: 15, qty2: 20 },
            { name: 'করিম', qty1: 10, qty2: 28 },
          ]
        : [
            { name: 'VISHNU', qty1: 12, qty2: 25 },
            { name: 'RAHIM', qty1: 15, qty2: 20 },
            { name: 'KARIM', qty1: 10, qty2: 28 },
          ];
    for (const s of samples) {
      await handleAddEntry(s.name, s.qty1, s.qty2);
    }
  };

  const handleSaveChartToDatabase = async (): Promise<string | void> => {
    try {
      const sheetId = await ensureActiveSheetId();
      if (isUsingOffline) {
        setOfflineData((prev) =>
          offlineSyncDailyChart(prev, {
            sheetId,
            title: currentSheetTitle,
            sheetDate: currentSheetDate,
            ratePerThousand: currentRate,
          })
        );
        if (partySummaries.length > 0) {
          const tgRes = await enqueueAndFlushTelegram({
            type: 'daily_summary',
            idempotencyKey: `summary:${sheetId}:${sheetEntries.length}:${allTotalBricks}:${allTotalAmount}`,
            lang,
            data: {
              sheetTitle: currentSheetTitle,
              sheetDate: currentSheetDate,
              ratePerThousand: currentRate,
              totalBricks: allTotalBricks,
              totalAmount: allTotalAmount,
              parties: partySummaries.map((p) => ({
                name: p.name,
                entryCount: p.entryCount,
                totalBricks: p.totalBricks,
                totalAmount: p.totalAmount,
              })),
            },
          });
          return formatTelegramStatusMessage(tgRes, lang);
        }
        return;
      } else if (user) {
        await syncCloudDailyChart({
          ownerId: user.uid,
          sheetId,
          title: currentSheetTitle,
          sheetDate: currentSheetDate,
          ratePerThousand: currentRate,
          sheetEntries,
        });

        if (partySummaries.length > 0) {
          const tgRes = await enqueueAndFlushTelegram({
            type: 'daily_summary',
            idempotencyKey: `summary:${sheetId}:${sheetEntries.length}:${allTotalBricks}:${allTotalAmount}`,
            lang,
            data: {
              sheetTitle: currentSheetTitle,
              sheetDate: currentSheetDate,
              ratePerThousand: currentRate,
              totalBricks: allTotalBricks,
              totalAmount: allTotalAmount,
              parties: partySummaries.map((p) => ({
                name: p.name,
                entryCount: p.entryCount,
                totalBricks: p.totalBricks,
                totalAmount: p.totalAmount,
              })),
            },
          });
          const msg = formatTelegramStatusMessage(tgRes, lang);
          showTelegramNotice(tgRes.ok, msg);
          return msg;
        }
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateNewSheet = async (title: string, sheetDate: string) => {
    try {
      if (isUsingOffline) {
        const { next, sheetId } = offlineCreateNewSheet(offlineData, {
          sheetDate,
          title,
          ratePerThousand: currentRate,
        });
        setOfflineData(next);
        setSelectedDate(sheetDate);
        setActiveSheetId(sheetId);
        setWorkspaceTab('chart');
      } else if (user) {
        const sheetId = await createCloudSheet({
          ownerId: user.uid,
          sheetDate,
          title,
          ratePerThousand: currentRate,
        });
        setSelectedDate(sheetDate);
        setActiveSheetId(sheetId);
        setWorkspaceTab('chart');
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteSheet = async (sheetId: string) => {
    try {
      if (isUsingOffline) {
        setOfflineData((prev) => offlineDeleteSheet(prev, sheetId));
      } else if (user) {
        await deleteCloudSheet(sheetId, user.uid);
      }
      if (activeSheetId === sheetId) {
        setActiveSheetId(null);
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveBiodata = async (params: {
    workerKey: string;
    name: string;
    phone: string;
    address: string;
    roleNote: string;
    lastSheetDate: string;
  }) => {
    try {
      if (isUsingOffline) {
        setOfflineData((prev) => offlineSaveWorkerBiodata(prev, params));
      } else if (user) {
        await saveCloudWorkerBiodata({
          ownerId: user.uid,
          ...params,
        });
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateWorkerPhone = (params: {
    workerKey: string;
    workerName: string;
    phone: string;
    paymentId?: string;
    dateIso?: string;
  }) => {
    const cleanPhone = params.phone.trim();
    if (!cleanPhone) return;
    if (isUsingOffline) {
      setOfflineData((prev) => offlineUpdateWorkerPhone(prev, params));
    } else if (user) {
      const existing = workers.find(
        (w) => w.workerKey === normalizeWorkerKey(params.workerKey || params.workerName)
      );
      void saveCloudWorkerBiodata({
        ownerId: user.uid,
        workerKey: normalizeWorkerKey(params.workerKey || params.workerName),
        name: existing?.name || params.workerName,
        phone: cleanPhone,
        address: existing?.address || '',
        roleNote: existing?.roleNote || '',
        lastSheetDate: existing?.lastSheetDate || params.dateIso || getTodayIsoDate(),
      }).catch(() => {});
    }
  };

  const handleRestoreBackup = async (data: OfflineWorkspaceData) => {
    if (isUsingOffline) {
      saveOfflineWorkspace(data);
      setOfflineData(data);
    } else if (user) {
      await importOfflineDataToCloud(user.uid, data);
    }
  };

  const handleImportLegacyLocal = async () => {
    if (!user || legacyLocalEntries.length === 0) return;
    try {
      const sheetId = await createCloudSheet({
        ownerId: user.uid,
        sheetDate: getTodayIsoDate(),
        title: getDefaultSheetTitle(getTodayIsoDate(), lang),
        ratePerThousand: currentRate,
      });
      for (const item of legacyLocalEntries) {
        await addCloudEntry({
          ownerId: user.uid,
          sheetId,
          sheetDate: getTodayIsoDate(),
          ratePerThousand: currentRate,
          name: item.name,
          qty1: item.qty1,
          qty2: item.qty2,
          currentEntries: [],
        });
      }
      clearLegacyLocalEntries();
      setLegacyLocalEntries([]);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenWorkerProfile = (workerKey: string) => {
    setSelectedWorkerKey(workerKey);
    setWorkspaceTab('profiles');
  };

  const openPaymentForWorker = (workerKey: string, fallbackName?: string) => {
    const cleanKey = normalizeWorkerKey(workerKey || fallbackName || 'worker');
    const profile = workers.find((w) => w.workerKey === cleanKey);
    const workerEntryRows = toCalculatedEntries(
      allEntries.filter(
        (e) => (e.workerKey || normalizeWorkerKey(e.name)) === cleanKey
      )
    );
    const totalEarned =
      Math.round(
        workerEntryRows.reduce((sum, e) => sum + e.totalAmount, 0) * 100
      ) / 100;
    const workerPaymentRows = allPayments.filter(
      (p) => (p.workerKey || normalizeWorkerKey(p.workerName)) === cleanKey
    );
    const totalPaid =
      Math.round(
        workerPaymentRows.reduce((sum, p) => sum + p.amount, 0) * 100
      ) / 100;
    const displayName =
      profile?.name ||
      workerEntryRows[0]?.name ||
      workerPaymentRows[0]?.workerName ||
      fallbackName ||
      cleanKey;

    const sheetTitleById: Record<string, string> = {};
    for (const s of sheets) {
      sheetTitleById[s.id] = s.title;
    }

    setPaymentModalTarget({
      workerKey: cleanKey,
      workerName: displayName,
      workerPhone: profile?.phone || workerPaymentRows[0]?.workerPhone || '',
      totalEarned,
      totalPaid,
      workerEntries: workerEntryRows,
      sheetTitleById,
    });
  };

  const handleSubmitPayment = async (params: {
    workerKey: string;
    workerName: string;
    workerPhone: string;
    amount: number;
    paymentDate: string;
    method: PaymentMethod;
    note: string;
    totalEarned: number;
    totalPaidBefore: number;
    workItems: ReceiptWorkItem[];
    selectedEntryIds?: string[];
    postToTelegram?: boolean;
    deductionAmount?: number;
    remainingDueOverride?: number;
  }): Promise<PaymentRecord> => {
    let savedPayment: PaymentRecord;
    if (isUsingOffline) {
      const { next, payment } = offlineAddPayment(offlineData, params);
      setOfflineData(next);
      savedPayment = payment;
    } else if (user) {
      savedPayment = await addCloudPayment({
        ownerId: user.uid,
        ...params,
      });
    } else {
      throw new Error('Not signed in');
    }

    if (params.selectedEntryIds && params.selectedEntryIds.length > 0) {
      recordPaidEntriesForPayment(savedPayment.id, params.selectedEntryIds);
    }

    const totalPaidAfter =
      Math.round((params.totalPaidBefore + savedPayment.amount) * 100) / 100;
    const autoRemainingDue =
      Math.round((params.totalEarned - totalPaidAfter) * 100) / 100;
    const remainingDue =
      typeof params.remainingDueOverride === 'number' &&
      Number.isFinite(params.remainingDueOverride)
        ? Math.round(params.remainingDueOverride * 100) / 100
        : autoRemainingDue;
    const deductionAmount =
      typeof params.deductionAmount === 'number' && params.deductionAmount > 0
        ? Math.round(params.deductionAmount * 100) / 100
        : 0;

    if (params.postToTelegram) {
      void enqueueAndFlushTelegram({
        type: 'payment',
        idempotencyKey: `payment:${savedPayment.id}`,
        lang,
        data: {
          workerName: savedPayment.workerName,
          workerPhone: savedPayment.workerPhone,
          amount: savedPayment.amount,
          paymentDate: savedPayment.paymentDate,
          note: savedPayment.note,
          totalEarned: params.totalEarned,
          totalPaidAfter,
          remainingDue,
          workItems: params.workItems,
        },
      }).then((tgRes) => {
        showTelegramNotice(tgRes.ok, formatTelegramStatusMessage(tgRes, lang));
      });
    }

    const smsText = buildPaymentReceiptText({
      workerName: savedPayment.workerName,
      amount: savedPayment.amount,
      deductionAmount,
      paymentDate: savedPayment.paymentDate,
      method: savedPayment.method,
      note: savedPayment.note,
      totalEarned: params.totalEarned,
      totalPaidAfter,
      remainingDue,
      workItems: params.workItems,
      lang,
    });

    const notifTitle = t.paymentSavedBanner(
      savedPayment.workerName,
      formatCleanNumber(savedPayment.amount)
    );
    const notifBody =
      params.totalEarned > 0
        ? remainingDue < 0
          ? `${t.advancePaidLabel}: ${formatCleanNumber(Math.abs(remainingDue))} ${t.currencyUnit}`
          : `${t.remainingDueLabel}: ${formatCleanNumber(remainingDue)} ${t.currencyUnit}`
        : `${savedPayment.paymentDate}`;

    const notifItem: AppNotificationItem = {
      id: savedPayment.id,
      title: notifTitle,
      body: notifBody,
      workerKey: savedPayment.workerKey,
      workerName: savedPayment.workerName,
      workerPhone: savedPayment.workerPhone,
      amount: savedPayment.amount,
      remainingDue,
      paymentDate: savedPayment.paymentDate,
      method: savedPayment.method,
      smsText,
      createdAtMs: Date.now(),
      read: false,
    };

    setNotifications((prev) => {
      const next = [notifItem, ...prev].slice(0, 25);
      saveStoredNotifications(next);
      return next;
    });
    setPaymentToast(notifItem);
    window.setTimeout(() => {
      setPaymentToast((curr) => (curr?.id === notifItem.id ? null : curr));
    }, 6000);
    void triggerDevicePaymentNotification(notifTitle, notifBody);

    return savedPayment;
  };

  const handleDeletePayment = async (paymentId: string) => {
    try {
      if (isUsingOffline) {
        setOfflineData((prev) => offlineDeletePayment(prev, paymentId));
      } else {
        await deleteCloudPayment(paymentId);
      }
      removePaidEntriesForPayment(paymentId);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteEntryFromProfile = async (
    sheetId: string,
    entryId: string,
    ratePerThousand: number
  ) => {
    try {
      if (isUsingOffline) {
        setOfflineData((prev) =>
          offlineDeleteEntry(prev, {
            sheetId,
            entryId,
            ratePerThousand,
          })
        );
      } else {
        const targetSheetEntries = allEntries.filter((e) => e.sheetId === sheetId);
        await deleteCloudEntry({
          sheetId,
          entryId,
          ratePerThousand,
          currentEntries: targetSheetEntries,
        });
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteWorkerProfile = async (workerKey: string) => {
    const cleanKey = normalizeWorkerKey(workerKey);
    try {
      if (isUsingOffline) {
        const matchedPaymentIds = allPayments
          .filter((p) => (p.workerKey || normalizeWorkerKey(p.workerName)) === cleanKey)
          .map((p) => p.id);
        setOfflineData((prev) => offlineDeleteWorker(prev, cleanKey));
        for (const pid of matchedPaymentIds) {
          removePaidEntriesForPayment(pid);
        }
      } else {
        const matchingEntries = allEntries.filter(
          (e) => (e.workerKey || normalizeWorkerKey(e.name)) === cleanKey
        );
        const matchingPayments = allPayments.filter(
          (p) => (p.workerKey || normalizeWorkerKey(p.workerName)) === cleanKey
        );
        for (const entry of matchingEntries) {
          const sheetRows = allEntries.filter((e) => e.sheetId === entry.sheetId);
          await deleteCloudEntry({
            sheetId: entry.sheetId,
            entryId: entry.id,
            ratePerThousand: entry.ratePerThousand,
            currentEntries: sheetRows,
          });
        }
        for (const payment of matchingPayments) {
          await deleteCloudPayment(payment.id);
          removePaidEntriesForPayment(payment.id);
        }
      }
      setSelectedWorkerKey(null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : String(err));
    }
  };

  const navLinks: { id: WorkspaceTab; label: string }[] = [
    { id: 'chart', label: t.navDailyChart },
    { id: 'sheets', label: t.navSheets },
    { id: 'profiles', label: t.navProfiles },
    { id: 'admin', label: t.navAdmin },
    { id: 'settings', label: t.navSettings },
  ];

  return (
    <PdfViewerProvider>
      <div className="app-shell-print-hide min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Clean 3-Zone Top Bar */}
      <header className="no-print sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto h-12 sm:h-14 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('chart');
              setSelectedWorkerKey(null);
            }}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BrandMark size="sm" alt={t.brandTitle} />
            <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
              {t.brandTitle}
            </span>
          </button>

          {/* Zone 2: Desktop Single-Line Nav Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 text-sm font-semibold"
          >
            {navLinks.map((item) => {
              const active = workspaceTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setWorkspaceTab(item.id);
                    if (item.id !== 'profiles') setSelectedWorkerKey(null);
                  }}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-orange-600 text-orange-700 dark:text-orange-400'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Notification Bell & Language Switch */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifDrawerOpen(true);
                setNotifications((prev) => {
                  const next = prev.map((n) => ({ ...n, read: true }));
                  saveStoredNotifications(next);
                  return next;
                });
              }}
              aria-label={t.notificationsTitle}
              title={t.notificationsTitle}
              className="relative w-8 h-8 sm:w-[38px] sm:h-[38px] rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              {unreadNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] sm:min-w-[17px] sm:h-[17px] px-1 rounded-full bg-orange-600 text-white text-[9px] sm:text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
              title={lang === 'bn' ? 'ইংরেজি ভাষায় পরিবর্তন করুন' : 'Switch to Bengali'}
              aria-label={lang === 'bn' ? 'ভাষা পরিবর্তন: বাংলা' : 'Language: English'}
              className="min-h-[32px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-lg sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] sm:text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className={lang === 'bn' ? 'text-orange-600 dark:text-orange-400' : 'opacity-60'}>
                বাংলা
              </span>
              <span className="text-slate-300 dark:text-slate-600">/</span>
              <span className={lang === 'en' ? 'text-orange-600 dark:text-orange-400' : 'opacity-60'}>
                EN
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-2.5 sm:px-6 pt-3 sm:pt-5 pb-20 md:pb-12 space-y-2.5 sm:space-y-4">
        {/* Legacy Browser Entries Banner */}
        {!isUsingOffline && !legacyBannerDismissed && legacyLocalEntries.length > 0 && (
          <div className="no-print bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {t.importLocalBanner(legacyLocalEntries.length)}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleImportLegacyLocal()}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {t.importLocalButton}
              </button>
              <button
                type="button"
                onClick={() => setLegacyBannerDismissed(true)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer"
              >
                {t.dismissImport}
              </button>
            </div>
          </div>
        )}

        {/* Auto Cloud Sync Confirmation */}
        {autoSyncedCount > 0 && (
          <div
            role="status"
            className="no-print bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/70 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200"
          >
            <span>
              {lang === 'bn'
                ? `অফলাইনে সংরক্ষিত ${autoSyncedCount}টি শিট স্বয়ংক্রিয়ভাবে Firebase ক্লাউডে সিঙ্ক হয়েছে।`
                : `${autoSyncedCount} offline ${autoSyncedCount === 1 ? 'sheet' : 'sheets'} synced to Firebase Cloud.`}
            </span>
            <button
              type="button"
              onClick={() => setAutoSyncedCount(0)}
              className="px-3 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 font-semibold shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'ঠিক আছে' : 'OK'}
            </button>
          </div>
        )}

        {/* Available App Update Banner (stays accessible after tapping Later) */}
        {updateManifest && !updateModalOpen && (
          <div
            role="status"
            className="no-print bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/70 rounded-xl sm:rounded-2xl px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2.5 text-xs text-orange-950 dark:text-orange-100"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Rocket className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0 truncate">
                <span className="font-bold">
                  {lang === 'bn'
                    ? `নতুন আপডেট আছে: v${updateManifest.versionName}`
                    : `Update available: v${updateManifest.versionName}`}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUpdateModalOpen(true)}
              className="min-h-[30px] sm:min-h-[34px] px-2.5 sm:px-3.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'আপডেট করুন' : 'Update'}</span>
            </button>
          </div>
        )}

        {/* Live Payment Notification Banner */}
        {paymentToast && (
          <div
            role="status"
            className="no-print bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900/70 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <span className="font-bold">{paymentToast.title}</span>
                <span className="text-emerald-700 dark:text-emerald-300"> · {paymentToast.body}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPaymentToast(null)}
              className="px-3 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 font-semibold shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'ঠিক আছে' : 'OK'}
            </button>
          </div>
        )}

        {/* Telegram Publish Status Banner */}
        {telegramNotice && (
          <div
            role="status"
            className={`no-print rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs border ${
              telegramNotice.ok
                ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-900/70 text-sky-900 dark:text-sky-200'
                : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-900/70 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="font-medium break-words">{telegramNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setTelegramNotice(null)}
              className="px-3 py-1 rounded-lg border border-current/25 bg-white/80 dark:bg-slate-900 font-semibold shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'ঠিক আছে' : 'OK'}
            </button>
          </div>
        )}

        {/* Sync Error Alert */}
        {syncError && (
          <div
            role="alert"
            className="no-print bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900/70 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800 dark:text-red-300"
          >
            <span className="break-words">
              <strong>{t.syncErrorTitle}:</strong> {syncError}
            </span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 font-medium shrink-0 cursor-pointer"
            >
              {t.cancel}
            </button>
          </div>
        )}

        {workspaceTab === 'chart' && (
          <div className="grid grid-cols-1 lg:grid-cols-[410px_1fr] gap-5 items-start">
            <div className="space-y-4">
              <SheetDateHeader
                title={currentSheetTitle}
                sheetDate={currentSheetDate}
                lang={lang}
                onTitleChange={handleTitleChange}
                onDateChange={handleDateChange}
                t={t}
              />
              <RateSettingBar
                rate={currentRate}
                onRateChange={handleRateChange}
                t={t}
              />
              <EntryForm
                rate={currentRate}
                existingNames={existingNames}
                onAddEntry={(n, q1, q2) => handleAddEntry(n, q1, q2)}
                t={t}
              />
            </div>

            <div className="space-y-4 min-w-0">
              <TallySheet
                entries={filteredEntries}
                allEntriesCount={sheetEntries.length}
                allTotalBricks={allTotalBricks}
                allTotalAmount={allTotalAmount}
                rate={currentRate}
                lang={lang}
                sheetTitle={currentSheetTitle}
                sheetDate={currentSheetDate}
                loading={!isUsingOffline && cloudLoading}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                onUpdateEntry={(id, n, q1, q2) => void handleUpdateEntry(id, n, q1, q2)}
                onDeleteEntry={(id) => void handleDeleteEntry(id)}
                onClearAll={() => void handleClearAll()}
                onLoadSample={() => void handleLoadSample()}
                onOpenWorkerProfile={handleOpenWorkerProfile}
                paidEntryIds={paidEntryIds}
                t={t}
              />
              <DailyPlateChartSection
                summaries={partySummaries}
                sheetTitle={currentSheetTitle}
                sheetDate={currentSheetDate}
                totalBricks={allTotalBricks}
                totalAmount={allTotalAmount}
                lang={lang}
                hasEntries={sheetEntries.length > 0}
                allEntries={allEntries}
                sheetEntries={sheetEntries}
                allPayments={allPayments}
                workers={workers}
                onSaveChartToDatabase={handleSaveChartToDatabase}
                onOpenWorkerProfile={handleOpenWorkerProfile}
                onPayWorker={(k, name) => openPaymentForWorker(k, name)}
                workerPaymentMap={workerPaymentMap}
                paidEntryIds={paidEntryIds}
                t={t}
              />
            </div>
          </div>
        )}

        {workspaceTab === 'sheets' && (
          <SheetsTabView
            sheets={sheets}
            allEntries={allEntries}
            allPayments={allPayments}
            workers={workers}
            activeSheetId={activeSheet?.id || activeSheetId}
            loading={!isUsingOffline && cloudLoading}
            lang={lang}
            onSelectSheet={(id) => {
              const target = sheets.find((s) => s.id === id);
              if (target) setSelectedDate(target.sheetDate);
              setActiveSheetId(id);
              setSearchQuery('');
              setWorkspaceTab('chart');
            }}
            onNewSheet={handleCreateNewSheet}
            onDeleteSheet={handleDeleteSheet}
            t={t}
          />
        )}

        {workspaceTab === 'profiles' &&
          (selectedWorkerKey ? (
            <WorkerProfileView
              workerKey={selectedWorkerKey}
              workerProfile={selectedWorkerProfile}
              workerEntries={selectedWorkerEntries}
              workerPayments={selectedWorkerPayments}
              sheets={sheets}
              paidEntryIds={paidEntryIds}
              lang={lang}
              onBackToDirectory={() => setSelectedWorkerKey(null)}
              onOpenSheet={(sheetId) => {
                const target = sheets.find((s) => s.id === sheetId);
                if (target) setSelectedDate(target.sheetDate);
                setActiveSheetId(sheetId);
                setWorkspaceTab('chart');
              }}
              onOpenPaymentModal={() =>
                openPaymentForWorker(
                  selectedWorkerKey,
                  selectedWorkerProfile?.name || selectedWorkerEntries[0]?.name
                )
              }
              onDeletePayment={handleDeletePayment}
              onDeleteEntry={handleDeleteEntryFromProfile}
              onDeleteWorker={handleDeleteWorkerProfile}
              onSaveBiodata={handleSaveBiodata}
              t={t}
            />
          ) : (
            <WorkersDirectory
              workers={workers}
              allEntries={allEntries}
              allPayments={allPayments}
              sheets={sheets}
              lang={lang}
              onSelectWorker={(key) => setSelectedWorkerKey(key)}
              onPayWorker={(k, name) => openPaymentForWorker(k, name)}
              t={t}
            />
          ))}

        {workspaceTab === 'admin' && (
          <AdminPanelView
            user={user}
            isAdmin={isAdmin}
            offlineMode={isUsingOffline}
            lang={lang}
            localSheets={sheets}
            localWorkers={workers}
            localEntries={allEntries}
            localPayments={allPayments}
            onOpenLocalSheet={(sheetId) => {
              const target = sheets.find((s) => s.id === sheetId);
              if (target) setSelectedDate(target.sheetDate);
              setActiveSheetId(sheetId);
              setSearchQuery('');
              setWorkspaceTab('chart');
            }}
            onSaveWorkerBiodata={handleSaveBiodata}
            onOpenWorkerProfile={handleOpenWorkerProfile}
            t={t}
          />
        )}

        {workspaceTab === 'settings' && (
          <SettingsView
            user={user}
            isAdmin={isAdmin}
            offlineMode={isUsingOffline}
            lang={lang}
            theme={theme}
            sheets={sheets}
            workers={workers}
            entries={allEntries}
            payments={allPayments}
            onLangChange={setLang}
            onThemeChange={setTheme}
            onSignOut={() => void handleSignOut()}
            onRestoreBackup={handleRestoreBackup}
            onAppUpdateFound={(manifest, installed) => {
              notifyAndRecordUpdate(manifest, installed, {
                openModal: true,
                forceDeviceNotif: true,
              });
            }}
            t={t}
          />
        )}
      </main>

      <PaymentModal
        target={paymentModalTarget}
        alreadyPaidEntryIds={paidEntryIds}
        lang={lang}
        canPostTelegram={true}
        onClose={() => setPaymentModalTarget(null)}
        onSubmitPayment={handleSubmitPayment}
        onUpdateWorkerPhone={handleUpdateWorkerPhone}
        t={t}
      />

      <NotificationDrawer
        open={notifDrawerOpen}
        notifications={notifications}
        lang={lang}
        onClose={() => setNotifDrawerOpen(false)}
        onMarkAllRead={() => {
          setNotifications((prev) => {
            const next = prev.map((n) => ({ ...n, read: true }));
            saveStoredNotifications(next);
            return next;
          });
        }}
        onClearAll={() => {
          setNotifications([]);
          saveStoredNotifications([]);
        }}
        onOpenWorkerProfile={handleOpenWorkerProfile}
        onOpenUpdateModal={
          updateManifest
            ? () => setUpdateModalOpen(true)
            : () => {
                const cfg = loadUpdateConfig();
                if (cfg.manifestUrl) {
                  void checkForAppUpdate(cfg.manifestUrl).then((res) => {
                    if (res.ok && res.hasUpdate && res.manifest) {
                      notifyAndRecordUpdate(res.manifest, res.installed, { openModal: true });
                    }
                  });
                }
              }
        }
        t={t}
      />

      <BottomNav
        activeTab={workspaceTab}
        onSelectTab={(tab) => {
          setWorkspaceTab(tab);
          if (tab !== 'profiles') setSelectedWorkerKey(null);
        }}
        t={t}
      />

      <OfflineIndicator lang={lang} />
    </div>
    <AppUpdateModal
      open={updateModalOpen}
      manifest={updateManifest}
      installed={installedAppVersion}
      lang={lang}
      onClose={() => setUpdateModalOpen(false)}
    />
    <PdfPreviewModal t={t} />
    </PdfViewerProvider>
  );
}
