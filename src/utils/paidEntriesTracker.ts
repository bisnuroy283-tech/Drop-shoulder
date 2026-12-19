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
 * Returns the Set of entry IDs that should be highlighted as PAID (blue):
 * 1) Any entry explicitly selected when recording an active payment, OR
 * 2) All entries of a worker whose totalPaid >= totalEarned (fully settled), OR
 * 3) If a worker has unmapped payments, entries covered FIFO from oldest to newest.
 */
export function computePaidEntryIds(
  entries: LedgerEntry[],
  payments: PaymentRecord[]
): Set<string> {
  const paidIds = new Set<string>();
  const activePaymentIds = new Set(payments.map((p) => p.id));
  const map = loadPaidEntriesMap();

  // Track which workers already have explicit mapped entries
  const mappedAmountByWorker = new Map<string, number>();
  const calculated = toCalculatedEntries(entries);
  const entryById = new Map(calculated.map((e) => [e.id, e]));

  for (const payment of payments) {
    const mapped = map[payment.id];
    if (Array.isArray(mapped) && mapped.length > 0) {
      let validFound = false;
      for (const eid of mapped) {
        if (entryById.has(eid)) {
          paidIds.add(eid);
          validFound = true;
        }
      }
      if (validFound) {
        const wKey = payment.workerKey || normalizeWorkerKey(payment.workerName);
        mappedAmountByWorker.set(
          wKey,
          Math.round(((mappedAmountByWorker.get(wKey) ?? 0) + payment.amount) * 100) / 100
        );
      }
    }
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

  // Group entries by worker for full-settlement and FIFO fallback
  const workerSummaries = computeWorkerPaymentSummaries(entries, payments);
  const entriesByWorker = new Map<string, typeof calculated>();
  for (const e of calculated) {
    const key = e.workerKey || normalizeWorkerKey(e.name);
    const list = entriesByWorker.get(key) || [];
    list.push(e);
    entriesByWorker.set(key, list);
  }

  for (const [wKey, list] of entriesByWorker.entries()) {
    const summary = workerSummaries.get(wKey);
    if (!summary || !summary.hasAnyPayment) continue;

    if (summary.isFullyPaid) {
      for (const e of list) paidIds.add(e.id);
      continue;
    }

    // Cover unmapped paid amount FIFO (oldest date first)
    const alreadyMappedPaid = mappedAmountByWorker.get(wKey) ?? 0;
    let remainingToAllocate = Math.max(0, summary.totalPaid - alreadyMappedPaid);
    if (remainingToAllocate <= 0) continue;

    const chronological = [...list].sort(
      (a, b) => a.sheetDate.localeCompare(b.sheetDate) || a.createdAt - b.createdAt
    );
    for (const e of chronological) {
      if (paidIds.has(e.id)) continue;
      if (remainingToAllocate + 0.01 >= e.totalAmount && e.totalAmount > 0) {
        paidIds.add(e.id);
        remainingToAllocate = Math.round((remainingToAllocate - e.totalAmount) * 100) / 100;
      }
    }
  }

  return paidIds;
}
