import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  LedgerEntry,
  PaymentMethod,
  PaymentRecord,
  TallySheetDoc,
  UserAccountDoc,
  WorkerProfileDoc,
} from '../types/ledger';
import {
  calculateAmount,
  calculateBricks,
  getDefaultSheetTitle,
  getTodayIsoDate,
  normalizeWorkerKey,
} from '../utils/ledger';
import {
  createSafeId,
  makeSafeWorkerDocId,
  type OfflineWorkspaceData,
} from './localOfflineLedger';

const BOOTSTRAP_ADMIN_EMAIL = 'bisoiroy713@gmail.com';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function clampIsoDate(val: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : getTodayIsoDate();
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  if (user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function upsertUserProfile(user: User, defaultRate = 350): Promise<number> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const email = clampStr(user.email || `${user.uid}@local.user`, 254);
    const displayName = clampStr(user.displayName || email.split('@')[0] || 'Manager', 120);
    const photoURL = user.photoURL ? clampStr(user.photoURL, 500) : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email,
        displayName,
        defaultRate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
      return defaultRate;
    }

    const existing = snap.data();
    const rate =
      typeof existing.defaultRate === 'number' && existing.defaultRate >= 0
        ? existing.defaultRate
        : defaultRate;
    const updatePayload: Record<string, unknown> = {
      email,
      displayName,
      defaultRate: rate,
      updatedAt: serverTimestamp(),
    };
    if (photoURL) updatePayload.photoURL = photoURL;
    await updateDoc(ref, updatePayload);
    return rate;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserDefaultRate(uid: string, rate: number): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      defaultRate: Math.max(0, Math.min(1000000, rate)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserSheets(
  uid: string,
  onData: (sheets: TallySheetDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'sheets';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(250));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: TallySheetDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || uid),
          title: String(data.title || ''),
          sheetDate: String(data.sheetDate || getTodayIsoDate()),
          ratePerThousand: Number(data.ratePerThousand ?? 350),
          entryCount: Number(data.entryCount ?? 0),
          totalBricks: Number(data.totalBricks ?? 0),
          totalAmount: Number(data.totalAmount ?? 0),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      list.sort((a, b) => b.sheetDate.localeCompare(a.sheetDate) || b.updatedAtMs - a.updatedAtMs);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Error surfaced via onError
      }
    }
  );
}

export function subscribeUserWorkers(
  uid: string,
  onData: (workers: WorkerProfileDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'workers';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkerProfileDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || uid),
          workerKey: String(data.workerKey || ''),
          name: String(data.name || ''),
          phone: String(data.phone || ''),
          address: String(data.address || ''),
          roleNote: String(data.roleNote || ''),
          lastSheetDate: String(data.lastSheetDate || getTodayIsoDate()),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      list.sort((a, b) => b.lastSheetDate.localeCompare(a.lastSheetDate) || a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Surfaced via onError
      }
    }
  );
}

export function subscribeUserEntries(
  uid: string,
  onData: (entries: LedgerEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'entries';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: LedgerEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sheetId: String(data.sheetId || ''),
          ownerId: String(data.ownerId || uid),
          workerKey: String(data.workerKey || ''),
          name: String(data.name || ''),
          sheetDate: String(data.sheetDate || getTodayIsoDate()),
          ratePerThousand: Number(data.ratePerThousand ?? 350),
          qty1: Number(data.qty1 ?? 0),
          qty2: Number(data.qty2 ?? 0),
          orderIndex: Number(data.orderIndex ?? 0),
          createdAt: tsToMs(data.createdAt),
        };
      });
      list.sort((a, b) => a.orderIndex - b.orderIndex || a.createdAt - b.createdAt);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Surfaced via onError
      }
    }
  );
}

export function subscribeUserPayments(
  uid: string,
  onData: (payments: PaymentRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'payments';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PaymentRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || uid),
          workerKey: String(data.workerKey || ''),
          workerName: String(data.workerName || ''),
          workerPhone: String(data.workerPhone || ''),
          amount: Number(data.amount ?? 0),
          paymentDate: String(data.paymentDate || getTodayIsoDate()),
          method: (data.method as PaymentMethod) || 'cash',
          note: String(data.note || ''),
          createdAtMs: tsToMs(data.createdAt),
        };
      });
      list.sort(
        (a, b) =>
          b.paymentDate.localeCompare(a.paymentDate) ||
          b.createdAtMs - a.createdAtMs
      );
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Surfaced via onError
      }
    }
  );
}

