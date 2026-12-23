import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Language } from '../types/ledger';
import {
  isNativeUpdaterAvailable,
  openInstallPermissionSettings,
  setDismissedVersionCode,
  triggerApkDownloadAndInstall,
  type ApkDownloadProgress,
  type AppUpdateManifest,
  type InstalledAppVersion,
} from '../utils/appUpdater';

interface AppUpdateModalProps {
  open: boolean;
  manifest: AppUpdateManifest | null;
  installed: InstalledAppVersion;
  lang: Language;
  onClose: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  open,
  manifest,
  installed,
  lang,
  onClose,
}) => {
  const [progress, setProgress] = useState<ApkDownloadProgress | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const isNative = isNativeUpdaterAvailable();

  useEffect(() => {
    if (!open) {
      cleanupRef.current?.();
      cleanupRef.current = null;
      setProgress(null);
    }
  }, [open, manifest?.versionCode]);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  if (!open || !manifest) return null;

  const isBusy =
    progress?.status === 'starting' ||
    progress?.status === 'downloading' ||
    progress?.status === 'verifying' ||
    progress?.status === 'installing';

  const handleStartDownload = () => {
    cleanupRef.current?.();
    cleanupRef.current = triggerApkDownloadAndInstall(
      manifest.downloadUrl,
      manifest.fileName,
      manifest.versionName,
      (next) => {
        setProgress(next);
      }
    );
  };

  const handleDismiss = () => {
    if (manifest.forceUpdate) return;
    setDismissedVersionCode(manifest.versionCode);
    onClose();
  };

  const handleOpenPermission = () => {
    openInstallPermissionSettings();
  };

  const releaseLines = manifest.releaseNotes
    ? manifest.releaseNotes
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-orange-600 to-amber-500 text-white flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="app-update-modal-title"
                className="text-base font-bold leading-tight"
              >
                {lang === 'bn' ? 'নতুন আপডেট পাওয়া গেছে!' : 'New Update Available!'}
              </h2>
              <p className="text-xs text-white/90 mt-0.5 tabular-nums">
                {lang === 'bn'
                  ? `বর্তমান v${installed.versionName} (${installed.versionCode}) → নতুন v${manifest.versionName} (${manifest.versionCode})`
                  : `Current v${installed.versionName} (${installed.versionCode}) → New v${manifest.versionName} (${manifest.versionCode})`}
              </p>
            </div>
          </div>

          {!manifest.forceUpdate && !isBusy && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
              className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {manifest.forceUpdate && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {lang === 'bn'
                  ? 'এটি একটি জরুরি আপডেট। অ্যাপটি ব্যবহার চালিয়ে যেতে নতুন ভার্সনটি ইনস্টল করুন।'
                  : 'This is a required update. Please install the latest version to continue.'}
              </span>
            </div>
          )}

          {/* Release Notes */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 p-3.5 space-y-1.5">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {lang === 'bn' ? 'নতুন কী থাকছে:' : "What's new:"}
            </div>
            {releaseLines.length > 0 ? (
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                {releaseLines.map((line, idx) => (
                  <li key={`${idx}-${line.slice(0, 12)}`} className="leading-relaxed">
                    {line.startsWith('•') || line.startsWith('-') ? line : `• ${line}`}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'বাগ ফিক্স এবং পারফরম্যান্স উন্নয়ন।'
                  : 'Bug fixes and performance improvements.'}
              </p>
            )}
          </div>

          {/* Progress Bar */}
          {progress && (
            <div className="space-y-2">
              {progress.status !== 'permission_required' &&
                progress.status !== 'error' && (
                  <>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      <span>
                        {progress.status === 'starting' &&
                          (lang === 'bn' ? 'ডাউনলোড শুরু হচ্ছে...' : 'Starting download...')}
                        {progress.status === 'downloading' &&
                          (lang === 'bn' ? 'APK ডাউনলোড হচ্ছে...' : 'Downloading APK...')}
                        {progress.status === 'verifying' &&
                          (lang === 'bn' ? 'APK যাচাই হচ্ছে...' : 'Verifying APK...')}
                        {progress.status === 'installing' &&
                          (lang === 'bn'
                            ? 'ইনস্টলার খোলা হচ্ছে...'
                            : 'Opening installer...')}
                        {progress.status === 'completed' &&
                          (lang === 'bn'
                            ? 'ডাউনলোড সম্পন্ন হয়েছে ✓'
                            : 'Download complete ✓')}
                      </span>
                      <span>
                        {progress.percent}%
                        {progress.downloadedBytes
                          ? ` (${formatBytes(progress.downloadedBytes)}${
                              progress.totalBytes
                                ? ` / ${formatBytes(progress.totalBytes)}`
                                : ''
                            })`
                          : ''}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          progress.status === 'completed'
                            ? 'bg-emerald-600'
                            : 'bg-orange-600'
                        }`}
                        style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                      />
                    </div>
                  </>
                )}

              {progress.status === 'completed' && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 px-3.5 py-2.5 flex items-start gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {isNative
                      ? lang === 'bn'
                        ? 'নতুন APK ফাইলটি ডাউনলোড হয়েছে এবং ইনস্টলার চালু হয়েছে। "Update / Install" চাপুন।'
                        : 'APK downloaded and installer launched. Tap Update / Install.'
                      : lang === 'bn'
                      ? 'নতুন APK ডাউনলোড শুরু হয়েছে। ডাউনলোড শেষে ফাইলটি খুলে ইনস্টল করুন।'
                      : 'APK download started. Open the downloaded file to install.'}
                  </span>
                </div>
              )}

              {progress.status === 'permission_required' && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-3.5 space-y-2.5 text-xs text-amber-950 dark:text-amber-100">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {lang === 'bn'
                        ? 'নতুন APK ইনস্টল করতে "Install unknown apps" পারমিশন চালু করুন, তারপর আবার ডাউনলোড বাটনে চাপুন।'
                        : 'Enable "Install unknown apps" permission for this app, then tap Download & Install again.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenPermission}
                    className="w-full min-h-[38px] rounded-xl bg-amber-600 text-white font-semibold hover:bg-amber-500 cursor-pointer"
                  >
                    {lang === 'bn' ? 'পারমিশন সেটিংস খুলুন' : 'Open Install Permission Settings'}
                  </button>
                </div>
              )}

              {progress.status === 'error' && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200 break-words">
                  {lang === 'bn'
                    ? `ডাউনলোড করা যায়নি: ${progress.message || 'লিংক ও ইন্টারনেট যাচাই করুন।'}`
                    : `Download failed: ${progress.message || 'Check your link and internet.'}`}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={handleStartDownload}
              disabled={isBusy}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isBusy ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>
                    {lang === 'bn' ? 'ডাউনলোড হচ্ছে...' : 'Downloading...'}
                  </span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {progress?.status === 'error' ||
                    progress?.status === 'permission_required'
                      ? lang === 'bn'
                        ? 'আবার চেষ্টা করুন'
                        : 'Try Again'
                      : lang === 'bn'
                      ? 'ডাউনলোড ও ইনস্টল করুন'
                      : 'Download & Install'}
                  </span>
                </>
              )}
            </button>

            {!manifest.forceUpdate && (
              <button
                type="button"
                onClick={handleDismiss}
                disabled={isBusy}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {lang === 'bn' ? 'পরে করুন' : 'Later'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
