export type Language = 'bn' | 'en';
export type ThemeMode = 'light' | 'dark';
export type WorkspaceTab = 'chart' | 'sheets' | 'profiles' | 'admin' | 'settings';
export type WorkerPeriodFilter = 'all' | 'week' | 'month';

export interface NumberPreset {
  id: string;
  qty1: number;
  qty2: number;
}

export interface TallySheetDoc {
  id: string;
  ownerId: string;
  title: string;
  sheetDate: string; // YYYY-MM-DD
  ratePerThousand: number;
  entryCount: number;
  totalBricks: number;
  totalAmount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface WorkerProfileDoc {
  id: string;
  ownerId: string;
  workerKey: string;
  name: string;
  phone: string;
  address: string;
  roleNote: string;
  avatarUrl?: string;
  avatarEmoji?: string;
  lastSheetDate: string; // YYYY-MM-DD
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LedgerEntry {
  id: string;
  sheetId: string;
  ownerId: string;
  workerKey: string;
  name: string;
  sheetDate: string; // YYYY-MM-DD
  ratePerThousand: number;
  qty1: number;
  qty2: number;
  orderIndex: number;
  createdAt: number;
}

export interface CalculatedEntry extends LedgerEntry {
  totalBricks: number;
  totalAmount: number;
}

export interface PartySummary {
  workerKey: string;
  name: string;
  entryCount: number;
  totalBricks: number;
  totalAmount: number;
}

export interface WorkerMonthlySummary {
  monthKey: string; // YYYY-MM
  label: string;
  entryCount: number;
  dayCount: number;
  totalBricks: number;
  totalAmount: number;
}

export interface UserAccountDoc {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  defaultRate: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdminAccountDoc {
  uid: string;
  email?: string;
  addedBy: string;
  createdAtMs: number;
}

export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'rocket' | 'bank' | 'other';

export interface PaymentRecord {
  id: string;
  ownerId: string;
  workerKey: string;
  workerName: string;
  workerPhone: string;
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  method: PaymentMethod;
  note: string;
  paidEntryIds?: string[];
  createdAtMs: number;
}

export interface ReceiptWorkItem {
  sheetDate: string;
  sectionName: string;
  qty1: number;
  qty2: number;
  totalBricks: number;
  ratePerThousand: number;
  totalAmount: number;
}

export interface AppNotificationItem {
  id: string;
  kind?: 'payment' | 'update';
  title: string;
  body: string;
  workerKey: string;
  workerName: string;
  workerPhone: string;
  amount: number;
  remainingDue: number;
  paymentDate: string;
  method: PaymentMethod;
  smsText: string;
  updateVersionCode?: number;
  updateVersionName?: string;
  createdAtMs: number;
  read: boolean;
}
