import React, { useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  MessageCircle,
  MessageSquare,
  Trash2,
  X,
} from 'lucide-react';
import type { TranslationStrings } from '../i18n/translations';
import type { AppNotificationItem, Language } from '../types/ledger';
import { formatCleanNumber } from '../utils/ledger';
import {
  buildPaymentSmsHref,
  buildWhatsAppHref,
  formatPaymentMethodLabel,
} from '../utils/paymentNotifications';

interface NotificationDrawerProps {
  open: boolean;
  notifications: AppNotificationItem[];
  lang: Language;
  onClose: () => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onOpenWorkerProfile: (workerKey: string) => void;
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
  t,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [perm, setPerm] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'denied'
  );

  if (!open) return null;

  const handleEnableDeviceNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const next = await Notification.requestPermission();
      setPerm(next);
    } catch {
      // Ignore
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore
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
          {typeof window !== 'undefined' && 'Notification' in window && perm !== 'granted' ? (
            <button
              type="button"
              onClick={() => void handleEnableDeviceNotif()}
              className="text-xs font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
            >
              {t.enableDeviceNotifButton}
            </button>
          ) : (
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {t.deviceNotifEnabledNotice}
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
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.noNotificationsYet}
            </div>
          ) : (
            notifications.map((item) => (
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
                      {item.body}
                    </p>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums mt-1">
                      {item.paymentDate} · {formatPaymentMethodLabel(item.method, lang)} ·{' '}
                      {formatCleanNumber(item.amount)} {t.currencyShort}
                    </div>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={buildWhatsAppHref(item.workerPhone, item.smsText)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 inline-flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>WhatsApp</span>
                  </a>

                  <a
                    href={buildPaymentSmsHref(item.workerPhone, item.smsText)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3 h-3" aria-hidden="true" />
                    <span>{t.sendFreeSmsButton}</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleCopy(item.id, item.smsText)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{copiedId === item.id ? t.copied : t.copyText}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
