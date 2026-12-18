import { auth } from '../firebase';
import type { Language, PartySummary } from '../types/ledger';

const TELEGRAM_OUTBOX_KEY = 'brick_kiln_telegram_outbox_v1';
const MAX_OUTBOX_ITEMS = 100;
const MAX_PERMANENT_ATTEMPTS = 15;

export interface TelegramStatusResult {
  configured: boolean;
  hasToken: boolean;
  hasChannelId: boolean;
}

export interface TelegramPublishResult {
  ok: boolean;
  queued?: boolean;
  deduplicated?: boolean;
  messageId?: number | null;
  code?: string;
  error?: string;
}

export type TelegramPublishPayload =
  | {
      type: 'entry';
      idempotencyKey: string;
      lang: Language;
      data: {
        name: string;
        sheetTitle: string;
        sheetDate: string;
        qty1: number;
        qty2: number;
        totalBricks: number;
        ratePerThousand: number;
        totalAmount: number;
      };
    }
  | {
      type: 'daily_summary';
      idempotencyKey: string;
      lang: Language;
      data: {
        sheetTitle: string;
        sheetDate: string;
        ratePerThousand: number;
        totalBricks: number;
        totalAmount: number;
        parties: Pick<PartySummary, 'name' | 'entryCount' | 'totalBricks' | 'totalAmount'>[];
      };
    }
  | {
      type: 'payment';
      idempotencyKey: string;
      lang: Language;
      data: {
        workerName: string;
        amount: number;
        paymentDate: string;
        note: string;
        remainingDue: number;
      };
    };

interface QueuedTelegramItem {
  payload: TelegramPublishPayload;
  queuedAtMs: number;
  attempts: number;
}

export interface TelegramFlushSummary {
  sentCount: number;
  remainingCount: number;
  lastErrorCode?: string;
  lastError?: string;
}

let inFlightFlush: Promise<TelegramFlushSummary> | null = null;

function loadOutbox(): QueuedTelegramItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(TELEGRAM_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueuedTelegramItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOutbox(items: QueuedTelegramItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      TELEGRAM_OUTBOX_KEY,
      JSON.stringify(items.slice(-MAX_OUTBOX_ITEMS))
    );
  } catch {
    // Ignore quota errors in offline storage
  }
}

export function getPendingTelegramCount(): number {
  return loadOutbox().length;
}

export function enqueueTelegramPayload(payload: TelegramPublishPayload): void {
  const current = loadOutbox();
  if (current.some((item) => item.payload.idempotencyKey === payload.idempotencyKey)) {
    return;
  }
  current.push({
    payload,
    queuedAtMs: Date.now(),
    attempts: 0,
  });
  saveOutbox(current);
}

export async function checkTelegramStatus(): Promise<TelegramStatusResult> {
  try {
    const resp = await fetch('/api/telegram-status');
    if (!resp.ok) {
      return { configured: false, hasToken: false, hasChannelId: false };
    }
    return (await resp.json()) as TelegramStatusResult;
  } catch {
    return { configured: false, hasToken: false, hasChannelId: false };
  }
}

