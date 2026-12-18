import type {
  CalculatedEntry,
  Language,
  LedgerEntry,
  NumberPreset,
  PartySummary,
  TallySheetDoc,
  ThemeMode,
  WorkerMonthlySummary,
} from '../types/ledger';

const PRESETS_STORAGE_KEY = 'brick_kiln_number_presets_v1';
const THEME_STORAGE_KEY = 'brick_kiln_theme_v1';
const LANG_STORAGE_KEY = 'brick_kiln_lang_v1';
const LEGACY_ENTRIES_KEY = 'brick_kiln_legacy_entries_v1';

const DEFAULT_PRESETS: NumberPreset[] = [
  { id: 'p_12_25', qty1: 12, qty2: 25 },
  { id: 'p_10_20', qty1: 10, qty2: 20 },
  { id: 'p_15_20', qty1: 15, qty2: 20 },
  { id: 'p_20_25', qty1: 20, qty2: 25 },
];

export function calculateBricks(qty1: number, qty2: number): number {
  return Math.round(qty1 * qty2 * 1000) / 1000;
}

export function calculateAmount(totalBricks: number, ratePerThousand: number): number {
  return Math.round(((totalBricks / 1000) * ratePerThousand) * 100) / 100;
}

export function formatCleanNumber(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

const BENGALI_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function normalizeNumericInput(raw: string): string {
  let out = '';
  let seenDot = false;
  for (const ch of raw) {
    const mapped = BENGALI_DIGITS[ch] ?? ch;
    if (mapped >= '0' && mapped <= '9') {
      out += mapped;
    } else if (mapped === '.' && !seenDot) {
      out += '.';
      seenDot = true;
    }
  }
  return out;
}

export function normalizeWorkerKey(name: string): string {
  const cleaned = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return cleaned.slice(0, 120) || 'entry';
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const BN_WEEKDAYS = [
  'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার',
];
const EN_WEEKDAYS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

export function formatSheetDateParts(isoDate: string, lang: Language) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : getTodayIsoDate();
  const [y, m, d] = valid.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const monthIdx = Math.max(0, Math.min(11, m - 1));
  const weekdayIdx = dt.getDay();
  const monthName = lang === 'bn' ? BN_MONTHS[monthIdx] : EN_MONTHS[monthIdx];
  const weekday = lang === 'bn' ? BN_WEEKDAYS[weekdayIdx] : EN_WEEKDAYS[weekdayIdx];
  const fullText =
    lang === 'bn'
      ? `${d} ${monthName} ${y} (${weekday})`
      : `${monthName} ${d}, ${y} (${weekday})`;
  const shortText = `${valid}`;
  return {
    isoDate: valid,
    year: String(y),
    month: monthName,
    day: String(d),
    weekday,
    fullText,
    shortText,
  };
}

export function getDefaultSheetTitle(isoDate: string, lang: Language): string {
  const parts = formatSheetDateParts(isoDate, lang);
  return lang === 'bn' ? `টালি শিট - ${parts.isoDate}` : `Tally Sheet - ${parts.isoDate}`;
}

export function formatMonthKeyLabel(monthKey: string, lang: Language): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Math.max(0, Math.min(11, (Number(mStr) || 1) - 1));
  const monthName = lang === 'bn' ? BN_MONTHS[mIdx] : EN_MONTHS[mIdx];
  return `${monthName} ${yStr || ''}`.trim();
}

