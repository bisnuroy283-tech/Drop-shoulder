import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { Language } from '../types/ledger';
import {
  buildUpdateManifestJson,
  checkForAppUpdate,
  getInstalledAppVersion,
  getNotificationPermissionState,
  isNativeUpdaterAvailable,
  loadUpdateConfig,
  normalizeDirectApkUrl,
  normalizeDirectDownloadUrl,
  openInstallPermissionSettings,
  requestAppNotificationPermission,
  saveUpdateConfig,
  sendUpdateDeviceNotification,
  validateStrictHttpsUrl,
  type AppUpdateManifest,
  type InstalledAppVersion,
} from '../utils/appUpdater';
import { saveBlobToDevice } from '../utils/nativeFileDownload';

interface AppUpdateSettingsCardProps {
  lang: Language;
  onUpdateFound: (manifest: AppUpdateManifest, installed: InstalledAppVersion) => void;
}

export const AppUpdateSettingsCard: React.FC<AppUpdateSettingsCardProps> = ({
  lang,
  onUpdateFound,
}) => {
  const installed = getInstalledAppVersion();
  const isNative = isNativeUpdaterAvailable();

  const [manifestUrl, setManifestUrl] = useState(() => loadUpdateConfig().manifestUrl);
  const [autoCheck, setAutoCheck] = useState(() => loadUpdateConfig().autoCheckOnOpen);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | undefined>(
    () => loadUpdateConfig().lastCheckedAt
  );
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Admin JSON generator state
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [genVersionCode, setGenVersionCode] = useState(() =>
    String(installed.versionCode + 1)
  );
  const [genVersionName, setGenVersionName] = useState(() => {
    const parts = installed.versionName.split('.').map((p) => Number(p) || 0);
    if (parts.length === 3) {
      return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
    }
    return '1.0.1';
  });
  const [genDownloadUrl, setGenDownloadUrl] = useState('');
  const [genReleaseNotes, setGenReleaseNotes] = useState('');
  const [genForceUpdate, setGenForceUpdate] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [notifPerm, setNotifPerm] = useState<
    'granted' | 'denied' | 'default' | 'unsupported'
  >(() => getNotificationPermissionState());
  const [testingNotif, setTestingNotif] = useState(false);

  const manifestInputRef = useRef<HTMLInputElement>(null);
  const apkUrlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const cfg = loadUpdateConfig();
    if (cfg.manifestUrl && !manifestUrl) {
      setManifestUrl(cfg.manifestUrl);
    }
  }, [manifestUrl]);

  useEffect(() => {
    const syncPerm = () => setNotifPerm(getNotificationPermissionState());
    window.addEventListener('focus', syncPerm);
    document.addEventListener('visibilitychange', syncPerm);
    return () => {
      window.removeEventListener('focus', syncPerm);
      document.removeEventListener('visibilitychange', syncPerm);
    };
  }, []);

  const handleEnableNotifications = async () => {
    const granted = await requestAppNotificationPermission();
    const state = granted ? 'granted' : getNotificationPermissionState();
    setNotifPerm(state);
    setFeedback({
      ok: granted,
      text: granted
        ? lang === 'bn'
          ? 'আপডেট নোটিফিকেশন চালু হয়েছে ✓ নতুন ভার্সন এলেই আপনার ফোনে নোটিফিকেশন যাবে।'
          : 'Update notifications enabled ✓ You will be notified when a new version is available.'
        : lang === 'bn'
        ? 'নোটিফিকেশন পারমিশন চালু করা হয়নি। ফোনের Settings → Apps → Notifications থেকে চালু করুন।'
        : 'Notification permission was not granted. Enable it from device Settings → Apps → Notifications.',
    });
  };

  const handleSendTestNotification = async () => {
    setTestingNotif(true);
    try {
      if (getNotificationPermissionState() !== 'granted') {
        const granted = await requestAppNotificationPermission();
        setNotifPerm(granted ? 'granted' : getNotificationPermissionState());
        if (!granted) {
          setFeedback({
            ok: false,
            text:
              lang === 'bn'
                ? 'টেস্ট নোটিফিকেশন পাঠাতে আগে নোটিফিকেশন পারমিশন চালু করুন।'
                : 'Enable notification permission first to send a test notification.',
          });
          return;
        }
      }
      const sent = await sendUpdateDeviceNotification({
        title:
          lang === 'bn'
            ? `টেস্ট আপডেট নোটিফিকেশন (v${installed.versionName})`
            : `Test Update Notification (v${installed.versionName})`,
        body:
          lang === 'bn'
            ? 'নোটিফিকেশন সিস্টেম সঠিকভাবে কাজ করছে ✓ নতুন আপডেট এলে এভাবেই মেসেজ আসবে।'
            : 'Update notifications are working ✓ New updates will notify you just like this.',
        versionCode: 0,
        force: true,
      });
      setFeedback({
        ok: sent,
        text: sent
          ? lang === 'bn'
            ? 'টেস্ট নোটিফিকেশন পাঠানো হয়েছে ✓ ফোনের নোটিফিকেশন বার দেখুন।'
            : 'Test notification sent ✓ Check your device notification bar.'
          : lang === 'bn'
          ? 'এই ব্রাউজারে ডিভাইস নোটিফিকেশন পাঠানো যায়নি — ইন-অ্যাপ বেল ও ব্যানার চালু আছে।'
          : 'Device notification is unavailable here — in-app bell and banner alerts are active.',
      });
    } finally {
      setTestingNotif(false);
    }
  };

  const readCurrentManifestInput = (): string => {
    return (manifestInputRef.current?.value ?? manifestUrl).trim();
  };

  const handleSaveSettings = () => {
    const raw = readCurrentManifestInput();
    if (raw && !validateStrictHttpsUrl(raw)) {
      setFeedback({
        ok: false,
        text:
          lang === 'bn'
            ? 'শুধুমাত্র নিরাপদ https:// JSON লিংক দিন (যেমন GitHub raw বা সার্ভার লিংক)।'
            : 'Please enter a valid https:// JSON URL.',
      });
      return;
    }
    const saved = saveUpdateConfig({
      manifestUrl: raw,
      autoCheckOnOpen: autoCheck,
      lastCheckedAt,
    });
    setManifestUrl(saved.manifestUrl);
    setFeedback({
      ok: true,
      text:
        raw
          ? lang === 'bn'
            ? 'আপডেট JSON লিংক সেভ হয়েছে। এখন অ্যাপ চালু করলেই নতুন আপডেট চেক করবে।'
            : 'Update JSON URL saved. The app will automatically check for updates on open.'
          : lang === 'bn'
          ? 'আপডেট লিংক খালি রাখা হয়েছে।'
          : 'Update URL cleared.',
    });
  };

  const handleCheckNow = async () => {
    const raw = readCurrentManifestInput();
    if (!raw) {
      setFeedback({
        ok: false,
        text:
          lang === 'bn'
            ? 'প্রথমে আপনার update.json ফাইলের https:// লিংক দিয়ে সেভ করুন।'
            : 'Please enter your update.json https:// URL first.',
      });
      return;
    }
    if (!validateStrictHttpsUrl(raw)) {
      setFeedback({
        ok: false,
        text:
          lang === 'bn'
            ? 'শুধুমাত্র নিরাপদ https:// লিংক ব্যবহার করা যাবে।'
            : 'Only valid https:// URLs are allowed.',
      });
      return;
    }

    setChecking(true);
    setFeedback(null);
    try {
      const normalized = normalizeDirectDownloadUrl(raw) || raw;
      saveUpdateConfig({
        manifestUrl: raw,
        autoCheckOnOpen: autoCheck,
        lastCheckedAt,
      });
      const result = await checkForAppUpdate(normalized);
      const updatedCfg = loadUpdateConfig();
      setLastCheckedAt(updatedCfg.lastCheckedAt);

      if (!result.ok) {
        let msg = result.error || 'Failed to check updates.';
        if (result.errorCode === 'OFFLINE') {
          msg =
            lang === 'bn'
              ? 'ইন্টারনেট সংযোগ নেই। অনলাইনে এসে আবার চেষ্টা করুন।'
              : 'No internet connection. Please try again online.';
        } else if (result.errorCode === 'INVALID_JSON') {
          msg =
            lang === 'bn'
              ? 'লিংকটি সঠিক JSON ফাইল নয়। Google Drive হলে পাবলিক "Anyone with the link" করুন অথবা GitHub Raw লিংক দিন।'
              : 'Response is not valid JSON. Use a public GitHub Raw or direct JSON URL.';
        } else if (result.errorCode === 'INVALID_MANIFEST') {
          msg =
            lang === 'bn'
              ? 'JSON-এ versionCode, versionName এবং https:// downloadUrl সঠিক নেই।'
              : 'JSON must include valid versionCode, versionName, and https:// downloadUrl.';
        }
        setFeedback({ ok: false, text: msg });
        return;
      }

      if (result.hasUpdate && result.manifest) {
        setFeedback({
          ok: true,
          text:
            lang === 'bn'
              ? `নতুন ভার্সন v${result.manifest.versionName} (${result.manifest.versionCode}) পাওয়া গেছে!`
              : `New version v${result.manifest.versionName} (${result.manifest.versionCode}) found!`,
        });
        onUpdateFound(result.manifest, result.installed);
      } else {
        setFeedback({
          ok: true,
          text:
            lang === 'bn'
              ? `আপনার অ্যাপটি সর্বশেষ ভার্সনে আছে (v${result.installed.versionName} · Build ${result.installed.versionCode}) ✓`
              : `You are on the latest version (v${result.installed.versionName} · Build ${result.installed.versionCode}) ✓`,
        });
      }
    } finally {
      setChecking(false);
    }
  };

  const generatedJson = buildUpdateManifestJson({
    versionCode: Number(genVersionCode) || installed.versionCode + 1,
    versionName: genVersionName,
    downloadUrl: genDownloadUrl || 'https://github.com/USER/REPO/releases/download/v1.0.1/app-debug.apk',
    releaseNotes:
      genReleaseNotes ||
      (lang === 'bn'
        ? '• নতুন ফিচার যুক্ত হয়েছে\n• বাংলা কিবোর্ড ও পারফরম্যান্স উন্নত করা হয়েছে'
        : '• New features added\n• Performance improvements and bug fixes'),
    forceUpdate: genForceUpdate,
  });

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(generatedJson);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      // Fallback: ignore if clipboard blocked
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([generatedJson], {
      type: 'application/json;charset=utf-8;',
    });
    void saveBlobToDevice(blob, 'update.json', 'application/json');
  };

  const normalizedApkPreview = genDownloadUrl.trim()
    ? normalizeDirectApkUrl(genDownloadUrl.trim())
    : null;

  return (
    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
          <Rocket className="w-4 h-4 text-orange-600 dark:text-orange-400" aria-hidden="true" />
          <span>
            {lang === 'bn' ? 'অ্যাপ আপডেট (ইন-অ্যাপ APK)' : 'App Update (Self-Hosted APK)'}
          </span>
        </div>
        <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
          v{installed.versionName} · #{installed.versionCode}
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        {lang === 'bn'
          ? 'Play Store ছাড়াই GitHub Releases, Google Drive বা নিজস্ব সার্ভারের JSON লিংক দিয়ে সরাসরি অ্যাপের ভেতর থেকে নতুন APK আপডেট দিন।'
          : 'Control in-app APK updates using your own update.json link hosted on GitHub, Google Drive, or your server — no Play Store required.'}
      </p>

      {/* Update JSON URL Input */}
      <div className="space-y-2">
        <label
          htmlFor="app-update-manifest-url"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {lang === 'bn'
            ? 'update.json লিংক (HTTPS)'
            : 'update.json URL (HTTPS)'}
        </label>
        <input
          ref={manifestInputRef}
          id="app-update-manifest-url"
          type="url"
          value={manifestUrl}
          onChange={(e) => setManifestUrl(e.target.value)}
          onInput={(e) => setManifestUrl((e.target as HTMLInputElement).value)}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData('text');
            if (pasted !== undefined) {
              window.setTimeout(() => {
                setManifestUrl(manifestInputRef.current?.value ?? pasted);
              }, 0);
            }
          }}
          placeholder="https://raw.githubusercontent.com/USER/REPO/main/update.json"
          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-orange-500/40"
        />

        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoCheck}
            onChange={(e) => {
              const checked = e.target.checked;
              setAutoCheck(checked);
              saveUpdateConfig({
                manifestUrl: readCurrentManifestInput(),
                autoCheckOnOpen: checked,
                lastCheckedAt,
              });
            }}
            className="w-4 h-4 accent-orange-600 rounded"
          />
          <span>
            {lang === 'bn'
              ? 'অ্যাপ ওপেন করলেই অটো আপডেট চেক করুন'
              : 'Automatically check for updates when app opens'}
          </span>
        </label>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSaveSettings}
          className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 cursor-pointer"
        >
          {lang === 'bn' ? 'লিংক সেভ করুন' : 'Save URL'}
        </button>

        <button
          type="button"
          onClick={() => void handleCheckNow()}
          disabled={checking}
          className="min-h-[40px] px-4 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {checking
              ? lang === 'bn'
                ? 'চেক করা হচ্ছে...'
                : 'Checking...'
              : lang === 'bn'
              ? 'এখনই আপডেট চেক করুন'
              : 'Check for Updates'}
          </span>
        </button>

        {isNative && (
          <button
            type="button"
            onClick={() => openInstallPermissionSettings()}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            <span>
              {lang === 'bn' ? 'ইনস্টল পারমিশন' : 'Install Permission'}
            </span>
          </button>
        )}

        {notifPerm !== 'granted' && notifPerm !== 'unsupported' ? (
          <button
            type="button"
            onClick={() => void handleEnableNotifications()}
            className="min-h-[40px] px-3.5 rounded-xl border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/40 text-xs font-semibold text-orange-800 dark:text-orange-200 hover:bg-orange-100 dark:hover:bg-orange-950/60 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {lang === 'bn' ? 'আপডেট নোটিফিকেশন চালু করুন' : 'Enable Update Notifications'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSendTestNotification()}
            disabled={testingNotif}
            className="min-h-[40px] px-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {testingNotif
                ? lang === 'bn'
                  ? 'পাঠানো হচ্ছে...'
                  : 'Sending...'
                : lang === 'bn'
                ? 'টেস্ট নোটিফিকেশন পাঠান'
                : 'Send Test Notification'}
            </span>
          </button>
        )}
      </div>

      {lastCheckedAt && (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {lang === 'bn' ? 'সর্বশেষ চেক: ' : 'Last checked: '}
          {new Date(lastCheckedAt).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-US')}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border flex items-start gap-2 ${
            feedback.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span className="break-words">{feedback.text}</span>
        </div>
      )}

      {/* Built-in update.json Generator */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden">
        <button
          type="button"
          onClick={() => setGeneratorOpen((v) => !v)}
          className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-orange-600" aria-hidden="true" />
            {lang === 'bn'
              ? 'নতুন আপডেট JSON তৈরি করুন (Admin Control)'
              : 'Create update.json Release (Admin Control)'}
          </span>
          {generatorOpen ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        {generatorOpen && (
          <div className="p-3.5 pt-2 border-t border-slate-200 dark:border-slate-700/80 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  versionCode (সংখ্যা)
                </label>
                <input
                  type="number"
                  min={1}
                  value={genVersionCode}
                  onChange={(e) => setGenVersionCode(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  versionName (ভার্সন)
                </label>
                <input
                  type="text"
                  value={genVersionName}
                  onChange={(e) => setGenVersionName(e.target.value)}
                  placeholder="1.0.1"
                  className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'bn'
                  ? 'নতুন APK ডাউনলোড লিংক (GitHub / Google Drive / সার্ভার)'
                  : 'New APK Download URL (GitHub / Google Drive / Server)'}
              </label>
              <input
                ref={apkUrlInputRef}
                type="url"
                value={genDownloadUrl}
                onChange={(e) => setGenDownloadUrl(e.target.value)}
                onInput={(e) => setGenDownloadUrl((e.target as HTMLInputElement).value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text');
                  if (pasted !== undefined) {
                    window.setTimeout(() => {
                      setGenDownloadUrl(apkUrlInputRef.current?.value ?? pasted);
                    }, 0);
                  }
                }}
                placeholder="https://drive.google.com/file/d/... বা https://github.com/.../app.apk"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              {genDownloadUrl.trim() && !normalizedApkPreview && (
                <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                  {lang === 'bn'
                    ? 'শুধুমাত্র বৈধ https:// লিংক দিন।'
                    : 'Enter a valid https:// URL.'}
                </p>
              )}
              {normalizedApkPreview &&
                normalizedApkPreview !== genDownloadUrl.trim() && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
                    {lang === 'bn'
                      ? 'Google Drive লিংক অটোমেটিক ডাইরেক্ট ডাউনলোড লিংকে রূপান্তর করা হয়েছে ✓'
                      : 'Google Drive link converted to direct download URL ✓'}
                  </p>
                )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {lang === 'bn' ? 'কী নতুন আপডেট (Release Notes)' : 'Release Notes'}
              </label>
              <textarea
                rows={2}
                value={genReleaseNotes}
                onChange={(e) => setGenReleaseNotes(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? '• বাগ ফিক্স\n• নতুন ফিচার যুক্ত হয়েছে'
                    : '• Bug fixes\n• New features added'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={genForceUpdate}
                onChange={(e) => setGenForceUpdate(e.target.checked)}
                className="w-4 h-4 accent-orange-600 rounded"
              />
              <span>
                {lang === 'bn'
                  ? 'জরুরি আপডেট (forceUpdate — বন্ধ করা যাবে না)'
                  : 'Force Update (user must update to continue)'}
              </span>
            </label>

            <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] overflow-x-auto leading-relaxed">
              {generatedJson}
            </pre>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="min-h-[36px] px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedJson ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'কপি হয়েছে' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'JSON কপি করুন' : 'Copy JSON'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadJson}
                className="min-h-[36px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'update.json ডাউনলোড' : 'Download update.json'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
