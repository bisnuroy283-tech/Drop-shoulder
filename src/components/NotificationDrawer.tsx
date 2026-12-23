import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  Download,
  MessageSquare,
  Rocket,
  Trash2,
  X,
} from 'lucide-react';
import type { TranslationStrings } from '../i18n/translations';
import type { AppNotificationItem, Language } from '../types/ledger';
import { formatCleanNumber, formatSheetDateParts } from '../utils/ledger';
import { formatPaymentMethodLabel } from '../utils/paymentNotifications';
import {
  getNotificationPermissionState,
  requestAppNotificationPermission,
} from '../utils/appUpdater';
import { sendTextBeeSms } from '../services/textbeePublisher';
import {
  getSentSmsIdSet,
  hasSmsBeenSentForId,
  markSmsSentForId,
  releaseSmsLock,
  subscribeSmsSentRegistry,
  tryAcquireSmsLock,
} from '../utils/smsSentTracker';

interface NotificationDrawerProps {
  open: boolean;
  notifications: AppNotificationItem[];
  lang: Language;
  onClose: () => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onOpenWorkerProfile: (workerKey: string) => void;
  onOpenUpdateModal?: () => void;
  t: TranslationStrings;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  notifications,
  lang,
  onClose,
  onMarkAllRead,
  onClearAll,
  onOpenWorkerProfile,
  onOpenUpdateModal,
  t,
}) => {
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(() => getSentSmsIdSet());
  const [feedbackById, setFeedbackById] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  useEffect(() => {
    return subscribeSmsSentRegistry(() => setSentIds(getSentSmsIdSet()));
  }, []);
  const [perm, setPerm] = useState<'granted' | 'denied' | 'default' | 'unsupported'>(() =>
    getNotificationPermissionState()
  );

  useEffect(() => {
    if (open) {
      setPerm(getNotificationPermissionState());
    }
  }, [open]);

  const updateItems = useMemo(
    () => notifications.filter((n) => n.kind === 'update'),
    [notifications]
  );

  const groupedByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        dateIso: string;
        items: AppNotificationItem[];
        totalAmount: number;
      }
    >();
    for (const item of notifications) {
      if (item.kind === 'update') continue;
      const dateKey = item.paymentDate || '—';
      const existing = map.get(dateKey);
      if (existing) {
        existing.items.push(item);
        existing.totalAmount = Math.round((existing.totalAmount + item.amount) * 100) / 100;
      } else {
        map.set(dateKey, {
          dateIso: dateKey,
          items: [item],
          totalAmount: item.amount,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
  }, [notifications]);

  if (!open) return null;

  const handleEnableDeviceNotif = async () => {
    const granted = await requestAppNotificationPermission();
    setPerm(granted ? 'granted' : getNotificationPermissionState());
  };

  const handleDirectSms = async (item: AppNotificationItem) => {
    if (!item.workerPhone.trim()) return;
    if (hasSmsBeenSentForId(item.id) || !tryAcquireSmsLock(item.id)) {
      setSentIds(getSentSmsIdSet());
      return;
    }
    setSendingId(item.id);
    setFeedbackById((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    try {
      const res = await sendTextBeeSms(item.workerPhone.trim(), item.smsText, lang);
      if (res.ok) {
        markSmsSentForId(item.id, item.workerPhone.trim());
        setSentIds(getSentSmsIdSet());
      }
      setFeedbackById((prev) => ({
        ...prev,
        [item.id]: {
          ok: res.ok,
          text: res.ok
            ? t.textBeeSmsSentSuccess
            : res.error || (lang === 'bn' ? 'SMS পাঠানো যায়নি।' : 'Failed to send SMS.'),
        },
      }));
    } catch (err) {
      setFeedbackById((prev) => ({
        ...prev,
        [item.id]: {
          ok: false,
          text: err instanceof Error ? err.message : 'SMS error',
        },
      }));
    } finally {
      releaseSmsLock(item.id);
      setSendingId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.notificationsTitle}
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4.5 h-4.5 text-orange-600 dark:text-orange-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.notificationsTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/50">
          {perm !== 'granted' && perm !== 'unsupported' ? (
            <button
              type="button"
              onClick={() => void handleEnableDeviceNotif()}
              className="text-xs font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
            >
              {t.enableDeviceNotifButton}
            </button>
          ) : perm === 'granted' ? (
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {t.deviceNotifEnabledNotice}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {lang === 'bn' ? 'ইন-অ্যাপ নোটিফিকেশন চালু আছে' : 'In-app notifications active'}
            </span>
          )}

          {notifications.length > 0 && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onMarkAllRead}
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {t.markAllRead}
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>{t.clearNotifications}</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {updateItems.length > 0 && (
            <div className="divide-y divide-orange-100 dark:divide-orange-900/40 bg-orange-50/60 dark:bg-orange-950/20">
              {updateItems.map((item) => (
                <div key={item.id} className="p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                      <Rocket className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed whitespace-pre-line">
                        {item.body}
                      </p>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-1">
                        {item.paymentDate}
                        {item.updateVersionName ? ` · v${item.updateVersionName}` : ''}
                      </div>
                    </div>
                  </div>
                  {onOpenUpdateModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenUpdateModal();
                      }}
                      className="min-h-[34px] px-3.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {lang === 'bn' ? 'এখনই আপডেট করুন' : 'Update Now'}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.noNotificationsYet}
            </div>
          ) : (
            groupedByDate.map((group) => {
              const dParts =
                group.dateIso && group.dateIso !== '—'
                  ? formatSheetDateParts(group.dateIso, lang)
                  : null;
              return (
                <div key={group.dateIso}>
                  <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" aria-hidden="true" />
                      <span>
                        {dParts ? `${dParts.isoDate} · ${dParts.weekday}` : group.dateIso}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCleanNumber(group.totalAmount)} {t.currencyShort}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {group.items.map((item) => {
                      const fb = feedbackById[item.id];
                      return (
                        <div
                          key={item.id}
                          className={`p-4 space-y-2.5 ${
                            item.read
                              ? 'bg-white dark:bg-slate-900'
                              : 'bg-orange-50/40 dark:bg-orange-950/15'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenWorkerProfile(item.workerKey);
                                onClose();
                              }}
                              className="text-left group cursor-pointer"
                            >
                              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-orange-600 dark:group-hover:text-orange-400">
                                {item.title}
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                                {item.smsText || item.body}
                              </p>
                              <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums mt-1">
                                {item.paymentDate} · {formatPaymentMethodLabel(item.method, lang)} ·{' '}
                                {formatCleanNumber(item.amount)} {t.currencyShort}
                                {item.workerPhone ? ` · ${item.workerPhone}` : ''}
                              </div>
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {(() => {
                              const alreadySent = sentIds.has(item.id);
                              return (
                                <button
                                  type="button"
                                  onClick={() => void handleDirectSms(item)}
                                  disabled={
                                    alreadySent ||
                                    sendingId === item.id ||
                                    !item.workerPhone.trim()
                                  }
                                  title={
                                    alreadySent
                                      ? lang === 'bn'
                                        ? 'একবার SMS পাঠানো হয়েছে — দ্বিতীয়বার পাঠানো যাবে না'
                                        : 'SMS already sent once — locked'
                                      : undefined
                                  }
                                  className={`min-h-[36px] px-3.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 ${
                                    alreadySent
                                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-700 cursor-not-allowed'
                                      : 'bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer'
                                  }`}
                                >
                                  {alreadySent ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                  ) : (
                                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  <span>
                                    {alreadySent
                                      ? lang === 'bn'
                                        ? 'একবার পাঠানো হয়েছে'
                                        : 'Sent Once'
                                      : sendingId === item.id
                                      ? lang === 'bn'
                                        ? 'পাঠানো হচ্ছে...'
                                        : 'Sending...'
                                      : t.sendFreeSmsButton}
                                  </span>
                                </button>
                              );
                            })()}
                            {fb && (
                              <span
                                className={`text-[11px] font-semibold ${
                                  fb.ok
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {fb.text}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
