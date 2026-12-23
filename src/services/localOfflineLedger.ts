import type {
  LedgerEntry,
  PaymentMethod,
  PaymentRecord,
  TallySheetDoc,
  WorkerProfileDoc,
} from '../types/ledger';
import {
  calculateAmount,
  calculateBricks,
  getDefaultSheetTitle,
  normalizeWorkerKey,
} from '../utils/ledger';

export const OFFLINE_OWNER_ID = 'local-offline-user';
const OFFLINE_STORAGE_KEY = 'brick_kiln_offline_workspace_v1';

export interface OfflineWorkspaceData {
  sheets: TallySheetDoc[];
  workers: WorkerProfileDoc[];
  entries: LedgerEntry[];
  payments?: PaymentRecord[];
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function makeSafeWorkerDocId(ownerId: string, workerKey: string): string {
  const safeOwner = ownerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'user';
  return `w_${safeOwner}_${fnv1aHex(workerKey)}`;
}

function recalcSheetTotals(
  sheet: TallySheetDoc,
  allEntries: LedgerEntry[],
  ratePerThousand: number
): TallySheetDoc {
  const rows = allEntries.filter((e) => e.sheetId === sheet.id);
  let totalBricks = 0;
  let totalAmount = 0;
  for (const r of rows) {
    const b = calculateBricks(r.qty1, r.qty2);
    totalBricks = Math.round((totalBricks + b) * 1000) / 1000;
    totalAmount = Math.round((totalAmount + calculateAmount(b, ratePerThousand)) * 100) / 100;
  }
  return {
    ...sheet,
    ratePerThousand,
    entryCount: rows.length,
    totalBricks,
    totalAmount,
    updatedAtMs: Date.now(),
  };
}

export function loadOfflineWorkspace(): OfflineWorkspaceData {
  if (typeof window === 'undefined') {
    return { sheets: [], workers: [], entries: [], payments: [] };
  }
  try {
    const raw = window.localStorage.getItem(OFFLINE_STORAGE_KEY);
    if (!raw) return { sheets: [], workers: [], entries: [], payments: [] };
    const parsed = JSON.parse(raw) as Partial<OfflineWorkspaceData>;
    return {
      sheets: Array.isArray(parsed.sheets) ? parsed.sheets : [],
      workers: Array.isArray(parsed.workers) ? parsed.workers : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    };
  } catch {
    return { sheets: [], workers: [], entries: [], payments: [] };
  }
}

export function saveOfflineWorkspace(data: OfflineWorkspaceData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function hasOfflineData(data: OfflineWorkspaceData): boolean {
  return (
    data.sheets.length > 0 ||
    data.entries.length > 0 ||
    data.workers.length > 0 ||
    (data.payments?.length ?? 0) > 0
  );
}

export function offlineEnsureSheetForDate(
  current: OfflineWorkspaceData,
  params: { sheetDate: string; title: string; ratePerThousand: number }
): { next: OfflineWorkspaceData; sheetId: string } {
  const existing = current.sheets.find((s) => s.sheetDate === params.sheetDate);
  if (existing) {
    return { next: current, sheetId: existing.id };
  }
  const sheetId = createSafeId('sheet');
  const now = Date.now();
  const sheet: TallySheetDoc = {
    id: sheetId,
    ownerId: OFFLINE_OWNER_ID,
    title: params.title.trim().slice(0, 120) || getDefaultSheetTitle(params.sheetDate, 'bn'),
    sheetDate: params.sheetDate,
    ratePerThousand: params.ratePerThousand,
    entryCount: 0,
    totalBricks: 0,
    totalAmount: 0,
    createdAtMs: now,
    updatedAtMs: now,
  };
  const next: OfflineWorkspaceData = {
    ...current,
    sheets: [sheet, ...current.sheets],
  };
  saveOfflineWorkspace(next);
  return { next, sheetId };
}

export function offlineCreateNewSheet(
  current: OfflineWorkspaceData,
  params: { sheetDate: string; title: string; ratePerThousand: number }
): { next: OfflineWorkspaceData; sheetId: string } {
  const sheetId = createSafeId('sheet');
  const now = Date.now();
  const sheet: TallySheetDoc = {
    id: sheetId,
    ownerId: OFFLINE_OWNER_ID,
    title: params.title.trim().slice(0, 120) || getDefaultSheetTitle(params.sheetDate, 'bn'),
    sheetDate: params.sheetDate,
    ratePerThousand: params.ratePerThousand,
    entryCount: 0,
    totalBricks: 0,
    totalAmount: 0,
    createdAtMs: now,
    updatedAtMs: now,
  };
  const next: OfflineWorkspaceData = {
    ...current,
    sheets: [sheet, ...current.sheets],
  };
  saveOfflineWorkspace(next);
  return { next, sheetId };
}

export function offlineUpdateSheetMeta(
  current: OfflineWorkspaceData,
  sheetId: string,
  params: { title: string; sheetDate: string; ratePerThousand: number }
): OfflineWorkspaceData {
  const entries = current.entries.map((e) =>
    e.sheetId === sheetId
      ? {
          ...e,
          sheetDate: params.sheetDate,
          ratePerThousand: params.ratePerThousand,
        }
      : e
  );
  const sheets = current.sheets.map((s) =>
    s.id === sheetId
      ? recalcSheetTotals(
          {
            ...s,
            title: params.title.trim().slice(0, 120) || getDefaultSheetTitle(params.sheetDate, 'bn'),
            sheetDate: params.sheetDate,
          },
          entries,
          params.ratePerThousand
        )
      : s
  );
  const next = { ...current, sheets, entries };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineAddEntry(
  current: OfflineWorkspaceData,
  params: {
    sheetId: string;
    sheetDate: string;
    name: string;
    qty1: number;
    qty2: number;
    ratePerThousand: number;
  }
): OfflineWorkspaceData {
  const cleanName = params.name.trim().slice(0, 120) || 'Entry';
  const workerKey = normalizeWorkerKey(cleanName);
  const sheetRows = current.entries.filter((e) => e.sheetId === params.sheetId);
  const nextOrder = sheetRows.reduce((max, e) => Math.max(max, e.orderIndex ?? 0), 0) + 1;
  const now = Date.now();
  const newEntry: LedgerEntry = {
    id: createSafeId('entry'),
    sheetId: params.sheetId,
    ownerId: OFFLINE_OWNER_ID,
    workerKey,
    name: cleanName,
    sheetDate: params.sheetDate,
    ratePerThousand: params.ratePerThousand,
    qty1: params.qty1,
    qty2: params.qty2,
    orderIndex: nextOrder,
    createdAt: now,
  };
  const entries = [...current.entries, newEntry];
  const existingWorker = current.workers.find((w) => w.workerKey === workerKey);
  let workers = current.workers;
  if (!existingWorker) {
    workers = [
      ...workers,
      {
        id: makeSafeWorkerDocId(OFFLINE_OWNER_ID, workerKey),
        ownerId: OFFLINE_OWNER_ID,
        workerKey,
        name: cleanName,
        phone: '',
        address: '',
        roleNote: '',
        lastSheetDate: params.sheetDate,
        createdAtMs: now,
        updatedAtMs: now,
      },
    ];
  } else if (params.sheetDate > existingWorker.lastSheetDate) {
    workers = workers.map((w) =>
      w.workerKey === workerKey
        ? { ...w, lastSheetDate: params.sheetDate, updatedAtMs: now }
        : w
    );
  }
  const sheets = current.sheets.map((s) =>
    s.id === params.sheetId
      ? recalcSheetTotals(s, entries, params.ratePerThousand)
      : s
  );
  const next = { ...current, sheets, workers, entries };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineUpdateEntry(
  current: OfflineWorkspaceData,
  params: {
    sheetId: string;
    sheetDate: string;
    entryId: string;
    name: string;
    qty1: number;
    qty2: number;
    ratePerThousand: number;
  }
): OfflineWorkspaceData {
  const cleanName = params.name.trim().slice(0, 120) || 'Entry';
  const workerKey = normalizeWorkerKey(cleanName);
  const now = Date.now();
  const entries = current.entries.map((e) =>
    e.id === params.entryId
      ? {
          ...e,
          workerKey,
          name: cleanName,
          qty1: params.qty1,
          qty2: params.qty2,
        }
      : e
  );
  const existingWorker = current.workers.find((w) => w.workerKey === workerKey);
  const workers = existingWorker
    ? current.workers
    : [
        ...current.workers,
        {
          id: makeSafeWorkerDocId(OFFLINE_OWNER_ID, workerKey),
          ownerId: OFFLINE_OWNER_ID,
          workerKey,
          name: cleanName,
          phone: '',
          address: '',
          roleNote: '',
          lastSheetDate: params.sheetDate,
          createdAtMs: now,
          updatedAtMs: now,
        },
      ];
  const sheets = current.sheets.map((s) =>
    s.id === params.sheetId
      ? recalcSheetTotals(s, entries, params.ratePerThousand)
      : s
  );
  const next = { ...current, sheets, workers, entries };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineDeleteEntry(
  current: OfflineWorkspaceData,
  params: { sheetId: string; entryId: string; ratePerThousand: number }
): OfflineWorkspaceData {
  const entries = current.entries.filter((e) => e.id !== params.entryId);
  const sheets = current.sheets.map((s) =>
    s.id === params.sheetId
      ? recalcSheetTotals(s, entries, params.ratePerThousand)
      : s
  );
  const next = { ...current, sheets, entries };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineClearSheetEntries(
  current: OfflineWorkspaceData,
  sheetId: string
): OfflineWorkspaceData {
  const entries = current.entries.filter((e) => e.sheetId !== sheetId);
  const sheets = current.sheets.map((s) =>
    s.id === sheetId
      ? { ...s, entryCount: 0, totalBricks: 0, totalAmount: 0, updatedAtMs: Date.now() }
      : s
  );
  const next = { ...current, sheets, entries };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineDeleteSheet(
  current: OfflineWorkspaceData,
  sheetId: string
): OfflineWorkspaceData {
  const next: OfflineWorkspaceData = {
    ...current,
    sheets: current.sheets.filter((s) => s.id !== sheetId),
    entries: current.entries.filter((e) => e.sheetId !== sheetId),
  };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineSaveWorkerBiodata(
  current: OfflineWorkspaceData,
  params: {
    workerKey: string;
    name: string;
    phone: string;
    address: string;
    roleNote: string;
    lastSheetDate: string;
  }
): OfflineWorkspaceData {
  const now = Date.now();
  const exists = current.workers.some((w) => w.workerKey === params.workerKey);
  const workers = exists
    ? current.workers.map((w) =>
        w.workerKey === params.workerKey
          ? {
              ...w,
              name: params.name.trim().slice(0, 120) || w.name,
              phone: params.phone.trim().slice(0, 40),
              address: params.address.trim().slice(0, 240),
              roleNote: params.roleNote.trim().slice(0, 240),
              lastSheetDate: params.lastSheetDate,
              updatedAtMs: now,
            }
          : w
      )
    : [
        ...current.workers,
        {
          id: makeSafeWorkerDocId(OFFLINE_OWNER_ID, params.workerKey),
          ownerId: OFFLINE_OWNER_ID,
          workerKey: params.workerKey,
          name: params.name.trim().slice(0, 120) || 'Worker',
          phone: params.phone.trim().slice(0, 40),
          address: params.address.trim().slice(0, 240),
          roleNote: params.roleNote.trim().slice(0, 240),
          lastSheetDate: params.lastSheetDate,
          createdAtMs: now,
          updatedAtMs: now,
        },
      ];
  const next = { ...current, workers };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineSyncDailyChart(
  current: OfflineWorkspaceData,
  params: {
    sheetId: string;
    title: string;
    sheetDate: string;
    ratePerThousand: number;
  }
): OfflineWorkspaceData {
  const now = Date.now();
  const sheetEntries = current.entries.filter((e) => e.sheetId === params.sheetId);
  const workerMap = new Map(current.workers.map((w) => [w.workerKey, w]));
  const nextWorkers = [...current.workers];
  for (const e of sheetEntries) {
    const key = e.workerKey || normalizeWorkerKey(e.name);
    const existing = workerMap.get(key);
    if (!existing) {
      const created: WorkerProfileDoc = {
        id: makeSafeWorkerDocId(OFFLINE_OWNER_ID, key),
        ownerId: OFFLINE_OWNER_ID,
        workerKey: key,
        name: e.name,
        phone: '',
        address: '',
        roleNote: '',
        lastSheetDate: params.sheetDate,
        createdAtMs: now,
        updatedAtMs: now,
      };
      workerMap.set(key, created);
      nextWorkers.push(created);
    } else if (params.sheetDate > existing.lastSheetDate) {
      existing.lastSheetDate = params.sheetDate;
      existing.updatedAtMs = now;
    }
  }
  const sheets = current.sheets.map((s) =>
    s.id === params.sheetId
      ? recalcSheetTotals(
          {
            ...s,
            title: params.title.trim().slice(0, 120) || getDefaultSheetTitle(params.sheetDate, 'bn'),
            sheetDate: params.sheetDate,
          },
          current.entries,
          params.ratePerThousand
        )
      : s
  );
  const next = { ...current, sheets, workers: nextWorkers };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineAddPayment(
  current: OfflineWorkspaceData,
  params: {
    workerKey: string;
    workerName: string;
    workerPhone: string;
    amount: number;
    paymentDate: string;
    method: PaymentMethod;
    note: string;
    selectedEntryIds?: string[];
  }
): { next: OfflineWorkspaceData; payment: PaymentRecord } {
  const now = Date.now();
  const cleanName = params.workerName.trim().slice(0, 120) || 'Worker';
  const cleanKey = normalizeWorkerKey(params.workerKey || cleanName);
  const cleanPhone = params.workerPhone.trim().slice(0, 40);
  const cleanNote = params.note.trim().slice(0, 240);
  const cleanPaidIds = Array.isArray(params.selectedEntryIds)
    ? Array.from(new Set(params.selectedEntryIds.filter(Boolean)))
    : undefined;

  const payment: PaymentRecord = {
    id: createSafeId('pay'),
    ownerId: OFFLINE_OWNER_ID,
    workerKey: cleanKey,
    workerName: cleanName,
    workerPhone: cleanPhone,
    amount: Math.round(params.amount * 100) / 100,
    paymentDate: params.paymentDate,
    method: params.method,
    note: cleanNote,
    ...(cleanPaidIds && cleanPaidIds.length > 0 ? { paidEntryIds: cleanPaidIds } : {}),
    createdAtMs: now,
  };

  let workers = current.workers;
  const existingWorker = workers.find((w) => w.workerKey === cleanKey);
  if (!existingWorker) {
    workers = [
      ...workers,
      {
        id: makeSafeWorkerDocId(OFFLINE_OWNER_ID, cleanKey),
        ownerId: OFFLINE_OWNER_ID,
        workerKey: cleanKey,
        name: cleanName,
        phone: cleanPhone,
        address: '',
        roleNote: '',
        lastSheetDate: params.paymentDate,
        createdAtMs: now,
        updatedAtMs: now,
      },
    ];
  } else if (cleanPhone && existingWorker.phone !== cleanPhone) {
    workers = workers.map((w) =>
      w.workerKey === cleanKey
        ? { ...w, phone: cleanPhone, updatedAtMs: now }
        : w
    );
  }

  const next: OfflineWorkspaceData = {
    ...current,
    workers,
    payments: [payment, ...(current.payments || [])],
  };
  saveOfflineWorkspace(next);
  return { next, payment };
}

export function offlineUpdateWorkerPhone(
  current: OfflineWorkspaceData,
  params: {
    workerKey: string;
    workerName: string;
    phone: string;
    paymentId?: string;
    dateIso?: string;
  }
): OfflineWorkspaceData {
  const cleanPhone = params.phone.trim().slice(0, 40);
  if (!cleanPhone) return current;
  const now = Date.now();
  const cleanKey = normalizeWorkerKey(params.workerKey || params.workerName || 'worker');
  const cleanName = params.workerName.trim().slice(0, 120) || 'Worker';

  const existingWorker = current.workers.find((w) => w.workerKey === cleanKey);
  const workers = existingWorker
    ? current.workers.map((w) =>
        w.workerKey === cleanKey ? { ...w, phone: cleanPhone, updatedAtMs: now } : w
      )
    : [
        ...current.workers,
        {
          id: makeSafeWorkerDocId(OFFLINE_OWNER_ID, cleanKey),
          ownerId: OFFLINE_OWNER_ID,
          workerKey: cleanKey,
          name: cleanName,
          phone: cleanPhone,
          address: '',
          roleNote: '',
          lastSheetDate: params.dateIso || new Date().toISOString().slice(0, 10),
          createdAtMs: now,
          updatedAtMs: now,
        },
      ];

  const payments = params.paymentId
    ? (current.payments || []).map((p) =>
        p.id === params.paymentId ? { ...p, workerPhone: cleanPhone } : p
      )
    : current.payments || [];

  const next: OfflineWorkspaceData = {
    ...current,
    workers,
    payments,
  };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineDeletePayment(
  current: OfflineWorkspaceData,
  paymentId: string
): OfflineWorkspaceData {
  const next: OfflineWorkspaceData = {
    ...current,
    payments: (current.payments || []).filter((p) => p.id !== paymentId),
  };
  saveOfflineWorkspace(next);
  return next;
}

export function offlineDeleteWorker(
  current: OfflineWorkspaceData,
  workerKey: string
): OfflineWorkspaceData {
  const cleanKey = normalizeWorkerKey(workerKey);
  const nextEntries = current.entries.filter(
    (e) => (e.workerKey || normalizeWorkerKey(e.name)) !== cleanKey
  );
  const nextPayments = (current.payments || []).filter(
    (p) => (p.workerKey || normalizeWorkerKey(p.workerName)) !== cleanKey
  );
  const nextWorkers = current.workers.filter(
    (w) => normalizeWorkerKey(w.workerKey || w.name) !== cleanKey
  );
  const nextSheets = current.sheets.map((s) =>
    recalcSheetTotals(s, nextEntries, s.ratePerThousand)
  );
  const next: OfflineWorkspaceData = {
    sheets: nextSheets,
    workers: nextWorkers,
    entries: nextEntries,
    payments: nextPayments,
  };
  saveOfflineWorkspace(next);
  return next;
}
