import type {
  AppNotificationItem,
  CalculatedEntry,
  Language,
  PaymentMethod,
  ReceiptWorkItem,
} from '../types/ledger';
import { formatCleanNumber } from './ledger';

const NOTIFICATIONS_STORAGE_KEY = 'brick_kiln_payment_notifications_v1';

export function formatPaymentMethodLabel(
  method: PaymentMethod,
  lang: Language
): string {
  if (method === 'cash') {
    return lang === 'bn' ? 'নগদ (Cash)' : 'Cash';
  }
  const labels: Record<PaymentMethod, { bn: string; en: string }> = {
    cash: { bn: 'নগদ (Cash)', en: 'Cash' },
    bkash: { bn: 'বিকাশ (bKash)', en: 'bKash' },
    nagad: { bn: 'নগদ অ্যাপ (Nagad)', en: 'Nagad' },
    rocket: { bn: 'রকেট (Rocket)', en: 'Rocket' },
    bank: { bn: 'ব্যাংক / চেক', en: 'Bank / Check' },
    other: { bn: 'নগদ (Cash)', en: 'Cash' },
  };
  return labels[method]?.[lang] || labels.cash[lang];
}

export function sanitizePhoneNumber(rawPhone: string): string {
  return rawPhone.replace(/[^\d+]/g, '').slice(0, 20);
}

export function formatPhoneForWhatsApp(rawPhone: string): string {
  const cleaned = sanitizePhoneNumber(rawPhone);
  if (!cleaned) return '';
  if (cleaned.startsWith('+88001') && cleaned.length >= 15) {
    return `880${cleaned.slice(5)}`;
  }
  if (cleaned.startsWith('+')) {
    return cleaned.slice(1).replace(/\D/g, '');
  }
  const digits = cleaned.replace(/\D/g, '');
  if (/^88001[3-9]\d{8}$/.test(digits)) {
    return `880${digits.slice(4)}`;
  }
  if (/^01[3-9]\d{8}$/.test(digits)) {
    return `88${digits}`;
  }
  if (/^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`;
  }
  return digits;
}

export function buildPaymentSmsHref(phone: string, message: string): string {
  const cleanPhone = sanitizePhoneNumber(phone);
  const encodedBody = encodeURIComponent(message);
  return cleanPhone
    ? `sms:${cleanPhone}?body=${encodedBody}`
    : `sms:?body=${encodedBody}`;
}

export function buildWhatsAppHref(phone: string, message: string): string {
  const waPhone = formatPhoneForWhatsApp(phone);
  const encodedText = encodeURIComponent(message);
  return waPhone
    ? `https://wa.me/${waPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
}

export function entriesToReceiptWorkItems(
  entries: CalculatedEntry[],
  sheetTitleById: Record<string, string>,
  fallbackSectionName: string
): ReceiptWorkItem[] {
  return [...entries]
    .sort((a, b) => b.sheetDate.localeCompare(a.sheetDate) || b.createdAt - a.createdAt)
    .map((entry) => ({
      sheetDate: entry.sheetDate,
      sectionName: sheetTitleById[entry.sheetId]?.trim() || fallbackSectionName,
      qty1: entry.qty1,
      qty2: entry.qty2,
      totalBricks: entry.totalBricks,
      ratePerThousand: entry.ratePerThousand,
      totalAmount: entry.totalAmount,
    }));
}

export function buildPaymentReceiptText(params: {
  workerName: string;
  amount: number;
  deductionAmount?: number;
  paymentDate?: string;
  method?: PaymentMethod;
  note?: string;
  totalEarned?: number;
  totalPaidAfter?: number;
  remainingDue?: number;
  workItems?: ReceiptWorkItem[];
  lang: Language;
}): string {
  const {
    workerName,
    amount,
    deductionAmount = 0,
    remainingDue,
    workItems = [],
    lang,
  } = params;
  const amountText = formatCleanNumber(amount);
  const totalBricks = workItems.reduce((sum, item) => sum + item.totalBricks, 0);
  const hasDeduction = Number.isFinite(deductionAmount) && deductionAmount > 0;
  const hasDue = typeof remainingDue === 'number' && Number.isFinite(remainingDue);

  if (lang === 'bn') {
    const parts = [
      totalBricks > 0
        ? `নাম: ${workerName}, ${formatCleanNumber(totalBricks)} ইটের জন্য ${amountText} টাকা পেমেন্ট করা হয়েছে।`
        : `নাম: ${workerName}, ${amountText} টাকা পেমেন্ট করা হয়েছে।`,
    ];
    if (hasDeduction) {
      parts.push(`মাইনাস: ${formatCleanNumber(deductionAmount)} টাকা।`);
    }
    if (hasDue) {
      if (remainingDue < 0) {
        parts.push(`অগ্রিম: ${formatCleanNumber(Math.abs(remainingDue))} টাকা।`);
      } else {
        parts.push(`বাকি: ${formatCleanNumber(remainingDue)} টাকা।`);
      }
    }
    return parts.join(' ');
  }

  const parts = [
    totalBricks > 0
      ? `Name: ${workerName}, Paid ${amountText} Tk for ${formatCleanNumber(totalBricks)} bricks.`
      : `Name: ${workerName}, Paid ${amountText} Tk.`,
  ];
  if (hasDeduction) {
    parts.push(`Minus: ${formatCleanNumber(deductionAmount)} Tk.`);
  }
  if (hasDue) {
    if (remainingDue < 0) {
      parts.push(`Advance: ${formatCleanNumber(Math.abs(remainingDue))} Tk.`);
    } else {
      parts.push(`Due: ${formatCleanNumber(remainingDue)} Tk.`);
    }
  }
  return parts.join(' ');
}

export async function triggerDevicePaymentNotification(
  title: string,
  body: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
        });
        return true;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
    });
    return true;
  } catch {
    return false;
  }
}

export function loadStoredNotifications(): AppNotificationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AppNotificationItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredNotifications(items: AppNotificationItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify(items.slice(0, 25))
    );
  } catch {
    // Ignore quota errors
  }
}