export function subscribeAdminAllSheets(
  onData: (sheets: TallySheetDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'sheets';
  return onSnapshot(
    query(collection(db, path), limit(300)),
    (snapshot) => {
      const list: TallySheetDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || ''),
          title: String(data.title || ''),
          sheetDate: String(data.sheetDate || getTodayIsoDate()),
          ratePerThousand: Number(data.ratePerThousand ?? 350),
          entryCount: Number(data.entryCount ?? 0),
          totalBricks: Number(data.totalBricks ?? 0),
          totalAmount: Number(data.totalAmount ?? 0),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      list.sort((a, b) => b.sheetDate.localeCompare(a.sheetDate));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeAdminAllWorkers(
  onData: (workers: WorkerProfileDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'workers'), limit(300)),
    (snapshot) => {
      const list: WorkerProfileDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || ''),
          workerKey: String(data.workerKey || ''),
          name: String(data.name || ''),
          phone: String(data.phone || ''),
          address: String(data.address || ''),
          roleNote: String(data.roleNote || ''),
          lastSheetDate: String(data.lastSheetDate || getTodayIsoDate()),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeAdminAllEntries(
  onData: (entries: LedgerEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'entries'), limit(500)),
    (snapshot) => {
      const list: LedgerEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          sheetId: String(data.sheetId || ''),
          ownerId: String(data.ownerId || ''),
          workerKey: String(data.workerKey || ''),
          name: String(data.name || ''),
          sheetDate: String(data.sheetDate || getTodayIsoDate()),
          ratePerThousand: Number(data.ratePerThousand ?? 350),
          qty1: Number(data.qty1 ?? 0),
          qty2: Number(data.qty2 ?? 0),
          orderIndex: Number(data.orderIndex ?? 0),
          createdAt: tsToMs(data.createdAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeAdminAllUsers(
  onData: (users: UserAccountDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'users'), limit(150)),
    (snapshot) => {
      const list: UserAccountDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          email: String(data.email || ''),
          displayName: String(data.displayName || ''),
          photoURL: data.photoURL ? String(data.photoURL) : undefined,
          defaultRate: Number(data.defaultRate ?? 350),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function createCloudSheet(params: {
  ownerId: string;
  sheetDate: string;
  title: string;
  ratePerThousand: number;
}): Promise<string> {
  const sheetId = createSafeId('sheet');
  const cleanDate = clampIsoDate(params.sheetDate);
  const cleanTitle = clampStr(params.title || getDefaultSheetTitle(cleanDate, 'bn'), 120);
  const path = `sheets/${sheetId}`;
  try {
    await setDoc(doc(db, 'sheets', sheetId), {
      id: sheetId,
      ownerId: params.ownerId,
      title: cleanTitle,
      sheetDate: cleanDate,
      ratePerThousand: Math.max(0, Math.min(1000000, params.ratePerThousand)),
      entryCount: 0,
      totalBricks: 0,
      totalAmount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return sheetId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudSheetMeta(params: {
  sheetId: string;
  title: string;
  sheetDate: string;
  ratePerThousand: number;
  sheetEntries: LedgerEntry[];
}): Promise<void> {
  const cleanDate = clampIsoDate(params.sheetDate);
  const cleanTitle = clampStr(params.title || getDefaultSheetTitle(cleanDate, 'bn'), 120);
  const cleanRate = Math.max(0, Math.min(1000000, params.ratePerThousand));
  let totalBricks = 0;
  let totalAmount = 0;
  for (const e of params.sheetEntries) {
    const b = calculateBricks(e.qty1, e.qty2);
    totalBricks = Math.round((totalBricks + b) * 1000) / 1000;
    totalAmount = Math.round((totalAmount + calculateAmount(b, cleanRate)) * 100) / 100;
  }
  const path = `sheets/${params.sheetId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'sheets', params.sheetId), {
      title: cleanTitle,
      sheetDate: cleanDate,
      ratePerThousand: cleanRate,
      totalAmount,
      updatedAt: serverTimestamp(),
    });
    for (const e of params.sheetEntries) {
      batch.update(doc(db, 'entries', e.id), {
        sheetDate: cleanDate,
        ratePerThousand: cleanRate,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function ensureWorkerExists(params: {
  ownerId: string;
  workerKey: string;
  name: string;
  sheetDate: string;
}): Promise<void> {
  const workerId = makeSafeWorkerDocId(params.ownerId, params.workerKey);
  const ref = doc(db, 'workers', workerId);
  const path = `workers/${workerId}`;
  try {
    const snap = await getDoc(ref);
    const cleanDate = clampIsoDate(params.sheetDate);
    const cleanName = clampStr(params.name, 120) || 'Worker';
    if (!snap.exists()) {
      await setDoc(ref, {
        id: workerId,
        ownerId: params.ownerId,
        workerKey: clampStr(params.workerKey, 120),
        name: cleanName,
        phone: '',
        address: '',
        roleNote: '',
        lastSheetDate: cleanDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (cleanDate > String(existing.lastSheetDate || '')) {
        await updateDoc(ref, {
          lastSheetDate: cleanDate,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addCloudEntry(params: {
  ownerId: string;
  sheetId: string;
  sheetDate: string;
  ratePerThousand: number;
  name: string;
  qty1: number;
  qty2: number;
  currentEntries: LedgerEntry[];
}): Promise<string> {
  const cleanName = clampStr(params.name, 120) || 'Entry';
  const workerKey = normalizeWorkerKey(cleanName);
  const cleanDate = clampIsoDate(params.sheetDate);
  const cleanRate = Math.max(0, Math.min(1000000, params.ratePerThousand));
  const entryId = createSafeId('entry');
  const nextOrder =
    params.currentEntries.reduce((max, e) => Math.max(max, e.orderIndex ?? 0), 0) + 1;

  const newBricks = calculateBricks(params.qty1, params.qty2);
  let totalBricks = newBricks;
  let totalAmount = calculateAmount(newBricks, cleanRate);
  for (const e of params.currentEntries) {
    const b = calculateBricks(e.qty1, e.qty2);
    totalBricks = Math.round((totalBricks + b) * 1000) / 1000;
    totalAmount = Math.round((totalAmount + calculateAmount(b, cleanRate)) * 100) / 100;
  }

  const path = `entries/${entryId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'entries', entryId), {
      id: entryId,
      sheetId: params.sheetId,
      ownerId: params.ownerId,
      workerKey,
      name: cleanName,
      sheetDate: cleanDate,
      ratePerThousand: cleanRate,
      qty1: params.qty1,
      qty2: params.qty2,
      orderIndex: nextOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'sheets', params.sheetId), {
      entryCount: params.currentEntries.length + 1,
      totalBricks,
      totalAmount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await ensureWorkerExists({
      ownerId: params.ownerId,
      workerKey,
      name: cleanName,
      sheetDate: cleanDate,
    });
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return entryId;
  }
}

export async function updateCloudEntry(params: {
  ownerId: string;
  sheetId: string;
  sheetDate: string;
  entryId: string;
  name: string;
  qty1: number;
  qty2: number;
  ratePerThousand: number;
  currentEntries: LedgerEntry[];
}): Promise<void> {
  const cleanName = clampStr(params.name, 120) || 'Entry';
  const workerKey = normalizeWorkerKey(cleanName);
  const cleanRate = Math.max(0, Math.min(1000000, params.ratePerThousand));

  let totalBricks = 0;
  let totalAmount = 0;
  for (const e of params.currentEntries) {
    const q1 = e.id === params.entryId ? params.qty1 : e.qty1;
    const q2 = e.id === params.entryId ? params.qty2 : e.qty2;
    const b = calculateBricks(q1, q2);
    totalBricks = Math.round((totalBricks + b) * 1000) / 1000;
    totalAmount = Math.round((totalAmount + calculateAmount(b, cleanRate)) * 100) / 100;
  }

  const path = `entries/${params.entryId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'entries', params.entryId), {
      workerKey,
      name: cleanName,
      qty1: params.qty1,
      qty2: params.qty2,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'sheets', params.sheetId), {
      entryCount: params.currentEntries.length,
      totalBricks,
      totalAmount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await ensureWorkerExists({
      ownerId: params.ownerId,
      workerKey,
      name: cleanName,
      sheetDate: params.sheetDate,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudEntry(params: {
  sheetId: string;
  entryId: string;
  ratePerThousand: number;
  currentEntries: LedgerEntry[];
}): Promise<void> {
  const remaining = params.currentEntries.filter((e) => e.id !== params.entryId);
  const cleanRate = Math.max(0, Math.min(1000000, params.ratePerThousand));
  let totalBricks = 0;
  let totalAmount = 0;
  for (const e of remaining) {
    const b = calculateBricks(e.qty1, e.qty2);
    totalBricks = Math.round((totalBricks + b) * 1000) / 1000;
    totalAmount = Math.round((totalAmount + calculateAmount(b, cleanRate)) * 100) / 100;
  }
  const path = `entries/${params.entryId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'entries', params.entryId));
    batch.update(doc(db, 'sheets', params.sheetId), {
      entryCount: remaining.length,
      totalBricks,
      totalAmount,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearCloudSheetEntries(params: {
  sheetId: string;
  currentEntries: LedgerEntry[];
}): Promise<void> {
  const path = `sheets/${params.sheetId}`;
  try {
    const batch = writeBatch(db);
    for (const e of params.currentEntries) {
      batch.delete(doc(db, 'entries', e.id));
    }
    batch.update(doc(db, 'sheets', params.sheetId), {
      entryCount: 0,
      totalBricks: 0,
      totalAmount: 0,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCloudSheet(sheetId: string, ownerId: string): Promise<void> {
  const path = `sheets/${sheetId}`;
  try {
    const q = query(
      collection(db, 'entries'),
      where('ownerId', '==', ownerId),
      where('sheetId', '==', sheetId),
      limit(500)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'sheets', sheetId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudWorkerBiodata(params: {
  ownerId: string;
  workerKey: string;
  name: string;
  phone: string;
  address: string;
  roleNote: string;
  lastSheetDate: string;
}): Promise<void> {
  const workerId = makeSafeWorkerDocId(params.ownerId, params.workerKey);
  const path = `workers/${workerId}`;
  const ref = doc(db, 'workers', workerId);
  try {
    const snap = await getDoc(ref);
    const cleanName = clampStr(params.name, 120) || 'Worker';
    const cleanPhone = clampStr(params.phone, 40);
    const cleanAddress = clampStr(params.address, 240);
    const cleanRole = clampStr(params.roleNote, 240);
    const cleanDate = clampIsoDate(params.lastSheetDate);

    if (!snap.exists()) {
      await setDoc(ref, {
        id: workerId,
        ownerId: params.ownerId,
        workerKey: clampStr(params.workerKey, 120),
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        roleNote: cleanRole,
        lastSheetDate: cleanDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        roleNote: cleanRole,
        lastSheetDate: cleanDate,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudDailyChart(params: {
  ownerId: string;
  sheetId: string;
  title: string;
  sheetDate: string;
  ratePerThousand: number;
  sheetEntries: LedgerEntry[];
}): Promise<void> {
  await updateCloudSheetMeta({
    sheetId: params.sheetId,
    title: params.title,
    sheetDate: params.sheetDate,
    ratePerThousand: params.ratePerThousand,
    sheetEntries: params.sheetEntries,
  });

  const seenWorkers = new Map<string, string>();
  for (const e of params.sheetEntries) {
    const key = e.workerKey || normalizeWorkerKey(e.name);
    if (!seenWorkers.has(key)) {
      seenWorkers.set(key, e.name);
    }
  }

  for (const [workerKey, name] of seenWorkers.entries()) {
    await ensureWorkerExists({
      ownerId: params.ownerId,
      workerKey,
      name,
      sheetDate: params.sheetDate,
    });
  }
}

export async function importOfflineDataToCloud(
  ownerId: string,
  data: OfflineWorkspaceData
): Promise<number> {
  let importedSheets = 0;
  for (const s of data.sheets) {
    const sheetId = createSafeId('sheet');
    const sheetRows = data.entries.filter((e) => e.sheetId === s.id);
    const cleanDate = clampIsoDate(s.sheetDate);
    const cleanRate = Math.max(0, Math.min(1000000, s.ratePerThousand));
    let totalBricks = 0;
    let totalAmount = 0;
    for (const r of sheetRows) {
      const b = calculateBricks(r.qty1, r.qty2);
      totalBricks = Math.round((totalBricks + b) * 1000) / 1000;
      totalAmount = Math.round((totalAmount + calculateAmount(b, cleanRate)) * 100) / 100;
    }

    try {
      await setDoc(doc(db, 'sheets', sheetId), {
        id: sheetId,
        ownerId,
        title: clampStr(s.title || getDefaultSheetTitle(cleanDate, 'bn'), 120),
        sheetDate: cleanDate,
        ratePerThousand: cleanRate,
        entryCount: sheetRows.length,
        totalBricks,
        totalAmount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const batch = writeBatch(db);
      for (let i = 0; i < sheetRows.length; i++) {
        const r = sheetRows[i];
        const entryId = createSafeId('entry');
        const cleanName = clampStr(r.name, 120) || 'Entry';
        batch.set(doc(db, 'entries', entryId), {
          id: entryId,
          sheetId,
          ownerId,
          workerKey: normalizeWorkerKey(cleanName),
          name: cleanName,
          sheetDate: cleanDate,
          ratePerThousand: cleanRate,
          qty1: r.qty1 > 0 ? r.qty1 : 1,
          qty2: r.qty2 > 0 ? r.qty2 : 1,
          orderIndex: i + 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      importedSheets += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `sheets/${sheetId}`);
    }
  }

  for (const w of data.workers) {
    await saveCloudWorkerBiodata({
      ownerId,
      workerKey: normalizeWorkerKey(w.workerKey || w.name),
      name: w.name,
      phone: w.phone,
      address: w.address,
      roleNote: w.roleNote,
      lastSheetDate: w.lastSheetDate,
    });
  }

  for (const p of data.payments || []) {
    await addCloudPayment({
      ownerId,
      workerKey: normalizeWorkerKey(p.workerKey || p.workerName),
      workerName: p.workerName,
      workerPhone: p.workerPhone || '',
      amount: p.amount > 0 ? p.amount : 1,
      paymentDate: clampIsoDate(p.paymentDate),
      method: p.method || 'cash',
      note: p.note || '',
    });
  }

  return importedSheets;
}

export async function addCloudPayment(params: {
  ownerId: string;
  workerKey: string;
  workerName: string;
  workerPhone: string;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  note: string;
}): Promise<PaymentRecord> {
  const paymentId = createSafeId('pay');
  const cleanName = clampStr(params.workerName, 120) || 'Worker';
  const cleanKey = normalizeWorkerKey(params.workerKey || cleanName);
  const cleanPhone = clampStr(params.workerPhone, 40);
  const cleanDate = clampIsoDate(params.paymentDate);
  const cleanAmount = Math.max(1, Math.min(100000000, Math.round(params.amount * 100) / 100));
  const cleanNote = clampStr(params.note, 240);
  const path = `payments/${paymentId}`;

  try {
    await setDoc(doc(db, 'payments', paymentId), {
      id: paymentId,
      ownerId: params.ownerId,
      workerKey: cleanKey,
      workerName: cleanName,
      workerPhone: cleanPhone,
      amount: cleanAmount,
      paymentDate: cleanDate,
      method: params.method,
      note: cleanNote,
      createdAt: serverTimestamp(),
    });

    // Save worker profile / phone number if missing
    const workerId = makeSafeWorkerDocId(params.ownerId, cleanKey);
    const workerRef = doc(db, 'workers', workerId);
    const workerSnap = await getDoc(workerRef);
    if (!workerSnap.exists()) {
      await setDoc(workerRef, {
        id: workerId,
        ownerId: params.ownerId,
        workerKey: cleanKey,
        name: cleanName,
        phone: cleanPhone,
        address: '',
        roleNote: '',
        lastSheetDate: cleanDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (cleanPhone && cleanPhone !== String(workerSnap.data().phone || '').trim()) {
      await updateDoc(workerRef, {
        phone: cleanPhone,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      id: paymentId,
      ownerId: params.ownerId,
      workerKey: cleanKey,
      workerName: cleanName,
      workerPhone: cleanPhone,
      amount: cleanAmount,
      paymentDate: cleanDate,
      method: params.method,
      note: cleanNote,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudPayment(paymentId: string): Promise<void> {
  const path = `payments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'payments', paymentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSingleDocSafe(collectionName: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, collectionName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${id}`);
  }
}
