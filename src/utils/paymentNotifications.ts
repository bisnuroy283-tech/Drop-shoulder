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
  paymentDate: string;
  method: PaymentMethod;
  note: string;
  totalEarned: number;
  totalPaidAfter: number;
  remainingDue: number;
  workItems?: ReceiptWorkItem[];
  lang: Language;
}): string {
  const {
    workerName,
    amount,
    paymentDate,
    method,
    note,
    totalEarned,
    totalPaidAfter,
    remainingDue,
    workItems = [],
    lang,
  } = params;
  const methodLabel = formatPaymentMethodLabel(method, lang);
  const amountText = formatCleanNumber(amount);
  const earnedText = formatCleanNumber(totalEarned);
  const paidText = formatCleanNumber(totalPaidAfter);
  const dueText = formatCleanNumber(Math.max(0, remainingDue));
  const advanceText =
    remainingDue < 0 ? formatCleanNumber(Math.abs(remainingDue)) : '';

  const maxDetailedLines = 10;
  const displayedItems = workItems.slice(0, maxDetailedLines);
  const overflowItems = workItems.slice(maxDetailedLines);
  const overflowBricks = overflowItems.reduce((sum, item) => sum + item.totalBricks, 0);
  const overflowAmount = overflowItems.reduce((sum, item) => sum + item.totalAmount, 0);
  const itemsTotalBricks = workItems.reduce((sum, item) => sum + item.totalBricks, 0);
  const itemsTotalAmount = workItems.reduce((sum, item) => sum + item.totalAmount, 0);

  if (lang === 'bn') {
    const lines = [
      '*ইটভাটা লেজার - নগদ পেমেন্ট রসিদ*',
      `নাম: ${workerName}`,
      `তারিখ: ${paymentDate}`,
      `পরিশোধ: ${amountText} টাকা (${methodLabel})`,
    ];

    if (workItems.length > 0) {
      lines.push('');
      lines.push('*কাজ, ইট ও সেকশনের বিবরণ:*');
      displayedItems.forEach((item, idx) => {
        lines.push(
          `${idx + 1}. ${item.sheetDate} (${item.sectionName}): ${formatCleanNumber(
            item.qty1
          )}×${formatCleanNumber(item.qty2)} = ${formatCleanNumber(
            item.totalBricks
          )} ইট (দর ${formatCleanNumber(item.ratePerThousand)}) = ${formatCleanNumber(
            item.totalAmount
          )} টাকা`
        );
      });
      if (overflowItems.length > 0) {
        lines.push(
          `...এবং আগের আরও ${overflowItems.length}টি সেকশন: ${formatCleanNumber(
            overflowBricks
          )} ইট = ${formatCleanNumber(overflowAmount)} টাকা`
        );
      }
      lines.push(
        `মোট সেকশন/লাইন: ${workItems.length}টি · মোট ইট: ${formatCleanNumber(
          itemsTotalBricks
        )} ইট = ${formatCleanNumber(itemsTotalAmount)} টাকা`
      );
    }

    lines.push('');
    lines.push('*মোট হিসাব সারাংশ:*');
    if (totalEarned > 0) {
      lines.push(`মোট হিসাব: ${earnedText} টাকা`);
      lines.push(`মোট পরিশোধ: ${paidText} টাকা`);
      lines.push(
        advanceText
          ? `অগ্রিম জমা: ${advanceText} টাকা`
          : `বাকি পাওনা: ${dueText} টাকা`
      );
    } else {
      lines.push(`মোট পরিশোধ: ${paidText} টাকা`);
    }

    if (note.trim()) {
      lines.push(`বিবরণ / নোট: ${note.trim()}`);
    }
    return lines.join('\n');
  }

  const lines = [
    '*Brick Kiln Ledger - Cash Payment Receipt*',
    `Name: ${workerName}`,
    `Date: ${paymentDate}`,
    `Paid: ${amountText} Tk (${methodLabel})`,
  ];

  if (workItems.length > 0) {
    lines.push('');
    lines.push('*Work, Bricks & Sections Detail:*');
    displayedItems.forEach((item, idx) => {
      lines.push(
        `${idx + 1}. ${item.sheetDate} (${item.sectionName}): ${formatCleanNumber(
          item.qty1
        )}×${formatCleanNumber(item.qty2)} = ${formatCleanNumber(
          item.totalBricks
        )} bricks (Rate ${formatCleanNumber(item.ratePerThousand)}) = ${formatCleanNumber(
          item.totalAmount
        )} Tk`
      );
    });
    if (overflowItems.length > 0) {
      lines.push(
        `...plus ${overflowItems.length} earlier sections: ${formatCleanNumber(
          overflowBricks
        )} bricks = ${formatCleanNumber(overflowAmount)} Tk`
      );
    }
    lines.push(
      `Total Sections/Lines: ${workItems.length} · Total Bricks: ${formatCleanNumber(
        itemsTotalBricks
      )} = ${formatCleanNumber(itemsTotalAmount)} Tk`
    );
  }

  lines.push('');
  lines.push('*Account Summary:*');
  if (totalEarned > 0) {
    lines.push(`Total Bill: ${earnedText} Tk`);
    lines.push(`Total Paid: ${paidText} Tk`);
    lines.push(
      advanceText
        ? `Advance Balance: ${advanceText} Tk`
        : `Remaining Due: ${dueText} Tk`
    );
  } else {
    lines.push(`Total Paid: ${paidText} Tk`);
  }

  if (note.trim()) {
    lines.push(`Note: ${note.trim()}`);
  }
  return lines.join('\n');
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
