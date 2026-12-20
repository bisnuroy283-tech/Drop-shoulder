import React, { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { getPendingTelegramCount } from '../services/telegramPublisher';
import type { Language } from '../types/ledger';

export const OfflineIndicator: React.FC<{ lang?: Language }> = ({ lang = 'bn' }) => {
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState(() => getPendingTelegramCount());

  useEffect(() => {
    const syncCount = () => setPendingCount(getPendingTelegramCount());
    const handleCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === 'number') {
        setPendingCount(detail.count);
      } else {
        syncCount();
      }
    };
    window.addEventListener('telegram-outbox-changed', handleCustom);
    window.addEventListener('storage', syncCount);
    return () => {
      window.removeEventListener('telegram-outbox-changed', handleCustom);
      window.removeEventListener('storage', syncCount);
    };
  }, []);

  if (isOnline && pendingCount === 0) return null;

  if (!isOnline) {
    return (
      <div
        role="status"
        className="no-print fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 text-white px-3.5 py-2 text-xs font-semibold shadow-md"
      >
        <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>
          {pendingCount > 0
            ? lang === 'bn'
              ? `অফলাইন — ${pendingCount}টি হিসাব সেভ আছে (ইন্টারনেট এলে Telegram-এ যাবে)`
              : `Offline — ${pendingCount} queued for Telegram on reconnect`
            : lang === 'bn'
            ? 'অফলাইন মোড — লোকাল স্টোরেজে সেভ হচ্ছে'
            : 'Offline Mode — Saving to local storage'}
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent('telegram-manual-flush'))}
      role="status"
      title={lang === 'bn' ? 'এখনই Telegram-এ পাঠান' : 'Retry Telegram sync now'}
      className="no-print fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white px-3.5 py-2 text-xs font-semibold shadow-md cursor-pointer"
    >
      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
      <span>
        {lang === 'bn'
          ? `Telegram-এ ${pendingCount}টি হিসাব পাঠানো হচ্ছে...`
          : `Syncing ${pendingCount} queued items to Telegram...`}
      </span>
    </button>
  );
};