export function summarizeByParty(entries: CalculatedEntry[]): PartySummary[] {
  const map = new Map<string, PartySummary>();
  for (const entry of entries) {
    const key = entry.workerKey || normalizeWorkerKey(entry.name);
    const existing = map.get(key);
    if (existing) {
      existing.entryCount += 1;
      existing.totalBricks = Math.round((existing.totalBricks + entry.totalBricks) * 1000) / 1000;
      existing.totalAmount = Math.round((existing.totalAmount + entry.totalAmount) * 100) / 100;
    } else {
      map.set(key, {
        workerKey: key,
        name: entry.name.trim(),
        entryCount: 1,
        totalBricks: entry.totalBricks,
        totalAmount: entry.totalAmount,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalBricks - a.totalBricks);
}

export function summarizeWorkerByMonth(
  entries: CalculatedEntry[],
  lang: Language
): WorkerMonthlySummary[] {
  const map = new Map<
    string,
    { dates: Set<string>; entryCount: number; totalBricks: number; totalAmount: number }
  >();
  for (const entry of entries) {
    const monthKey = entry.sheetDate.slice(0, 7);
    const existing = map.get(monthKey);
    if (existing) {
      existing.dates.add(entry.sheetDate);
      existing.entryCount += 1;
      existing.totalBricks = Math.round((existing.totalBricks + entry.totalBricks) * 1000) / 1000;
      existing.totalAmount = Math.round((existing.totalAmount + entry.totalAmount) * 100) / 100;
    } else {
      map.set(monthKey, {
        dates: new Set([entry.sheetDate]),
        entryCount: 1,
        totalBricks: entry.totalBricks,
        totalAmount: entry.totalAmount,
      });
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, val]) => ({
      monthKey,
      label: formatMonthKeyLabel(monthKey, lang),
      entryCount: val.entryCount,
      dayCount: val.dates.size,
      totalBricks: val.totalBricks,
      totalAmount: val.totalAmount,
    }));
}

export function toCalculatedEntries(
  entries: LedgerEntry[],
  overrideRate?: number
): CalculatedEntry[] {
  return entries.map((entry) => {
    const effectiveRate =
      typeof overrideRate === 'number' ? overrideRate : entry.ratePerThousand;
    const totalBricks = calculateBricks(entry.qty1, entry.qty2);
    const totalAmount = calculateAmount(totalBricks, effectiveRate);
    return {
      ...entry,
      totalBricks,
      totalAmount,
    };
  });
}

export function formatPlainTextLedger(
  entries: CalculatedEntry[],
  rate: number,
  lang: Language,
  sheetTitle?: string,
  sheetDate?: string
): string {
  const totalBricks = entries.reduce((sum, e) => sum + e.totalBricks, 0);
  const totalAmount = entries.reduce((sum, e) => sum + e.totalAmount, 0);
  const maxNameLen = Math.max(6, ...entries.map((e) => e.name.trim().length));
  const maxExprLen = Math.max(
    8,
    ...entries.map((e) => `${formatCleanNumber(e.qty1)}×${formatCleanNumber(e.qty2)}=`.length)
  );
  const maxBricksLen = Math.max(
    formatCleanNumber(totalBricks).length,
    ...entries.map((e) => formatCleanNumber(e.totalBricks).length)
  );
  const dateLine = sheetDate ? formatSheetDateParts(sheetDate, lang).fullText : '';
  const titlePrefix = sheetTitle ? `${sheetTitle} · ` : '';
  const header =
    lang === 'bn'
      ? `${titlePrefix}ইটভাটা লেজার (${dateLine ? `${dateLine} · ` : ''}দর: ${formatCleanNumber(rate)} টাকা / ১,০০০ ইট)`
      : `${titlePrefix}Brick Kiln Ledger (${dateLine ? `${dateLine} · ` : ''}Rate: ${formatCleanNumber(rate)} Tk / 1,000)`;
  const lines = entries.map((e) => {
    const nameCol = e.name.trim().padEnd(maxNameLen + 3, ' ');
    const expr = `${formatCleanNumber(e.qty1)}×${formatCleanNumber(e.qty2)}=`.padEnd(maxExprLen + 1, ' ');
    const bricks = formatCleanNumber(e.totalBricks).padStart(maxBricksLen, ' ');
    const amount = formatCleanNumber(e.totalAmount);
    return `${nameCol}${expr}${bricks} = ${amount}`;
  });
  const divider = '─'.repeat(Math.max(32, maxNameLen + maxExprLen + maxBricksLen + 12));
  const totalLabel = (lang === 'bn' ? 'সর্বমোট' : 'TOTAL').padEnd(maxNameLen + maxExprLen + 4, ' ');
  const totalLine = `${totalLabel}${formatCleanNumber(totalBricks).padStart(maxBricksLen, ' ')} = ${formatCleanNumber(totalAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`;
  return [header, '', ...lines, divider, totalLine].join('\n');
}

export function formatWorkerPlainTextFile(
  workerName: string,
  periodLabel: string,
  entries: CalculatedEntry[],
  lang: Language
): string {
  const totalBricks = entries.reduce((sum, e) => sum + e.totalBricks, 0);
  const totalAmount = entries.reduce((sum, e) => sum + e.totalAmount, 0);
  const header = `${workerName} — ${periodLabel}`;
  const lines = entries.map((e) => {
    const dateShort = formatSheetDateParts(e.sheetDate, lang).shortText;
    return `${dateShort}   ${formatCleanNumber(e.qty1)}×${formatCleanNumber(e.qty2)}= ${formatCleanNumber(e.totalBricks)} = ${formatCleanNumber(e.totalAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`;
  });
  const divider = '─'.repeat(42);
  const totalLine =
    lang === 'bn'
      ? `সর্বমোট (${entries.length} লাইন): ${formatCleanNumber(totalBricks)} ইট = ${formatCleanNumber(totalAmount)} টাকা`
      : `TOTAL (${entries.length} lines): ${formatCleanNumber(totalBricks)} bricks = ${formatCleanNumber(totalAmount)} Tk`;
  return [header, '', ...lines, divider, totalLine].join('\n');
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildCsvContent(
  entries: CalculatedEntry[],
  rate: number,
  sheetTitle?: string,
  sheetDate?: string
): string {
  const dateParts = sheetDate ? formatSheetDateParts(sheetDate, 'en') : null;
  const metaRows: string[] = [];
  if (sheetTitle) metaRows.push(`Sheet,${escapeCsv(sheetTitle)}`);
  if (dateParts) metaRows.push(`Date,${dateParts.isoDate} (${dateParts.weekday})`);
  metaRows.push(`Rate per 1000,${formatCleanNumber(rate)}`);
  metaRows.push('');
  const rows: string[] = [
    ...metaRows,
    'Name,Pati,Line,Total Bricks,Rate per 1000,Total Amount',
    ...entries.map((e) =>
      [
        escapeCsv(e.name.trim()),
        formatCleanNumber(e.qty1),
        formatCleanNumber(e.qty2),
        formatCleanNumber(e.totalBricks),
        formatCleanNumber(rate),
        formatCleanNumber(e.totalAmount),
      ].join(',')
    ),
  ];
  const totalBricks = entries.reduce((sum, e) => sum + e.totalBricks, 0);
  const totalAmount = entries.reduce((sum, e) => sum + e.totalAmount, 0);
  rows.push(
    `TOTAL,,,${formatCleanNumber(totalBricks)},${formatCleanNumber(rate)},${formatCleanNumber(totalAmount)}`
  );
  return '\uFEFF' + rows.join('\n');
}

export function buildWorkerCsvContent(
  workerName: string,
  periodLabel: string,
  entries: CalculatedEntry[],
  phone?: string,
  address?: string,
  roleNote?: string
): string {
  const metaRows: string[] = [
    `Worker Name,${escapeCsv(workerName)}`,
    `Period,${escapeCsv(periodLabel)}`,
  ];
  if (phone) metaRows.push(`Phone,${escapeCsv(phone)}`);
  if (address) metaRows.push(`Address,${escapeCsv(address)}`);
  if (roleNote) metaRows.push(`Note,${escapeCsv(roleNote)}`);
  metaRows.push('');
  const rows: string[] = [
    ...metaRows,
    'Date,Weekday,Name,Pati,Line,Total Bricks,Rate per 1000,Total Amount',
    ...entries.map((e) => {
      const dateInfo = formatSheetDateParts(e.sheetDate, 'en');
      return [
        e.sheetDate,
        escapeCsv(dateInfo.weekday),
        escapeCsv(e.name),
        formatCleanNumber(e.qty1),
        formatCleanNumber(e.qty2),
        formatCleanNumber(e.totalBricks),
        formatCleanNumber(e.ratePerThousand),
        formatCleanNumber(e.totalAmount),
      ].join(',');
    }),
  ];
  const totalBricks = entries.reduce((sum, e) => sum + e.totalBricks, 0);
  const totalAmount = entries.reduce((sum, e) => sum + e.totalAmount, 0);
  rows.push(`TOTAL,,,,,${formatCleanNumber(totalBricks)},,${formatCleanNumber(totalAmount)}`);
  return '\uFEFF' + rows.join('\n');
}

export function buildAllSheetsCsvContent(sheets: TallySheetDoc[], lang: Language): string {
  const rows: string[] = [
    'Date,Weekday,Sheet Title,Rate per 1000,Lines,Total Bricks,Total Amount',
    ...sheets.map((s) => {
      const dateInfo = formatSheetDateParts(s.sheetDate, lang);
      return [
        s.sheetDate,
        escapeCsv(dateInfo.weekday),
        escapeCsv(s.title),
        formatCleanNumber(s.ratePerThousand),
        String(s.entryCount),
        formatCleanNumber(s.totalBricks),
        formatCleanNumber(s.totalAmount),
      ].join(',');
    }),
  ];
  const grandBricks = sheets.reduce((sum, s) => sum + s.totalBricks, 0);
  const grandAmount = sheets.reduce((sum, s) => sum + s.totalAmount, 0);
  const grandLines = sheets.reduce((sum, s) => sum + s.entryCount, 0);
  rows.push(
    `GRAND TOTAL,,,,${grandLines},${formatCleanNumber(grandBricks)},${formatCleanNumber(grandAmount)}`
  );
  return '\uFEFF' + rows.join('\n');
}

export function loadNumberPresets(): NumberPreset[] {
  if (typeof window === 'undefined') return DEFAULT_PRESETS;
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRESETS;
    const parsed = JSON.parse(raw) as NumberPreset[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_PRESETS;
  } catch {
    return DEFAULT_PRESETS;
  }
}

export function saveNumberPresets(presets: NumberPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveStoredTheme(theme: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore
  }
}

export function loadStoredLang(): Language {
  if (typeof window === 'undefined') return 'bn';
  try {
    const val = window.localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'en' ? 'en' : 'bn';
  } catch {
    return 'bn';
  }
}

export function saveStoredLang(lang: Language): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore
  }
}

export interface LegacyLocalEntry {
  name: string;
  qty1: number;
  qty2: number;
}

export function loadLegacyLocalEntries(): LegacyLocalEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LEGACY_ENTRIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LegacyLocalEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearLegacyLocalEntries(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_ENTRIES_KEY);
  } catch {
    // Ignore
  }
}
