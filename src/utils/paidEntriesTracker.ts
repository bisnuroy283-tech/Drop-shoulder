import type { LedgerEntry, PaymentRecord } from '../types/ledger';
import { normalizeWorkerKey, toCalculatedEntries } from './ledger';

const PAID_ENTRIES_MAP_KEY = 'brick_kiln_paid_entries_by_payment_v1';

type PaidEntriesMap = Record<string, string[]>;

function loadPaidEntriesMap(): PaidEntriesMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PAID_ENTRIES_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PaidEntriesMap;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function savePaidEntriesMap(map: PaidEntriesMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PAID_ENTRIES_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordPaidEntriesForPayment(
  paymentId: string,
  entryIds: string[]
): void {
  if (!paymentId || entryIds.length === 0) return;
  const current = loadPaidEntriesMap();
  current[paymentId] = Array.from(new Set(entryIds.filter(Boolean)));
  savePaidEntriesMap(current);
}

export function removePaidEntriesForPayment(paymentId: string): void {
  if (!paymentId) return;
  const current = loadPaidEntriesMap();
  if (paymentId in current) {
    delete current[paymentId];
    savePaidEntriesMap(current);
  }
}

export function getPaidEntryIdsForPayment(paymentId: string): string[] {
  if (!paymentId) return [];
  const current = loadPaidEntriesMap();
  const mapped = current[paymentId];
  return Array.isArray(mapped) ? mapped : [];
}

export interface WorkerPaymentSummary {
  totalEarned: number;
  totalPaid: number;
  remainingDue: number;
  isFullyPaid: boolean;
  hasAnyPayment: boolean;
}

export function computeWorkerPaymentSummaries(
  entries: LedgerEntry[],
  payments: PaymentRecord[]
): Map<string, WorkerPaymentSummary> {
  const calculated = toCalculatedEntries(entries);
  const earnedByKey = new Map<string, number>();
  const paidByKey = new Map<string, number>();

  for (const e of calculated) {
    const key = e.workerKey || normalizeWorkerKey(e.name);
    earnedByKey.set(key, Math.round(((earnedByKey.get(key) ?? 0) + e.totalAmount) * 100) / 100);
  }

  for (const p of payments) {
    const key = p.workerKey || normalizeWorkerKey(p.workerName);
    paidByKey.set(key, Math.round(((paidByKey.get(key) ?? 0) + p.amount) * 100) / 100);
  }

  const allKeys = new Set([...earnedByKey.keys(), ...paidByKey.keys()]);
  const result = new Map<string, WorkerPaymentSummary>();

  for (const key of allKeys) {
    const totalEarned = earnedByKey.get(key) ?? 0;
    const totalPaid = paidByKey.get(key) ?? 0;
    const remainingDue = Math.round((totalEarned - totalPaid) * 100) / 100;
    result.set(key, {
      totalEarned,
      totalPaid,
      remainingDue,
      isFullyPaid: totalPaid > 0 && remainingDue <= 0,
      hasAnyPayment: totalPaid > 0,
    });
  }

  return result;
}

/**
 * Returns the Set of entry IDs that have actually been paid:
 * 1) Any entry explicitly saved on `payment.paidEntryIds` or in the payment→entries map.
 * 2) For legacy payments created before explicit mapping existed (no saved entry IDs),
 *    only match entries for that worker created ON OR BEFORE the payment itself
 *    (so a brand-new entry added later is NEVER falsely marked paid).
 */
export function computePaidEntryIds(
  entries: LedgerEntry[],
  payments: PaymentRecord[]
): Set<string> {
  const paidIds = new Set<string>();
  const activePaymentIds = new Set(payments.map((p) => p.id));
  const map = loadPaidEntriesMap();

  const calculated = toCalculatedEntries(entries);
  const entryById = new Map(calculated.map((e) => [e.id, e]));
  const unmappedPaymentsByWorker = new Map<string, PaymentRecord[]>();

  for (const payment of payments) {
    const explicitIds =
      Array.isArray(payment.paidEntryIds) && payment.paidEntryIds.length > 0
        ? payment.paidEntryIds
        : Array.isArray(map[payment.id]) && map[payment.id].length > 0
        ? map[payment.id]
        : null;

    if (explicitIds) {
      for (const eid of explicitIds) {
        if (entryById.has(eid)) {
          paidIds.add(eid);
        }
      }
      continue;
    }

    // Legacy payment without explicit entry list — hold for date-bounded FIFO only
    const wKey = payment.workerKey || normalizeWorkerKey(payment.workerName);
    const list = unmappedPaymentsByWorker.get(wKey) || [];
    list.push(payment);
    unmappedPaymentsByWorker.set(wKey, list);
  }

  // Clean up deleted payments from localStorage map
  let mutated = false;
  for (const key of Object.keys(map)) {
    if (!activePaymentIds.has(key)) {
      delete map[key];
      mutated = true;
    }
  }
  if (mutated) {
    savePaidEntriesMap(map);
  }

  // Group entries by worker for strictly time-bounded legacy fallback
  const entriesByWorker = new Map<string, typeof calculated>();
  for (const e of calculated) {
    const key = e.workerKey || normalizeWorkerKey(e.name);
    const list = entriesByWorker.get(key) || [];
    list.push(e);
    entriesByWorker.set(key, list);
  }

  for (const [wKey, legacyPayments] of unmappedPaymentsByWorker.entries()) {
    const workerEntries = entriesByWorker.get(wKey);
    if (!workerEntries || workerEntries.length === 0) continue;

    const sortedPayments = [...legacyPayments].sort(
      (a, b) => a.paymentDate.localeCompare(b.paymentDate) || a.createdAtMs - b.createdAtMs
    );
    const sortedEntries = [...workerEntries].sort(
      (a, b) => a.sheetDate.localeCompare(b.sheetDate) || a.createdAt - b.createdAt
    );

    for (const payment of sortedPayments) {
      let remaining = payment.amount;
      if (remaining <= 0) continue;

      for (const e of sortedEntries) {
        if (paidIds.has(e.id)) continue;
        // CRITICAL: Never apply a payment to an entry from a later day or added after the payment
        if (e.sheetDate > payment.paymentDate) continue;
        if (payment.createdAtMs > 0 && e.createdAt > 0 && e.createdAt > payment.createdAtMs) {
          continue;
        }
        if (e.totalAmount > 0 && remaining + 0.01 >= e.totalAmount) {
          paidIds.add(e.id);
          remaining = Math.round((remaining - e.totalAmount) * 100) / 100;
        }
      }
    }
  }

  return paidIds;
}
