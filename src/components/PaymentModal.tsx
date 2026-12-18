import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Bell,
  Check,
  Copy,
  FileDown,
  MessageCircle,
  MessageSquare,
  Share2,
  Wallet,
  X,
} from 'lucide-react';
import { usePdfViewer } from '../contexts/PdfViewerContext';
import type { TranslationStrings } from '../i18n/translations';
import type {
  CalculatedEntry,
  Language,
  PaymentMethod,
  PaymentRecord,
  ReceiptWorkItem,
} from '../types/ledger';
import {
  formatCleanNumber,
  getTodayIsoDate,
  normalizeNumericInput,
} from '../utils/ledger';
import {
  buildPaymentReceiptText,
  buildPaymentSmsHref,
  buildWhatsAppHref,
  entriesToReceiptWorkItems,
} from '../utils/paymentNotifications';
import { exportPaymentReceiptPdf } from '../utils/pdfReport';
import { sendTextBeeSms } from '../services/textbeePublisher';

export interface PaymentModalTarget {
  workerKey: string;
  workerName: string;
  workerPhone: string;
  totalEarned: number;
  totalPaid: number;
  workerEntries: CalculatedEntry[];
  sheetTitleById: Record<string, string>;
}

interface PaymentModalProps {
  target: PaymentModalTarget | null;
  alreadyPaidEntryIds?: Set<string>;
  lang: Language;
  canPostTelegram?: boolean;
  onClose: () => void;
  onSubmitPayment: (params: {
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
    selectedEntryIds: string[];
    postToTelegram?: boolean;
  }) => Promise<PaymentRecord>;
  t: TranslationStrings;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  target,
  alreadyPaidEntryIds,
  lang,
  canPostTelegram = false,
  onClose,
  onSubmitPayment,
  t,
}) => {
  const { generateAndOpenPdf } = usePdfViewer();
  const [phone, setPhone] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => getTodayIsoDate());
  const [note, setNote] = useState('');
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [postToTelegram, setPostToTelegram] = useState(false);
  const [sendTextBeeSmsChecked, setSendTextBeeSmsChecked] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedReceipt, setSavedReceipt] = useState<{
    payment: PaymentRecord;
    receiptText: string;
    remainingDue: number;
    workItems: ReceiptWorkItem[];
  } | null>(null);
  const [receiptPhone, setReceiptPhone] = useState('');
  const [copied, setCopied] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(
    () =>
      typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'denied'
  );

  const sortedEntries = useMemo(() => {
    if (!target) return [];
    return [...target.workerEntries].sort(
      (a, b) => b.sheetDate.localeCompare(a.sheetDate) || b.createdAt - a.createdAt
    );
  }, [target]);

  useEffect(() => {
    if (!target) return;
    setPhone(target.workerPhone || '');
    const due = Math.max(0, Math.round((target.totalEarned - target.totalPaid) * 100) / 100);
    setAmountStr(due > 0 ? String(due) : '');
    setPaymentDate(getTodayIsoDate());
    setNote('');
    const unpaidIds = target.workerEntries
      .filter((e) => !alreadyPaidEntryIds?.has(e.id))
      .map((e) => e.id);
    setSelectedEntryIds(
      unpaidIds.length > 0 ? unpaidIds : target.workerEntries.map((e) => e.id)
    );
    setPostToTelegram(false);
    setValidationError(null);
    setSavedReceipt(null);
    setReceiptPhone(target.workerPhone || '');
    setCopied(false);
  }, [target, alreadyPaidEntryIds]);

  const selectedIdSet = useMemo(() => new Set(selectedEntryIds), [selectedEntryIds]);

  const selectedEntries = useMemo(
    () => sortedEntries.filter((e) => selectedIdSet.has(e.id)),
    [sortedEntries, selectedIdSet]
  );

  const selectedTotalBricks = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + e.totalBricks, 0),
    [selectedEntries]
  );

  const selectedTotalAmount = useMemo(
    () =>
      Math.round(
        selectedEntries.reduce((sum, e) => sum + e.totalAmount, 0) * 100
      ) / 100,
    [selectedEntries]
  );

  if (!target) return null;

  const todayIso = getTodayIsoDate();
  const hasTodayEntries = sortedEntries.some((e) => e.sheetDate === todayIso);

  const currentDue = Math.max(
    0,
    Math.round((target.totalEarned - target.totalPaid) * 100) / 100
  );

  const toggleEntry = (id: string) => {
    setSelectedEntryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRequestDeviceNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
    } catch {
      // Ignore permission failure
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount <= 0) {
      setValidationError(t.validationPaymentAmount);
      return;
    }

    const workItems = entriesToReceiptWorkItems(
      selectedEntries,
      target.sheetTitleById,
      t.sheetTitle
    );

    setValidationError(null);
    setSubmitting(true);
    try {
      const payment = await onSubmitPayment({
        workerKey: target.workerKey,
        workerName: target.workerName,
        workerPhone: phone.trim(),
        amount,
        paymentDate,
        method: 'cash',
        note: note.trim(),
        totalEarned: target.totalEarned,
        totalPaidBefore: target.totalPaid,
        workItems,
        selectedEntryIds,
        postToTelegram: canPostTelegram && postToTelegram,
      });
      const totalPaidAfter = Math.round((target.totalPaid + payment.amount) * 100) / 100;
      const remainingDue = Math.round((target.totalEarned - totalPaidAfter) * 100) / 100;
      const receiptText = buildPaymentReceiptText({
        workerName: payment.workerName,
        amount: payment.amount,
        paymentDate: payment.paymentDate,
        method: 'cash',
        note: payment.note,
        totalEarned: target.totalEarned,
        totalPaidAfter,
        remainingDue,
        workItems,
        lang,
      });
      setSavedReceipt({ payment, receiptText, remainingDue, workItems });
      setReceiptPhone(payment.workerPhone);

      if (sendTextBeeSmsChecked && payment.workerPhone.trim()) {
        void sendTextBeeSms(payment.workerPhone.trim(), receiptText, lang).catch(() => {});
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReceipt = async () => {
    if (!savedReceipt) return;
    try {
      await navigator.clipboard.writeText(savedReceipt.receiptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleShareReceipt = async () => {
    if (!savedReceipt || typeof navigator === 'undefined' || !navigator.share) return;
    try {
      await navigator.share({
        title: `${savedReceipt.payment.workerName} - ${t.paymentSavedTitle}`,
        text: savedReceipt.receiptText,
      });
    } catch {
      // User cancelled share
    }
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Wallet className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="payment-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                {savedReceipt ? t.paymentSavedTitle : t.paymentModalTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {target.workerName} · {t.cashOnlyLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {savedReceipt ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-bold text-blue-900 dark:text-blue-200">
                  <Check className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>
                    {t.paymentSavedBanner(
                      savedReceipt.payment.workerName,
                      formatCleanNumber(savedReceipt.payment.amount)
                    )}
                  </span>
                </div>
                {target.totalEarned > 0 && (
                  <p className="text-xs text-blue-800 dark:text-blue-300 tabular-nums">
                    {savedReceipt.remainingDue < 0
                      ? `${t.advancePaidLabel}: ${formatCleanNumber(Math.abs(savedReceipt.remainingDue))} ${t.currencyUnit}`
                      : savedReceipt.remainingDue === 0
                      ? `${t.paidBadgeLabel} (${formatCleanNumber(target.totalPaid + savedReceipt.payment.amount)} ${t.currencyUnit})`
                      : `${t.remainingDueLabel}: ${formatCleanNumber(savedReceipt.remainingDue)} ${t.currencyUnit}`}
                  </p>
                )}
              </div>

              {typeof window !== 'undefined' && 'Notification' in window && notifPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => void handleRequestDeviceNotif()}
                  className="w-full min-h-[42px] px-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  <span>{t.enableDeviceNotifButton}</span>
                </button>
              )}

              <div className="space-y-2.5">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {t.sendFreeReceiptLabel}
                </div>
                <div>
                  <label
                    htmlFor="receipt-phone-input"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    {t.phoneLabel} (WhatsApp / SMS: 017xxxxxxxx)
                  </label>
                  <input
                    id="receipt-phone-input"
                    type="tel"
                    maxLength={40}
                    value={receiptPhone}
                    onChange={(e) => setReceiptPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <pre className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-sans leading-relaxed max-h-56 overflow-y-auto">
                  {savedReceipt.receiptText}
                </pre>
              </div>

              {/* Primary Direct WhatsApp + Receipt PDF Actions */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <a
                    href={buildWhatsAppHref(receiptPhone, savedReceipt.receiptText)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
                  >
                    <MessageCircle className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                    <span>{t.sendWhatsAppButton}</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      const totalPaidAfter =
                        Math.round((target.totalPaid + savedReceipt.payment.amount) * 100) / 100;
                      void generateAndOpenPdf(() =>
                        exportPaymentReceiptPdf({
                          workerName: savedReceipt.payment.workerName,
                          workerPhone: receiptPhone || savedReceipt.payment.workerPhone,
                          amount: savedReceipt.payment.amount,
                          paymentDate: savedReceipt.payment.paymentDate,
                          note: savedReceipt.payment.note,
                          totalEarned: target.totalEarned,
                          totalPaidAfter,
                          remainingDue: savedReceipt.remainingDue,
                          workItems: savedReceipt.workItems,
                          lang,
                        })
                      );
                    }}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
                  >
                    <FileDown className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                    <span>{t.downloadReceiptPdf}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <a
                    href={buildPaymentSmsHref(receiptPhone, savedReceipt.receiptText)}
                    className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700 inline-flex items-center justify-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t.sendFreeSmsButton}</span>
                  </a>

                  {canShare ? (
                    <button
                      type="button"
                      onClick={() => void handleShareReceipt()}
                      className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t.shareReceiptButton}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCopyReceipt()}
                      className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      ) : (
                        <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{copied ? t.copied : t.copyReceiptButton}</span>
                    </button>
                  )}

                  {canShare && (
                    <button
                      type="button"
                      onClick={() => void handleCopyReceipt()}
                      className="sm:col-span-2 min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      ) : (
                        <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{copied ? t.copied : t.copyReceiptButton}</span>
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                OK
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {/* Mini Balance Strip */}
              <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.totalEarnedLabel}
                  </div>
                  <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatCleanNumber(target.totalEarned)} {t.currencyShort}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.totalPaidLabel}
                  </div>
                  <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400 mt-0.5">
                    {formatCleanNumber(target.totalPaid)} {t.currencyShort}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.remainingDueLabel}
                  </div>
                  <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatCleanNumber(currentDue)} {t.currencyShort}
                  </div>
                </div>
              </div>

              {/* Cash Only Indicator */}
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {t.paymentMethodLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                  <Banknote className="w-4 h-4" aria-hidden="true" />
                  <span>{t.cashOnlyLabel}</span>
                </span>
              </div>

              {/* Amount + Quick Fill */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="pay-amount-input"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t.paymentAmountLabel}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    {selectedTotalAmount > 0 && selectedTotalAmount !== currentDue && (
                      <button
                        type="button"
                        onClick={() => setAmountStr(String(selectedTotalAmount))}
                        className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {t.fillSelectedAmount}: {formatCleanNumber(selectedTotalAmount)} {t.currencyShort}
                      </button>
                    )}
                    {currentDue > 0 && (
                      <button
                        type="button"
                        onClick={() => setAmountStr(String(currentDue))}
                        className="text-[11px] font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
                      >
                        {t.fullDueButton}: {formatCleanNumber(currentDue)} {t.currencyShort}
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="pay-amount-input"
                  type="text"
                  inputMode="decimal"
                  value={amountStr}
                  onChange={(e) => setAmountStr(normalizeNumericInput(e.target.value))}
                  placeholder="1000"
                  autoFocus
                  className="w-full h-12 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              {/* Phone & Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="pay-phone-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {t.phoneLabel} (WhatsApp / SMS)
                  </label>
                  <input
                    id="pay-phone-input"
                    type="tel"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="pay-date-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {t.paymentDateLabel}
                  </label>
                  <input
                    id="pay-date-input"
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              {/* Select Bricks & Sections Breakdown for Receipt (Selected & Paid highlight in BLUE) */}
              {sortedEntries.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {t.workDetailsForReceiptTitle}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setSelectedEntryIds(sortedEntries.map((e) => e.id))}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.selectAllItems}
                      </button>
                      {alreadyPaidEntryIds &&
                        sortedEntries.some((e) => !alreadyPaidEntryIds.has(e.id)) && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedEntryIds(
                                sortedEntries
                                  .filter((e) => !alreadyPaidEntryIds.has(e.id))
                                  .map((e) => e.id)
                              )
                            }
                            className="px-2 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 cursor-pointer"
                          >
                            {t.selectUnpaidItems}
                          </button>
                        )}
                      {hasTodayEntries && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedEntryIds(
                              sortedEntries
                                .filter((e) => e.sheetDate === todayIso)
                                .map((e) => e.id)
                            )
                          }
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {t.selectTodayItems}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedEntryIds([])}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.clearSelectedItems}
                      </button>
                    </div>
                  </div>

                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    {sortedEntries.map((entry) => {
                      const checked = selectedIdSet.has(entry.id);
                      const wasPaidBefore = alreadyPaidEntryIds?.has(entry.id) ?? false;
                      const secName =
                        target.sheetTitleById[entry.sheetId]?.trim() || t.sheetTitle;
                      return (
                        <label
                          key={entry.id}
                          className={`px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                            checked || wasPaidBefore
                              ? 'bg-blue-50/85 dark:bg-blue-950/35 hover:bg-blue-100/75 dark:hover:bg-blue-950/50'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleEntry(entry.id)}
                              className="w-4 h-4 rounded accent-blue-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-semibold truncate ${
                                    checked || wasPaidBefore
                                      ? 'text-blue-900 dark:text-blue-200'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {entry.sheetDate} · {secName}
                                </span>
                                {wasPaidBefore ? (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                                    <Check className="w-2.5 h-2.5" aria-hidden="true" />
                                    <span>{t.paidBadgeLabel}</span>
                                  </span>
                                ) : checked ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/70 text-blue-800 dark:text-blue-200 text-[10px] font-bold">
                                    ✓
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                {formatCleanNumber(entry.qty1)} × {formatCleanNumber(entry.qty2)} ={' '}
                                {formatCleanNumber(entry.totalBricks)} {t.bricksUnit}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`font-mono tabular-nums font-bold shrink-0 ${
                              checked || wasPaidBefore
                                ? 'text-blue-700 dark:text-blue-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {formatCleanNumber(entry.totalAmount)} {t.currencyShort}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="text-[11px] font-semibold text-blue-800 dark:text-blue-300 tabular-nums">
                    {t.selectedWorkSummary(
                      selectedEntries.length,
                      formatCleanNumber(selectedTotalBricks),
                      formatCleanNumber(selectedTotalAmount)
                    )}
                  </div>
                </div>
              )}

              {/* Note */}
              <div>
                <label
                  htmlFor="pay-note-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t.paymentNoteLabel}
                </label>
                <input
                  id="pay-note-input"
                  type="text"
                  maxLength={240}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t.paymentNotePlaceholder}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              {canPostTelegram && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={postToTelegram}
                    onChange={(e) => setPostToTelegram(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-sky-600 focus:ring-sky-600 cursor-pointer"
                  />
                  <span>{t.postToTelegramToggle}</span>
                </label>
              )}

              <label className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={sendTextBeeSmsChecked}
                  onChange={(e) => setSendTextBeeSmsChecked(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-600 focus:ring-emerald-600 cursor-pointer"
                />
                <span>{t.sendTextBeeSmsToggle}</span>
              </label>

              {validationError && (
                <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                  {validationError}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{submitting ? t.savingPaymentButton : t.savePaymentButton}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