export async function publishToTelegramChannel(
  payload: TelegramPublishPayload
): Promise<TelegramPublishResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      code: 'OFFLINE_NETWORK',
      error: 'Offline',
    };
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      ok: false,
      code: 'NOT_SIGNED_IN',
      error: 'Sign in with Google to publish to Telegram.',
    };
  }

  try {
    const idToken = await currentUser.getIdToken();
    const resp = await fetch('/api/telegram-publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });

    const data = (await resp.json().catch(() => null)) as TelegramPublishResult | null;
    if (!data) {
      return {
        ok: false,
        code: 'TELEGRAM_BAD_RESPONSE',
        error: `HTTP ${resp.status}`,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      code: 'TELEGRAM_NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export interface TelegramTestResult {
  ok: boolean;
  botUsername?: string;
  messageId?: number | null;
  hasToken?: boolean;
  hasChannelId?: boolean;
  code?: string;
  error?: string;
}

export async function testTelegramConnection(
  lang: Language
): Promise<TelegramTestResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      code: 'OFFLINE_NETWORK',
      error: lang === 'bn' ? 'ইন্টারনেট সংযোগ নেই।' : 'No internet connection.',
    };
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      ok: false,
      code: 'NOT_SIGNED_IN',
      error:
        lang === 'bn'
          ? 'টেস্ট করতে গুগল অ্যাকাউন্ট দিয়ে সাইন-ইন করুন।'
          : 'Sign in with Google first to test Telegram.',
    };
  }

  try {
    const idToken = await currentUser.getIdToken();
    const resp = await fetch('/api/telegram-test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ lang }),
    });
    const data = (await resp.json().catch(() => null)) as TelegramTestResult | null;
    if (!data) {
      return {
        ok: false,
        code: 'TELEGRAM_BAD_RESPONSE',
        error: `HTTP ${resp.status}`,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      code: 'TELEGRAM_NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

/**
 * Automatically flushes queued Telegram posts whenever internet and auth are available.
 * Safe to call on app boot, reconnect ('online'), and after saves.
 */
export async function flushTelegramOutbox(): Promise<TelegramFlushSummary> {
  if (inFlightFlush) {
    return inFlightFlush;
  }

  inFlightFlush = (async () => {
    const queue = loadOutbox();
    if (queue.length === 0) {
      return { sentCount: 0, remainingCount: 0 };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        sentCount: 0,
        remainingCount: queue.length,
        lastErrorCode: 'OFFLINE_NETWORK',
      };
    }

    if (!auth.currentUser) {
      return {
        sentCount: 0,
        remainingCount: queue.length,
        lastErrorCode: 'NOT_SIGNED_IN',
      };
    }

    let sentCount = 0;
    let lastErrorCode: string | undefined;
    let lastError: string | undefined;
    const nextQueue: QueuedTelegramItem[] = [];

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      const res = await publishToTelegramChannel(item.payload);

      if (res.ok) {
        sentCount += 1;
        continue;
      }

      lastErrorCode = res.code;
      lastError = res.error;

      // Transient/config states: keep remaining items untouched without burning attempts
      if (
        res.code === 'OFFLINE_NETWORK' ||
        res.code === 'TELEGRAM_NETWORK_ERROR' ||
        res.code === 'TELEGRAM_NOT_CONFIGURED' ||
        res.code === 'NOT_SIGNED_IN' ||
        res.code === 'UNAUTHORIZED' ||
        res.code === 'RATE_LIMITED'
      ) {
        nextQueue.push(item, ...queue.slice(i + 1));
        break;
      }

      const nextAttempts = item.attempts + 1;
      if (nextAttempts < MAX_PERMANENT_ATTEMPTS) {
        nextQueue.push({ ...item, attempts: nextAttempts });
      }
    }

    saveOutbox(nextQueue);
    return {
      sentCount,
      remainingCount: nextQueue.length,
      lastErrorCode,
      lastError,
    };
  })();

  try {
    return await inFlightFlush;
  } finally {
    inFlightFlush = null;
  }
}

export async function enqueueAndFlushTelegram(
  payload: TelegramPublishPayload
): Promise<TelegramPublishResult> {
  enqueueTelegramPayload(payload);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      queued: true,
      code: 'OFFLINE_QUEUED',
    };
  }

  if (!auth.currentUser) {
    return {
      ok: false,
      queued: true,
      code: 'NOT_SIGNED_IN',
    };
  }

  const summary = await flushTelegramOutbox();
  const stillQueued = loadOutbox().some(
    (item) => item.payload.idempotencyKey === payload.idempotencyKey
  );

  if (!stillQueued) {
    return { ok: true, queued: false };
  }

  return {
    ok: false,
    queued: true,
    code: summary.lastErrorCode,
    error: summary.lastError,
  };
}

export function formatTelegramStatusMessage(
  result: TelegramPublishResult,
  lang: Language
): string {
  if (result.ok) {
    return lang === 'bn'
      ? 'Firebase-এ সেভ হয়েছে এবং Telegram-এ অটো-পোস্ট হয়েছে!'
      : 'Saved to Firebase and auto-posted to Telegram!';
  }

  if (result.code === 'OFFLINE_QUEUED' || result.code === 'OFFLINE_NETWORK') {
    return lang === 'bn'
      ? 'অফলাইনে সেভ হয়েছে — ইন্টারনেট পেলে স্বয়ংক্রিয়ভাবে Telegram-এ চলে যাবে।'
      : 'Saved offline — will auto-send to Telegram when internet reconnects.';
  }

  if (result.code === 'TELEGRAM_NOT_CONFIGURED') {
    return lang === 'bn'
      ? 'সেভ হয়েছে (Telegram অটো-পোস্ট চালু করতে সার্ভার Secrets-এ TELEGRAM_BOT_TOKEN ও TELEGRAM_CHANNEL_ID দিন)।'
      : 'Saved (set TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID in server Secrets to enable Telegram sync).';
  }

  if (result.code === 'NOT_SIGNED_IN' || result.code === 'UNAUTHORIZED') {
    return lang === 'bn'
      ? 'সেভ হয়েছে (Telegram চ্যানেলে পাঠাতে গুগল অ্যাকাউন্ট দিয়ে সাইন-ইন থাকতে হবে)।'
      : 'Saved (sign in with Google to send queued posts to Telegram).';
  }

  return lang === 'bn'
    ? `সেভ হয়েছে (Telegram রেসপন্স: ${result.error || result.code || 'Error'})`
    : `Saved (Telegram response: ${result.error || result.code || 'Error'})`;
}
