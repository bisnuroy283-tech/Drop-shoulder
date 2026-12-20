import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import type { TranslationStrings } from '../i18n/translations';
import {
  canSharePdfFiles,
  sharePdfResult,
  triggerInAppPdfDownload,
} from '../utils/pdfReport';
import {
  canUseNativeOpenFile,
  isNativeApkRuntime,
  openSavedNativeFile,
  requestDeviceFilePermission,
} from '../utils/nativeFileDownload';

interface PdfPreviewModalProps {
  t: TranslationStrings;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({ t }) => {
  const {
    activePdf,
    isGenerating,
    pdfError,
    lastDownloadResult,
    setLastDownloadResult,
    closePdf,
    clearPdfError,
  } = usePdfViewer();
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);

  const isBn = t.downloadPdfNow.includes('পিডিএফ') || t.print.includes('প্রিন্ট');

  const handleDownloadClick = async () => {
    if (!activePdf || downloading) return;
    setDownloading(true);
    try {
      const res = await triggerInAppPdfDownload(activePdf);
      setLastDownloadResult(res);
    } finally {
      setDownloading(false);
    }
  };

  const handleShareClick = async () => {
    if (!activePdf || sharing) return;
    setSharing(true);
    try {
      await sharePdfResult(activePdf);
    } finally {
      setSharing(false);
    }
  };

  const handlePermissionAndRetry = async () => {
    requestDeviceFilePermission();
    window.setTimeout(() => {
      void handleDownloadClick();
    }, 600);
  };

  const canShare = canSharePdfFiles(activePdf) || isNativeApkRuntime();
  const canOpenNative = Boolean(lastDownloadResult?.uri && canUseNativeOpenFile());

  return (
    <>
      {isGenerating && (
        <div
          role="status"
          className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 backdrop-blur-xs"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl px-5 py-4 shadow-xl flex items-center gap-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Loader2 className="w-5 h-5 animate-spin text-orange-600" aria-hidden="true" />
            <span>{t.pdfGenerating}</span>
          </div>
        </div>
      )}

      {pdfError && (
        <div
          role="alert"
          className="no-print fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-[70] rounded-2xl bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 px-4 py-3 shadow-lg flex items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200"
        >
          <span>{pdfError}</span>
          <button
            type="button"
            onClick={clearPdfError}
            className="px-2.5 py-1 rounded-lg border border-red-300 dark:border-red-800 font-semibold cursor-pointer"
          >
            {isBn ? 'ঠিক আছে' : 'OK'}
          </button>
        </div>
      )}

      {activePdf && (
        <>
          {/* Screen Modal Viewer */}
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pdf-preview-modal-title"
            className="no-print fixed inset-0 z-[60] flex flex-col bg-slate-950/75 backdrop-blur-xs sm:p-4"
          >
            <div className="w-full max-w-4xl mx-auto flex-1 min-h-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
              {/* Top Header */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-400 flex items-center justify-center shrink-0">
                    <FileText className="w-4.5 h-4.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="pdf-preview-modal-title"
                      className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate"
                    >
                      {activePdf.title}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                      {activePdf.fileName} · {t.pageOfLabel(1, activePdf.pageDataUrls.length)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => void handleDownloadClick()}
                    className="min-h-[40px] px-3.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    {downloading ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                      <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {downloading
                        ? isBn
                          ? 'সেভ হচ্ছে...'
                          : 'Saving...'
                        : t.downloadPdfNow}
                    </span>
                  </button>

                  {canOpenNative && lastDownloadResult?.uri && (
                    <button
                      type="button"
                      onClick={() => openSavedNativeFile(lastDownloadResult.uri!, 'application/pdf')}
                      className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{isBn ? 'PDF খুলুন' : 'Open PDF'}</span>
                    </button>
                  )}

                  {canShare && (
                    <button
                      type="button"
                      disabled={sharing}
                      onClick={() => void handleShareClick()}
                      className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t.sharePdfFile}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">{t.print}</span>
                  </button>

                  <button
                    type="button"
                    onClick={closePdf}
                    aria-label={t.cancel}
                    className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {lastDownloadResult && (
                <div
                  className={`px-4 sm:px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
                    lastDownloadResult.ok
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {lastDownloadResult.ok ? (
                      <Check className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" aria-hidden="true" />
                    )}
                    <span className="font-semibold">
                      {lastDownloadResult.ok
                        ? lastDownloadResult.method === 'android-bridge' ||
                          lastDownloadResult.method === 'capacitor-fs'
                          ? isBn
                            ? `ফোনে সেভ হয়েছে: ${lastDownloadResult.location || activePdf.fileName}`
                            : `Saved to device: ${lastDownloadResult.location || activePdf.fileName}`
                          : t.pdfDownloadStartedNotice
                        : lastDownloadResult.code === 'PERMISSION_REQUIRED'
                        ? isBn
                          ? 'PDF সেভ করতে ফাইল পারমিশন (Storage Permission) অনুমতি দিন।'
                          : 'Please allow Storage permission to save the PDF on your phone.'
                        : lastDownloadResult.error ||
                          (isBn
                            ? 'সরাসরি সেভ হয়নি — "শেয়ার / ফোনে সেভ" বাটনে চাপুন।'
                            : 'Could not save directly — tap "Share / Save File".')}
                    </span>
                  </div>

                  {lastDownloadResult.ok ? (
                    lastDownloadResult.method === 'browser' && (
                      <a
                        href={activePdf.blobUrl}
                        download={activePdf.fileName}
                        className="font-bold underline shrink-0"
                      >
                        {activePdf.fileName}
                      </a>
                    )
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      {lastDownloadResult.code === 'PERMISSION_REQUIRED' && (
                        <button
                          type="button"
                          onClick={() => void handlePermissionAndRetry()}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-bold cursor-pointer"
                        >
                          {isBn ? 'পারমিশন দিন' : 'Allow'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleShareClick()}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                      >
                        {t.sharePdfFile}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Scrollable A4 Page Preview Canvas Images */}
              <div className="flex-1 overflow-y-auto bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-6 space-y-5">
                {activePdf.pageDataUrls.map((src, index) => (
                  <div key={index} className="max-w-3xl mx-auto space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 text-center">
                      {t.pageOfLabel(index + 1, activePdf.pageDataUrls.length)}
                    </div>
                    <img
                      src={src}
                      alt={`${activePdf.title} - ${index + 1}`}
                      className="w-full h-auto rounded-lg shadow-lg border border-slate-300 dark:border-slate-700 bg-white"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Print-Only Pages when modal is open */}
          <div className="print-only">
            {activePdf.pageDataUrls.map((src, index) => (
              <div key={index} className="pdf-print-page">
                <img src={src} alt={`${activePdf.title} - ${index + 1}`} className="w-full h-auto" />
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
};
