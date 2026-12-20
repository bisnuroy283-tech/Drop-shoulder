import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  Bell,
  Check,
  FileDown,
  Keyboard,
  MessageSquare,
  Minus,
  RotateCcw,
  Wallet,
  X,
} from 'lucide-react';
import { BengaliSoftKeyboard } from './BengaliSoftKeyboard';
import {
  BengaliModeToggle,
  BengaliPhoneticSuggestions,
} from './BengaliPhoneticHelper';
import { convertCompletedLatinWords } from '../utils/bengaliTransliteration';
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
  entriesToReceiptWorkItems,
} from '../utils/paymentNotifications';
import { exportPaymentReceiptPdf } from '../utils/pdfReport';
import { sendTextBeeSms } from '../services/textbeePublisher';
import {
  hasSmsBeenSentForId,
  markSmsSentForId,
  releaseSmsLock,
  subscribeSmsSentRegistry,
  tryAcquireSmsLock,
} from '../utils/smsSentTracker';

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
    deductionAmount?: number;
    remainingDueOverride?: number;
  }) => Promise<PaymentRecord>;
  onUpdateWorkerPhone?: (params: {
    workerKey: string;
    workerName: string;
    phone: string;
    paymentId?: string;
    dateIso?: string;
  }) => void;
  t: TranslationStrings;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  target,
  alreadyPaidEntryIds,
  lang,
  canPostTelegram = false,
  onClose,
  onSubmitPayment,
  onUpdateWorkerPhone,
  t,
}) => {
  const { generateAndOpenPdf } = usePdfViewer();
  const [phone, setPhone] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [deductionStr, setDeductionStr] = useState('');
  const [dueOverrideStr, setDueOverrideStr] = useState<string | null>(null);
  const [paymentDate, setPaymentDate] = useState(() => getTodayIsoDate());
  const [note, setNote] = useState('');
  const [showBnNoteKb, setShowBnNoteKb] = useState(false);
  const [noteBnPhonetic, setNoteBnPhonetic] = useState(lang === 'bn');
  const noteInputRef = React.useRef<HTMLInputElement>(null);
  const payPhoneInputRef = React.useRef<HTMLInputElement>(null);
  const receiptPhoneInputRef = React.useRef<HTMLInputElement>(null);
  const lastOpenedTargetRef = React.useRef<PaymentModalTarget | null>(null);
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [deductedEntryIds, setDeductedEntryIds] = useState<string[]>([]);
  const [postToTelegram, setPostToTelegram] = useState(canPostTelegram);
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
  const [sendingSms, setSendingSms] = useState(false);
  const [smsStatusMessage, setSmsStatusMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [smsSentLocked, setSmsSentLocked] = useState(false);

  useEffect(() => {
    const syncLock = () => {
      setSmsSentLocked(hasSmsBeenSentForId(savedReceipt?.payment.id));
    };
    syncLock();
    return subscribeSmsSentRegistry(syncLock);
  }, [savedReceipt?.payment.id]);

  const handleSendTextBeeSmsNow = async () => {
    if (!savedReceipt) return;
    const livePhone = (receiptPhoneInputRef.current?.value ?? receiptPhone).trim();
    if (livePhone !== receiptPhone) {
      setReceiptPhone(livePhone);
    }
    if (!livePhone) {
      setSmsStatusMessage({
        ok: false,
        text:
          lang === 'bn'
            ? 'SMS পাঠাতে উপরে সঠিক ফোন নম্বর লিখুন (যেমন 017xxxxxxxx)।'
            : 'Please enter a valid phone number above to send SMS.',
      });
      receiptPhoneInputRef.current?.focus();
      return;
    }
    if (onUpdateWorkerPhone && target) {
      onUpdateWorkerPhone({
        workerKey: target.workerKey,
        workerName: target.workerName,
        phone: livePhone,
        paymentId: savedReceipt.payment.id,
        dateIso: savedReceipt.payment.paymentDate,
      });
    }
    const lockId = savedReceipt.payment.id;
    if (hasSmsBeenSentForId(lockId) || !tryAcquireSmsLock(lockId)) {
      setSmsSentLocked(true);
      setSmsStatusMessage({
        ok: true,
        text:
          lang === 'bn'
            ? 'এই পেমেন্টের SMS একবার পাঠানো হয়ে গেছে — দ্বিতীয়বার পাঠানো যাবে না।'
            : 'SMS already sent once for this payment — cannot send again.',
      });
      return;
    }
    setSendingSms(true);
    setSmsStatusMessage({
      ok: true,
      text: lang === 'bn' ? 'SMS পাঠানো হচ্ছে...' : 'Sending SMS...',
    });
    try {
      const res = await sendTextBeeSms(livePhone, savedReceipt.receiptText, lang);
      if (res.ok) {
        markSmsSentForId(lockId, livePhone);
        setSmsSentLocked(true);
        setSmsStatusMessage({ ok: true, text: t.textBeeSmsSentSuccess });
      } else {
        setSmsStatusMessage({
          ok: false,
          text: res.error || (lang === 'bn' ? 'SMS পাঠানো যায়নি।' : 'Failed to send SMS'),
        });
      }
    } catch (err) {
      setSmsStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Error',
      });
    } finally {
      releaseSmsLock(lockId);
      setSendingSms(false);
    }
  };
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
    if (!target) {
      lastOpenedTargetRef.current = null;
      return;
    }
    if (lastOpenedTargetRef.current === target) {
      return;
    }
    lastOpenedTargetRef.current = target;
    setPhone(target.workerPhone || '');
    const due = Math.max(0, Math.round((target.totalEarned - target.totalPaid) * 100) / 100);
    setAmountStr(due > 0 ? String(due) : '');
    setDeductionStr('');
    setDueOverrideStr(null);
    setPaymentDate(getTodayIsoDate());
    setNote('');
    const unpaidIds = target.workerEntries
      .filter((e) => !alreadyPaidEntryIds?.has(e.id))
      .map((e) => e.id);
    setSelectedEntryIds(
      unpaidIds.length > 0 ? unpaidIds : target.workerEntries.map((e) => e.id)
    );
    setDeductedEntryIds([]);
    setPostToTelegram(canPostTelegram);
    setValidationError(null);
    setSavedReceipt(null);
    setReceiptPhone(target.workerPhone || '');
    setSendingSms(false);
    setSmsStatusMessage(null);
  }, [target, alreadyPaidEntryIds, canPostTelegram]);

  const selectedIdSet = useMemo(() => new Set(selectedEntryIds), [selectedEntryIds]);
  const deductedIdSet = useMemo(() => new Set(deductedEntryIds), [deductedEntryIds]);

  const selectedEntries = useMemo(
    () => sortedEntries.filter((e) => selectedIdSet.has(e.id)),
    [sortedEntries, selectedIdSet]
  );

  const deductedEntries = useMemo(
    () => sortedEntries.filter((e) => deductedIdSet.has(e.id)),
    [sortedEntries, deductedIdSet]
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

  const deductedEntriesAmount = useMemo(
    () =>
      Math.round(
        deductedEntries.reduce((sum, e) => sum + e.totalAmount, 0) * 100
      ) / 100,
    [deductedEntries]
  );

  if (!target) return null;

  const todayIso = getTodayIsoDate();
  const hasTodayEntries = sortedEntries.some((e) => e.sheetDate === todayIso);

  const currentDue = Math.max(
    0,
    Math.round((target.totalEarned - target.totalPaid) * 100) / 100
  );

  const parsedGrossAmount = Number.isFinite(Number(amountStr))
    ? Math.max(0, Number(amountStr))
    : 0;
  const parsedCustomDeduction = Number.isFinite(Number(deductionStr))
    ? Math.abs(Number(deductionStr))
    : 0;
  const totalDeduction =
    Math.round((deductedEntriesAmount + parsedCustomDeduction) * 100) / 100;
  const netPayable =
    Math.round(Math.max(0, parsedGrossAmount - totalDeduction) * 100) / 100;
  const autoRemainingDue =
    Math.round((currentDue - netPayable - totalDeduction) * 100) / 100;
  const effectiveDueDisplay =
    dueOverrideStr !== null
      ? dueOverrideStr
      : String(autoRemainingDue > 0 ? autoRemainingDue : 0);
  const parsedEffectiveDue =
    dueOverrideStr !== null && dueOverrideStr.trim() !== '' && Number.isFinite(Number(dueOverrideStr))
      ? Math.round(Number(dueOverrideStr) * 100) / 100
      : autoRemainingDue;

  const toggleEntry = (id: string) => {
    setSelectedEntryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleDeductedEntry = (id: string) => {
    setDeductedEntryIds((prev) =>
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
    if (!Number.isFinite(netPayable) || netPayable <= 0) {
      setValidationError(
        totalDeduction > 0
          ? lang === 'bn'
            ? 'মাইনাস বাদ দেওয়ার পর পরিশোধের টাকা ০ এর বেশি হতে হবে।'
            : 'Net payable amount after minus must be greater than 0.'
          : t.validationPaymentAmount
      );
      return;
    }

    const workItems = entriesToReceiptWorkItems(
      selectedEntries.filter((entry) => !deductedIdSet.has(entry.id)),
      target.sheetTitleById,
      t.sheetTitle
    );
    const activeSelectedIds = selectedEntryIds.filter((id) => !deductedIdSet.has(id));

    const summaryTags: string[] = [];
    if (totalDeduction > 0) {
      summaryTags.push(
        lang === 'bn'
          ? `মাইনাস: ${formatCleanNumber(totalDeduction)}৳`
          : `Minus: ${formatCleanNumber(totalDeduction)}Tk`
      );
    }
    if (parsedEffectiveDue !== 0) {
      summaryTags.push(
        parsedEffectiveDue > 0
          ? lang === 'bn'
            ? `বাকি: ${formatCleanNumber(parsedEffectiveDue)}৳`
            : `Due: ${formatCleanNumber(parsedEffectiveDue)}Tk`
          : lang === 'bn'
          ? `অগ্রিম: ${formatCleanNumber(Math.abs(parsedEffectiveDue))}৳`
          : `Adv: ${formatCleanNumber(Math.abs(parsedEffectiveDue))}Tk`
      );
    }
    const baseNote = (noteInputRef.current?.value ?? note).trim();
    const livePhone = (payPhoneInputRef.current?.value ?? phone).trim();
    const combinedNote = [baseNote, summaryTags.join(' | ')]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 240);

    setValidationError(null);
    setSubmitting(true);
    try {
      const payment = await onSubmitPayment({
        workerKey: target.workerKey,
        workerName: target.workerName,
        workerPhone: livePhone,
        amount: netPayable,
        paymentDate,
        method: 'cash',
        note: combinedNote,
        totalEarned: target.totalEarned,
        totalPaidBefore: target.totalPaid,
        workItems,
        selectedEntryIds: activeSelectedIds,
        postToTelegram: canPostTelegram && postToTelegram,
        deductionAmount: totalDeduction,
        remainingDueOverride: parsedEffectiveDue,
      });
      const totalPaidAfter = Math.round((target.totalPaid + payment.amount) * 100) / 100;
      const remainingDue = parsedEffectiveDue;
      const receiptText = buildPaymentReceiptText({
        workerName: payment.workerName,
        amount: payment.amount,
        deductionAmount: totalDeduction,
        paymentDate: payment.paymentDate,
        method: 'cash',
        note: payment.note,
        totalEarned: target.totalEarned,
        totalPaidAfter,
        remainingDue,
        workItems,
        lang,
      });
      const effectivePhone = (livePhone || payment.workerPhone || '').trim();
      setSavedReceipt({ payment, receiptText, remainingDue, workItems });
      setReceiptPhone(effectivePhone);

      if (sendTextBeeSmsChecked) {
        if (!effectivePhone) {
          setSmsStatusMessage({
            ok: false,
            text:
              lang === 'bn'
                ? 'ফোন নম্বর দেওয়া হয়নি, তাই SMS পাঠানো যায়নি। নিচে ফোন নম্বর লিখে "SMS পাঠান" বাটনে চাপুন।'
                : 'No phone number provided, so SMS was not sent. Enter a number below and tap Send SMS.',
          });
        } else if (tryAcquireSmsLock(payment.id)) {
          setSendingSms(true);
          setSmsStatusMessage({
            ok: true,
            text: lang === 'bn' ? 'SMS পাঠানো হচ্ছে...' : 'Sending SMS...',
          });
          void sendTextBeeSms(effectivePhone, receiptText, lang)
            .then((res) => {
              if (res.ok) {
                markSmsSentForId(payment.id, effectivePhone);
                setSmsSentLocked(true);
              }
              setSmsStatusMessage({
                ok: res.ok,
                text: res.ok
                  ? t.textBeeSmsSentSuccess
                  : res.error || (lang === 'bn' ? 'SMS পাঠানো যায়নি।' : 'Failed to send SMS'),
              });
            })
            .catch((err) => {
              setSmsStatusMessage({
                ok: false,
                text: err instanceof Error ? err.message : 'SMS Error',
              });
            })
            .finally(() => {
              releaseSmsLock(payment.id);
              setSendingSms(false);
            });
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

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
                    {t.phoneLabel} (SMS: 017xxxxxxxx)
                  </label>
                  <input
                    ref={receiptPhoneInputRef}
                    id="receipt-phone-input"
                    type="tel"
                    inputMode="tel"
                    maxLength={40}
                    value={receiptPhone}
                    onInput={(e) => setReceiptPhone(e.currentTarget.value)}
                    onCompositionEnd={(e) => setReceiptPhone(e.currentTarget.value)}
                    onPaste={() => {
                      window.setTimeout(() => {
                        if (receiptPhoneInputRef.current) {
                          setReceiptPhone(receiptPhoneInputRef.current.value);
                        }
                      }, 0);
                    }}
                    onBlur={(e) => {
                      const val = e.currentTarget.value.trim();
                      setReceiptPhone(val);
                      if (val && onUpdateWorkerPhone && target) {
                        onUpdateWorkerPhone({
                          workerKey: target.workerKey,
                          workerName: target.workerName,
                          phone: val,
                          paymentId: savedReceipt.payment.id,
                          dateIso: savedReceipt.payment.paymentDate,
                        });
                      }
                    }}
                    onChange={(e) => setReceiptPhone(e.target.value)}
                    placeholder={t.phonePlaceholder}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <pre className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-sans leading-relaxed max-h-56 overflow-y-auto">
                  {savedReceipt.receiptText}
                </pre>
              </div>

              {/* Primary Direct TextBee SMS & PDF Receipt Actions (No WhatsApp, No Share) */}
              <div className="space-y-2.5">
                {smsStatusMessage && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                      smsStatusMessage.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {smsStatusMessage.text}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSendTextBeeSmsNow()}
                    disabled={sendingSms || smsSentLocked}
                    title={
                      smsSentLocked
                        ? lang === 'bn'
                          ? 'একবার SMS পাঠানো হয়েছে — দ্বিতীয়বার পাঠানো যাবে না'
                          : 'SMS already sent once — cannot send again'
                        : undefined
                    }
                    className={`w-full min-h-[46px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors ${
                      smsSentLocked
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer'
                    }`}
                  >
                    {smsSentLocked ? (
                      <Check className="w-4.5 h-4.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <MessageSquare className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {smsSentLocked
                        ? lang === 'bn'
                          ? 'একবার SMS পাঠানো হয়েছে'
                          : 'SMS Sent (Locked)'
                        : sendingSms
                        ? lang === 'bn'
                          ? 'SMS পাঠানো হচ্ছে...'
                          : 'Sending SMS...'
                        : t.sendTextBeeSmsToggle}
                    </span>
                  </button>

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
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {lang === 'bn' ? 'ঠিক আছে' : 'OK'}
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

              {/* Amount + Minus / Deduction + Editable Remaining Due (বাকি) */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                      <label
                        htmlFor="pay-amount-input"
                        className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        {t.paymentAmountLabel}
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedTotalAmount > 0 && selectedTotalAmount !== currentDue && (
                          <button
                            type="button"
                            onClick={() => setAmountStr(String(selectedTotalAmount))}
                            className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            {t.fillSelectedAmount}
                          </button>
                        )}
                        {currentDue > 0 && (
                          <button
                            type="button"
                            onClick={() => setAmountStr(String(currentDue))}
                            className="text-[11px] font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
                          >
                            {t.fullDueButton}
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      id="pay-amount-input"
                      type="text"
                      inputMode="decimal"
                      value={amountStr}
                      onChange={(e) =>
                        setAmountStr(normalizeNumericInput(e.target.value.replace(/^-/, '')))
                      }
                      placeholder="1000"
                      autoFocus
                      className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <label
                        htmlFor="pay-minus-input"
                        className="text-xs font-semibold text-rose-700 dark:text-rose-400 inline-flex items-center gap-1"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'মাইনাস / কর্তন (টাকা)' : 'Minus / Deduction (Tk)'}</span>
                      </label>
                      {(deductionStr || deductedEntryIds.length > 0) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeductionStr('');
                            setDeductedEntryIds([]);
                          }}
                          className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>{lang === 'bn' ? 'রিসেট' : 'Reset'}</span>
                        </button>
                      )}
                    </div>
                    <input
                      id="pay-minus-input"
                      type="text"
                      inputMode="decimal"
                      value={deductionStr}
                      onChange={(e) =>
                        setDeductionStr(normalizeNumericInput(e.target.value.replace(/^-/, '')))
                      }
                      placeholder={lang === 'bn' ? 'যেমন: ৫০০' : 'e.g. 500'}
                      className="w-full h-11 px-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/25 font-mono tabular-nums text-base font-bold text-rose-800 dark:text-rose-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                    />
                  </div>
                </div>

                {/* Live Calculation Strip + Editable Due (বাকি) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="text-slate-600 dark:text-slate-400">
                      {lang === 'bn' ? 'মোট' : 'Gross'}:{' '}
                      <strong className="font-mono text-slate-900 dark:text-slate-100">
                        {formatCleanNumber(parsedGrossAmount)} {t.currencyShort}
                      </strong>
                    </span>
                    <span className="text-rose-700 dark:text-rose-400">
                      {lang === 'bn' ? 'মাইনাস' : 'Minus'}:{' '}
                      <strong className="font-mono">
                        −{formatCleanNumber(totalDeduction)} {t.currencyShort}
                      </strong>
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                      {lang === 'bn' ? 'নিট পেমেন্ট' : 'Net Pay'}:{' '}
                      <span className="font-mono">
                        {formatCleanNumber(netPayable)} {t.currencyShort}
                      </span>
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="pay-due-input"
                        className="text-xs font-semibold text-amber-800 dark:text-amber-300"
                      >
                        {lang === 'bn'
                          ? 'বাকি টাকা (লিখুন — SMS ও রসিদে যাবে)'
                          : 'Remaining Due (Editable — Sent in SMS)'}
                      </label>
                      {dueOverrideStr !== null && (
                        <button
                          type="button"
                          onClick={() => setDueOverrideStr(null)}
                          className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {lang === 'bn' ? 'অটো হিসাব' : 'Auto'}
                        </button>
                      )}
                    </div>
                    <input
                      id="pay-due-input"
                      type="text"
                      inputMode="decimal"
                      value={effectiveDueDisplay}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (raw === '') {
                          setDueOverrideStr('');
                          return;
                        }
                        const isNeg = raw.startsWith('-');
                        const clean = normalizeNumericInput(raw.replace(/^-/, ''));
                        setDueOverrideStr(isNeg ? `-${clean}` : clean);
                      }}
                      placeholder="0"
                      className="w-full h-10 px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 font-mono tabular-nums text-sm font-bold text-amber-900 dark:text-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Phone & Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="pay-phone-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {t.phoneLabel} (SMS)
                  </label>
                  <input
                    ref={payPhoneInputRef}
                    id="pay-phone-input"
                    type="tel"
                    inputMode="tel"
                    maxLength={40}
                    value={phone}
                    onInput={(e) => setPhone(e.currentTarget.value)}
                    onCompositionEnd={(e) => setPhone(e.currentTarget.value)}
                    onPaste={() => {
                      window.setTimeout(() => {
                        if (payPhoneInputRef.current) {
                          setPhone(payPhoneInputRef.current.value);
                        }
                      }, 0);
                    }}
                    onBlur={(e) => setPhone(e.currentTarget.value)}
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
                        onClick={() => {
                          setDeductedEntryIds(sortedEntries.map((e) => e.id));
                        }}
                        className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'সবগুলো মাইনাস' : 'Minus All'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEntryIds([]);
                          setDeductedEntryIds([]);
                        }}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.clearSelectedItems}
                      </button>
                    </div>
                  </div>

                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    {sortedEntries.map((entry) => {
                      const checked = selectedIdSet.has(entry.id);
                      const isDeducted = deductedIdSet.has(entry.id);
                      const wasPaidBefore = alreadyPaidEntryIds?.has(entry.id) ?? false;
                      const secName =
                        target.sheetTitleById[entry.sheetId]?.trim() || t.sheetTitle;
                      return (
                        <div
                          key={entry.id}
                          className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                            isDeducted
                              ? 'bg-rose-50/90 dark:bg-rose-950/35'
                              : checked || wasPaidBefore
                              ? 'bg-blue-50/85 dark:bg-blue-950/35'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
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
                                    isDeducted
                                      ? 'line-through text-rose-700 dark:text-rose-300'
                                      : checked || wasPaidBefore
                                      ? 'text-blue-900 dark:text-blue-200'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {entry.sheetDate} · {secName}
                                </span>
                                {isDeducted ? (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                                    <Minus className="w-2.5 h-2.5" aria-hidden="true" />
                                    <span>{lang === 'bn' ? 'মাইনাস' : 'Minus'}</span>
                                  </span>
                                ) : wasPaidBefore ? (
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
                          </label>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-mono tabular-nums font-bold ${
                                isDeducted
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : checked || wasPaidBefore
                                  ? 'text-blue-700 dark:text-blue-300'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {isDeducted ? '−' : ''}
                              {formatCleanNumber(entry.totalAmount)} {t.currencyShort}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleDeductedEntry(entry.id)}
                              title={lang === 'bn' ? 'মাইনাস করুন / ফিরিয়ে আনুন' : 'Toggle Minus'}
                              aria-label={lang === 'bn' ? 'মাইনাস করুন' : 'Deduct entry'}
                              className={`w-7 h-7 rounded-lg border inline-flex items-center justify-center cursor-pointer transition-colors ${
                                isDeducted
                                  ? 'bg-rose-600 border-rose-600 text-white'
                                  : 'border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                              }`}
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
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
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="pay-note-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t.paymentNoteLabel}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <BengaliModeToggle
                      enabled={noteBnPhonetic}
                      onToggle={() => setNoteBnPhonetic((prev) => !prev)}
                      compact
                    />
                    <button
                      type="button"
                      onClick={() => setShowBnNoteKb((prev) => !prev)}
                      className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        showBnNoteKb
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>বাংলা কিবোর্ড</span>
                    </button>
                  </div>
                </div>
                <input
                  ref={noteInputRef}
                  id="pay-note-input"
                  type="text"
                  inputMode="text"
                  enterKeyHint="done"
                  maxLength={240}
                  value={note}
                  onInput={(e) => {
                    const v = e.currentTarget.value;
                    setNote(noteBnPhonetic && /\s$/.test(v) ? convertCompletedLatinWords(v) : v);
                  }}
                  onCompositionEnd={(e) => setNote(e.currentTarget.value)}
                  onPaste={() => {
                    window.setTimeout(() => {
                      if (noteInputRef.current) setNote(noteInputRef.current.value);
                    }, 0);
                  }}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t.paymentNotePlaceholder}
                  className="w-full h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
                <BengaliPhoneticSuggestions
                  value={note}
                  enabled={noteBnPhonetic}
                  onApply={setNote}
                />
                {showBnNoteKb && (
                  <BengaliSoftKeyboard
                    onInsert={(ch) => setNote((prev) => `${noteInputRef.current?.value ?? prev}${ch}`)}
                    onBackspace={() =>
                      setNote((prev) =>
                        Array.from(noteInputRef.current?.value ?? prev)
                          .slice(0, -1)
                          .join('')
                      )
                    }
                    onClose={() => setShowBnNoteKb(false)}
                  />
                )}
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
