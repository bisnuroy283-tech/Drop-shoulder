import { jsPDF } from 'jspdf';
import type {
  CalculatedEntry,
  Language,
  PartySummary,
  PaymentRecord,
  ReceiptWorkItem,
  TallySheetDoc,
  WorkerProfileDoc,
} from '../types/ledger';
import { formatCleanNumber, formatSheetDateParts, getTodayIsoDate } from './ledger';
import { formatPaymentMethodLabel } from './paymentNotifications';

export interface GeneratedPdfResult {
  fileName: string;
  title: string;
  blob: Blob;
  blobUrl: string;
  pageDataUrls: string[];
}

export interface WorkerDirectoryPdfRow {
  name: string;
  phone: string;
  dayCount: number;
  totalBricks: number;
  totalAmount: number;
  totalPaid: number;
  due: number;
}

const PAGE_W = 794;
const PAGE_H = 1123;
const CANVAS_SCALE = 2;
const MARGIN_X = 42;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_Y = PAGE_H - 34;
const MAX_CONTENT_Y = PAGE_H - 64;

const FONT_STACK =
  '"Hind Siliguri", "Noto Sans Bengali", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const MONO_STACK =
  '"JetBrains Mono", "Hind Siliguri", "Noto Sans Bengali", ui-monospace, SFMono-Regular, monospace';

async function waitForFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    const loaders = [
      document.fonts.load('400 14px "Hind Siliguri"'),
      document.fonts.load('700 14px "Hind Siliguri"'),
      document.fonts.load('400 14px "Noto Sans Bengali"'),
      document.fonts.ready,
    ];
    await Promise.race([
      Promise.allSettled(loaders),
      new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
    ]);
  } catch {
    // Offline fallback fonts will be used immediately
  }
}

interface PdfColumn {
  label: string;
  x: number;
  width: number;
  align?: 'left' | 'right';
  mono?: boolean;
}

interface PdfKpiItem {
  label: string;
  value: string;
  accent?: 'default' | 'emerald' | 'sky' | 'amber';
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '—';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let end = clean.length;
  while (end > 1 && ctx.measureText(`${clean.slice(0, end)}…`).width > maxWidth) {
    end--;
  }
  return `${clean.slice(0, Math.max(1, end))}…`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

const PAID_RED = '#dc2626';
const PAID_RED_DARK = '#b91c1c';
const PAID_RED_BG = '#fef2f2';
const PAID_RED_BORDER = '#fecaca';

function drawRedCheckmark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size = 10,
  color = PAID_RED
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.8, size * 0.22);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.52);
  ctx.lineTo(x + size * 0.36, y + size * 0.88);
  ctx.lineTo(x + size, y + size * 0.14);
  ctx.stroke();
  ctx.restore();
}

class A4CanvasBuilder {
  private canvases: HTMLCanvasElement[] = [];
  private ctx!: CanvasRenderingContext2D;
  private y = 0;
  private readonly brandTitle: string;
  private readonly docTitle: string;
  private readonly subtitle: string;
  private readonly lang: Language;

  constructor(params: {
    lang: Language;
    docTitle: string;
    subtitle: string;
  }) {
    this.lang = params.lang;
    this.brandTitle =
      params.lang === 'bn'
        ? 'ইটভাটা লেজার | Brick Kiln Ledger'
        : 'Brick Kiln Ledger | ইটভাটা লেজার';
    this.docTitle = params.docTitle;
    this.subtitle = params.subtitle;
    this.newPage(true);
  }

  get currentY(): number {
    return this.y;
  }

  newPage(isFirst = false) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W * CANVAS_SCALE;
    canvas.height = PAGE_H * CANVAS_SCALE;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Top accent strip
    ctx.fillStyle = '#c2410c';
    ctx.fillRect(0, 0, PAGE_W, 8);

    this.canvases.push(canvas);
    this.ctx = ctx;

    if (isFirst) {
      // Header band
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 11px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(this.brandTitle, MARGIN_X, 34);

      ctx.fillStyle = '#64748b';
      ctx.font = `500 10px ${FONT_STACK}`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `${this.lang === 'bn' ? 'তারিখ' : 'Date'}: ${getTodayIsoDate()}`,
        PAGE_W - MARGIN_X,
        34
      );

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 20px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, this.docTitle, CONTENT_W), MARGIN_X, 62);

      if (this.subtitle) {
        ctx.fillStyle = '#475569';
        ctx.font = `500 11.5px ${FONT_STACK}`;
        ctx.fillText(fitText(ctx, this.subtitle, CONTENT_W), MARGIN_X, 82);
        this.y = 96;
      } else {
        this.y = 78;
      }

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, this.y);
      ctx.lineTo(PAGE_W - MARGIN_X, this.y);
      ctx.stroke();
      this.y += 16;
    } else {
      ctx.fillStyle = '#475569';
      ctx.font = `600 11px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, `${this.docTitle}`, CONTENT_W - 140), MARGIN_X, 36);

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, 48);
      ctx.lineTo(PAGE_W - MARGIN_X, 48);
      ctx.stroke();
      this.y = 64;
    }
  }

  ensureSpace(heightNeeded: number, onNewPage?: () => void) {
    if (this.y + heightNeeded > MAX_CONTENT_Y) {
      this.newPage(false);
      if (onNewPage) onNewPage();
    }
  }

  drawPaidStamp(label: string) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = `700 11.5px ${FONT_STACK}`;
    const textW = ctx.measureText(label).width;
    const stampW = Math.min(230, textW + 40);
    const stampH = 28;
    const sx = PAGE_W - MARGIN_X - stampW;
    const sy = 44;

    roundRectPath(ctx, sx, sy, stampW, stampH, 6);
    ctx.fillStyle = PAID_RED_BG;
    ctx.fill();
    ctx.strokeStyle = PAID_RED;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    drawRedCheckmark(ctx, sx + 10, sy + 8, 12, PAID_RED);
    ctx.fillStyle = PAID_RED;
    ctx.textAlign = 'left';
    ctx.fillText(fitText(ctx, label, stampW - 34), sx + 27, sy + 18);
    ctx.restore();
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(34);
    const ctx = this.ctx;
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 13px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(fitText(ctx, title, CONTENT_W), MARGIN_X, this.y + 12);
    this.y += 24;
  }

  drawInfoGrid(items: { label: string; value: string }[], cols = 2) {
    if (items.length === 0) return;
    const rows = Math.ceil(items.length / cols);
    const gap = 10;
    const colW = (CONTENT_W - gap * (cols - 1)) / cols;
    const rowH = 38;
    const totalH = rows * rowH + 8;
    this.ensureSpace(totalH);

    const ctx = this.ctx;
    items.forEach((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = MARGIN_X + c * (colW + gap);
      const y = this.y + r * (rowH + 6);

      roundRectPath(ctx, x, y, colW, rowH, 8);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = `500 9.5px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, item.label, colW - 18), x + 10, y + 14);

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 11.5px ${FONT_STACK}`;
      ctx.fillText(fitText(ctx, item.value, colW - 18), x + 10, y + 30);
    });

    this.y += rows * (rowH + 6) + 8;
  }

  drawKpiStrip(items: PdfKpiItem[]) {
    if (items.length === 0) return;
    const gap = 10;
    const cardW = (CONTENT_W - gap * (items.length - 1)) / items.length;
    const cardH = 54;
    this.ensureSpace(cardH + 14);

    const ctx = this.ctx;
    items.forEach((item, idx) => {
      const x = MARGIN_X + idx * (cardW + gap);
      const y = this.y;
      const bg =
        item.accent === 'emerald'
          ? '#ecfdf5'
          : item.accent === 'sky'
          ? '#f0f9ff'
          : item.accent === 'amber'
          ? '#fffbeb'
          : '#f8fafc';
      const border =
        item.accent === 'emerald'
          ? '#a7f3d0'
          : item.accent === 'sky'
          ? '#bae6fd'
          : item.accent === 'amber'
          ? '#fde68a'
          : '#e2e8f0';
      const valueColor =
        item.accent === 'emerald'
          ? '#065f46'
          : item.accent === 'sky'
          ? '#075985'
          : item.accent === 'amber'
          ? '#92400e'
          : '#0f172a';

      roundRectPath(ctx, x, y, cardW, cardH, 10);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = `600 10px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, item.label, cardW - 20), x + 12, y + 19);

      ctx.fillStyle = valueColor;
      ctx.font = `700 14.5px ${FONT_STACK}`;
      ctx.fillText(fitText(ctx, item.value, cardW - 20), x + 12, y + 41);
    });

    this.y += cardH + 14;
  }

  drawTableHeader(columns: PdfColumn[]) {
    const headerH = 28;
    const ctx = this.ctx;
    roundRectPath(ctx, MARGIN_X, this.y, CONTENT_W, headerH, 6);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = `700 10.5px ${FONT_STACK}`;
    for (const col of columns) {
      ctx.textAlign = col.align ?? 'left';
      const tx = col.align === 'right' ? col.x + col.width : col.x;
      ctx.fillText(fitText(ctx, col.label, col.width), tx, this.y + 18);
    }
    this.y += headerH + 2;
  }

  drawTableRow(
    columns: PdfColumn[],
    values: string[],
    options: {
      striped?: boolean;
      highlight?: boolean;
      repeatHeader?: boolean;
      paidRow?: boolean;
      checkColIndex?: number;
      redCols?: number[];
    } = {}
  ) {
    const rowH = options.highlight ? 30 : 25;
    this.ensureSpace(rowH + 2, () => {
      if (options.repeatHeader !== false) {
        this.drawTableHeader(columns);
      }
    });

    const ctx = this.ctx;
    if (options.highlight) {
      roundRectPath(ctx, MARGIN_X, this.y + 2, CONTENT_W, rowH - 2, 6);
      ctx.fillStyle = '#ecfdf5';
      ctx.fill();
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else if (options.paidRow) {
      ctx.fillStyle = PAID_RED_BG;
      ctx.fillRect(MARGIN_X, this.y, CONTENT_W, rowH);
    } else if (options.striped) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(MARGIN_X, this.y, CONTENT_W, rowH);
    }

    if (!options.highlight) {
      ctx.strokeStyle = options.paidRow ? PAID_RED_BORDER : '#e2e8f0';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, this.y + rowH);
      ctx.lineTo(PAGE_W - MARGIN_X, this.y + rowH);
      ctx.stroke();
    }

    const redColSet = options.redCols ? new Set(options.redCols) : null;

    columns.forEach((col, i) => {
      const val = values[i] ?? '';
      const isRedCell = Boolean(options.paidRow || redColSet?.has(i));
      const hasCheck = options.checkColIndex === i;

      ctx.fillStyle = options.highlight
        ? '#065f46'
        : isRedCell
        ? PAID_RED_DARK
        : '#0f172a';
      ctx.font = `${options.highlight || isRedCell ? '700' : '500'} ${
        options.highlight ? '11px' : '10.5px'
      } ${col.mono ? MONO_STACK : FONT_STACK}`;
      ctx.textAlign = col.align ?? 'left';

      const ty = options.highlight ? this.y + 20 : this.y + 17;
      if (hasCheck && col.align !== 'right') {
        drawRedCheckmark(ctx, col.x, this.y + 7, 10, PAID_RED);
        ctx.fillText(fitText(ctx, val, Math.max(20, col.width - 14)), col.x + 14, ty);
      } else if (hasCheck && col.align === 'right') {
        const fitted = fitText(ctx, val, Math.max(20, col.width - 14));
        const textW = ctx.measureText(fitted).width;
        const tx = col.x + col.width;
        ctx.fillText(fitted, tx, ty);
        drawRedCheckmark(ctx, tx - textW - 14, this.y + 7, 10, PAID_RED);
      } else {
        const tx = col.align === 'right' ? col.x + col.width : col.x;
        ctx.fillText(fitText(ctx, val, col.width), tx, ty);
      }
    });

    this.y += rowH;
  }

  drawNoteBox(label: string, text: string) {
    if (!text.trim()) return;
    this.ensureSpace(58);
    const ctx = this.ctx;
    roundRectPath(ctx, MARGIN_X, this.y, CONTENT_W, 48, 8);
    ctx.fillStyle = '#fffbeb';
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#92400e';
    ctx.font = `700 10px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, MARGIN_X + 12, this.y + 17);

    ctx.fillStyle = '#1e293b';
    ctx.font = `500 11px ${FONT_STACK}`;
    ctx.fillText(fitText(ctx, text, CONTENT_W - 24), MARGIN_X + 12, this.y + 35);
    this.y += 58;
  }

  addSpace(px: number) {
    this.y += px;
  }

  build(fileName: string): GeneratedPdfResult {
    const totalPages = this.canvases.length;
    const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
    const ptW = doc.internal.pageSize.getWidth();
    const ptH = doc.internal.pageSize.getHeight();
    const pageDataUrls: string[] = [];

    this.canvases.forEach((canvas, idx) => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN_X, FOOTER_Y - 14);
        ctx.lineTo(PAGE_W - MARGIN_X, FOOTER_Y - 14);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = `500 9.5px ${FONT_STACK}`;
        ctx.textAlign = 'left';
        ctx.fillText(this.brandTitle, MARGIN_X, FOOTER_Y);

        ctx.textAlign = 'right';
        const pageStr =
          this.lang === 'bn'
            ? `পৃষ্ঠা ${idx + 1} / ${totalPages}`
            : `Page ${idx + 1} of ${totalPages}`;
        ctx.fillText(pageStr, PAGE_W - MARGIN_X, FOOTER_Y);
      }

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      pageDataUrls.push(imgData);
      if (idx > 0) doc.addPage();
      doc.addImage(imgData, 'JPEG', 0, 0, ptW, ptH, undefined, 'FAST');
    });

    const blob = doc.output('blob');
    const blobUrl = URL.createObjectURL(blob);
    return {
      fileName,
      title: this.docTitle,
      blob,
      blobUrl,
      pageDataUrls,
    };
  }
}

export function revokePdfResult(result: GeneratedPdfResult | null): void {
  if (!result?.blobUrl) return;
  try {
    URL.revokeObjectURL(result.blobUrl);
  } catch {
    // Ignore revoke failures
  }
}

export function canSharePdfFiles(result: GeneratedPdfResult | null): boolean {
  if (!result || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    if (typeof navigator.canShare === 'function') {
      const file = new File([result.blob], result.fileName, { type: 'application/pdf' });
      return navigator.canShare({ files: [file] });
    }
    return true;
  } catch {
    return false;
  }
}

export async function sharePdfResult(result: GeneratedPdfResult): Promise<boolean> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    const file = new File([result.blob], result.fileName, { type: 'application/pdf' });
    await navigator.share({
      title: result.title || result.fileName,
      files: [file],
    });
    return true;
  } catch {
    return false;
  }
}

export async function triggerInAppPdfDownload(result: GeneratedPdfResult): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // 1. Try File System Access API when supported outside cross-origin sandboxed iframes
  const w = window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName: string;
      types: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: result.fileName,
        types: [{ description: 'PDF Document', accept: { 'application/pdf': ['.pdf'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(result.blob);
      await writable.close();
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      // Fall through to anchor download when blocked (e.g. inside iframe / mobile WebView)
    }
  }

  // 2. Standard anchor download with blob URL
  const link = document.createElement('a');
  link.href = result.blobUrl;
  link.download = result.fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ---------------------------------------------------------------------------
// 1. Daily Tally Sheet PDF
// ---------------------------------------------------------------------------
export async function exportDailyTallyPdf(params: {
  entries: CalculatedEntry[];
  sheetTitle: string;
  sheetDate: string;
  ratePerThousand: number;
  paidEntryIds?: Set<string>;
  lang: Language;
}): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const { lang, paidEntryIds } = params;
  const dateInfo = formatSheetDateParts(params.sheetDate, lang);
  const title =
    lang === 'bn' ? 'দৈনিক টালি শিট রিপোর্ট' : 'Daily Tally Sheet Report';
  const paidCount = paidEntryIds
    ? params.entries.filter((e) => paidEntryIds.has(e.id)).length
    : 0;
  const subtitle =
    lang === 'bn'
      ? `শিট: ${params.sheetTitle || dateInfo.fullText} · তারিখ: ${dateInfo.fullText} · দর: ${formatCleanNumber(params.ratePerThousand)} টাকা / ১,০০০`
      : `Sheet: ${params.sheetTitle || dateInfo.fullText} · Date: ${dateInfo.fullText} · Rate: ${formatCleanNumber(params.ratePerThousand)} Tk / 1,000`;

  const totalBricks = params.entries.reduce((s, e) => s + e.totalBricks, 0);
  const totalAmount =
    Math.round(params.entries.reduce((s, e) => s + e.totalAmount, 0) * 100) / 100;

  const builder = new A4CanvasBuilder({ lang, docTitle: title, subtitle });
  if (params.entries.length > 0 && paidCount === params.entries.length) {
    builder.drawPaidStamp(lang === 'bn' ? 'পেমেন্ট হয়ে গেছে' : 'ALL PAID');
  }
  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'মোট সারি' : 'Total Rows',
      value: paidCount > 0 ? `${params.entries.length} (${paidCount} ${lang === 'bn' ? 'পেইড' : 'paid'})` : `${params.entries.length}`,
    },
    {
      label: lang === 'bn' ? 'সর্বমোট ইট' : 'Total Bricks',
      value: `${formatCleanNumber(totalBricks)} ${lang === 'bn' ? 'ইট' : 'bricks'}`,
      accent: 'sky',
    },
    {
      label: lang === 'bn' ? 'সর্বমোট টাকা' : 'Total Amount',
      value: `${formatCleanNumber(totalAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      accent: 'emerald',
    },
  ]);

  const cols: PdfColumn[] = [
    { label: '#', x: MARGIN_X + 6, width: 26, mono: true },
    { label: lang === 'bn' ? 'নাম / বিবরণ' : 'Name / Description', x: MARGIN_X + 36, width: 210 },
    { label: lang === 'bn' ? 'পাটি × লাইন' : 'Pati × Line', x: MARGIN_X + 254, width: 108, mono: true },
    { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 368, width: 88, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট টাকা' : 'Amount', x: MARGIN_X + 462, width: 104, align: 'right', mono: true },
    { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 576, width: 122, align: 'left' },
  ];

  builder.drawTableHeader(cols);
  params.entries.forEach((entry, idx) => {
    const isPaid = Boolean(paidEntryIds?.has(entry.id));
    builder.drawTableRow(
      cols,
      [
        String(idx + 1),
        entry.name,
        `${formatCleanNumber(entry.qty1)} × ${formatCleanNumber(entry.qty2)}`,
        formatCleanNumber(entry.totalBricks),
        `${formatCleanNumber(entry.totalAmount)} ${lang === 'bn' ? '৳' : 'Tk'}`,
        isPaid
          ? lang === 'bn'
            ? 'পেমেন্ট হয়ে গেছে'
            : 'Paid'
          : lang === 'bn'
          ? 'বাকি'
          : 'Unpaid',
      ],
      {
        striped: idx % 2 === 1,
        paidRow: isPaid,
        checkColIndex: isPaid ? 5 : undefined,
      }
    );
  });

  builder.addSpace(4);
  builder.drawTableRow(
    cols,
    [
      '',
      lang === 'bn' ? `সর্বমোট (${params.entries.length} লাইন)` : `GRAND TOTAL (${params.entries.length})`,
      '',
      formatCleanNumber(totalBricks),
      `${formatCleanNumber(totalAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      paidCount > 0
        ? lang === 'bn'
          ? `পেইড: ${paidCount}/${params.entries.length}`
          : `Paid: ${paidCount}/${params.entries.length}`
        : '',
    ],
    { highlight: true, repeatHeader: false }
  );

  return builder.build(`brick-kiln-tally-${params.sheetDate || getTodayIsoDate()}.pdf`);
}

// ---------------------------------------------------------------------------
// 2. Daily Plate Chart (Party Summary) PDF
// ---------------------------------------------------------------------------
export async function exportDailyPlateChartPdf(params: {
  summaries: PartySummary[];
  sheetTitle: string;
  sheetDate: string;
  totalBricks: number;
  totalAmount: number;
  paidWorkerKeys?: Set<string>;
  lang: Language;
}): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const { lang, paidWorkerKeys } = params;
  const dateInfo = formatSheetDateParts(params.sheetDate, lang);
  const title =
    lang === 'bn'
      ? 'দৈনিক প্লেট চার্ট (নামভিত্তিক সারাংশ)'
      : 'Daily Plate Chart (Party Summary)';
  const subtitle = `${params.sheetTitle || dateInfo.fullText} · ${dateInfo.fullText}`;
  const paidCount = paidWorkerKeys
    ? params.summaries.filter((s) => paidWorkerKeys.has(s.workerKey)).length
    : 0;

  const builder = new A4CanvasBuilder({ lang, docTitle: title, subtitle });
  if (params.summaries.length > 0 && paidCount === params.summaries.length) {
    builder.drawPaidStamp(lang === 'bn' ? 'পেমেন্ট হয়ে গেছে' : 'ALL PAID');
  }
  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'মোট শ্রমিক' : 'Workers',
      value: paidCount > 0 ? `${params.summaries.length} (${paidCount} ${lang === 'bn' ? 'পেইড' : 'paid'})` : `${params.summaries.length}`,
    },
    {
      label: lang === 'bn' ? 'সর্বমোট ইট' : 'Total Bricks',
      value: `${formatCleanNumber(params.totalBricks)} ${lang === 'bn' ? 'ইট' : 'bricks'}`,
      accent: 'sky',
    },
    {
      label: lang === 'bn' ? 'সর্বমোট টাকা' : 'Total Amount',
      value: `${formatCleanNumber(params.totalAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      accent: 'emerald',
    },
  ]);

  const cols: PdfColumn[] = [
    { label: '#', x: MARGIN_X + 6, width: 26, mono: true },
    { label: lang === 'bn' ? 'নাম' : 'Worker Name', x: MARGIN_X + 36, width: 256 },
    { label: lang === 'bn' ? 'সারি' : 'Rows', x: MARGIN_X + 298, width: 52, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 356, width: 98, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট টাকা' : 'Amount', x: MARGIN_X + 460, width: 106, align: 'right', mono: true },
    { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 576, width: 122, align: 'left' },
  ];

  builder.drawTableHeader(cols);
  params.summaries.forEach((item, idx) => {
    const isPaid = Boolean(paidWorkerKeys?.has(item.workerKey));
    builder.drawTableRow(
      cols,
      [
        String(idx + 1),
        item.name,
        String(item.entryCount),
        formatCleanNumber(item.totalBricks),
        `${formatCleanNumber(item.totalAmount)} ${lang === 'bn' ? '৳' : 'Tk'}`,
        isPaid
          ? lang === 'bn'
            ? 'পেমেন্ট হয়ে গেছে'
            : 'Paid'
          : lang === 'bn'
          ? 'বাকি'
          : 'Unpaid',
      ],
      {
        striped: idx % 2 === 1,
        paidRow: isPaid,
        checkColIndex: isPaid ? 5 : undefined,
      }
    );
  });

  builder.addSpace(4);
  builder.drawTableRow(
    cols,
    [
      '',
      lang === 'bn' ? `সর্বমোট (${params.summaries.length} জন)` : `GRAND TOTAL (${params.summaries.length})`,
      '',
      formatCleanNumber(params.totalBricks),
      `${formatCleanNumber(params.totalAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      paidCount > 0
        ? lang === 'bn'
          ? `পেইড: ${paidCount}/${params.summaries.length}`
          : `Paid: ${paidCount}/${params.summaries.length}`
        : '',
    ],
    { highlight: true, repeatHeader: false }
  );

  return builder.build(`daily-plate-chart-${params.sheetDate || getTodayIsoDate()}.pdf`);
}

// ---------------------------------------------------------------------------
// 3. Worker Profile File PDF (Biodata + Balances + Entries + Cash Payments)
// ---------------------------------------------------------------------------
export async function exportWorkerProfilePdf(params: {
  workerName: string;
  profile: WorkerProfileDoc | null;
  periodLabel: string;
  entries: CalculatedEntry[];
  payments?: PaymentRecord[];
  sheetTitleById?: Record<string, string>;
  paidEntryIds?: Set<string>;
  lifetimeEarned?: number;
  lifetimePaid?: number;
  lang: Language;
}): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const { lang, paidEntryIds } = params;
  const totalBricks = params.entries.reduce((s, e) => s + e.totalBricks, 0);
  const totalAmount =
    Math.round(params.entries.reduce((s, e) => s + e.totalAmount, 0) * 100) / 100;
  const earned = params.lifetimeEarned ?? totalAmount;
  const paid =
    params.lifetimePaid ??
    Math.round((params.payments || []).reduce((s, p) => s + p.amount, 0) * 100) / 100;
  const due = Math.round((earned - paid) * 100) / 100;
  const isFullyPaid = paid > 0 && due <= 0;

  const title =
    lang === 'bn'
      ? `${params.workerName}-এর হিসাব ফাইল`
      : `Worker Ledger File: ${params.workerName}`;
  const subtitle =
    lang === 'bn'
      ? `সময়কাল: ${params.periodLabel}${params.profile?.phone ? ` · ফোন: ${params.profile.phone}` : ''}`
      : `Period: ${params.periodLabel}${params.profile?.phone ? ` · Phone: ${params.profile.phone}` : ''}`;

  const builder = new A4CanvasBuilder({ lang, docTitle: title, subtitle });

  if (isFullyPaid) {
    builder.drawPaidStamp(lang === 'bn' ? 'পেমেন্ট হয়ে গেছে' : 'PAID');
  }

  const infoItems: { label: string; value: string }[] = [
    { label: lang === 'bn' ? 'নাম' : 'Name', value: params.workerName },
    { label: lang === 'bn' ? 'মোবাইল' : 'Phone', value: params.profile?.phone || '—' },
    { label: lang === 'bn' ? 'ঠিকানা' : 'Address', value: params.profile?.address || '—' },
    { label: lang === 'bn' ? 'কাজের ধরন / নোট' : 'Role / Note', value: params.profile?.roleNote || '—' },
  ];
  builder.drawInfoGrid(infoItems, 2);

  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'মোট হিসাব' : 'Total Billed',
      value: `${formatCleanNumber(earned)} ${lang === 'bn' ? '৳' : 'Tk'}`,
    },
    {
      label: lang === 'bn' ? 'মোট পরিশোধ' : 'Total Paid',
      value: `${formatCleanNumber(paid)} ${lang === 'bn' ? '৳' : 'Tk'}`,
      accent: 'sky',
    },
    {
      label:
        due < 0
          ? lang === 'bn'
            ? 'অগ্রিম জমা'
            : 'Advance'
          : lang === 'bn'
          ? 'বাকি পাওনা'
          : 'Remaining Due',
      value: `${formatCleanNumber(Math.abs(due))} ${lang === 'bn' ? '৳' : 'Tk'}`,
      accent: due < 0 ? 'amber' : 'emerald',
    },
  ]);

  builder.drawSectionTitle(
    lang === 'bn'
      ? `কাজের বিবরণ (${params.entries.length} লাইন)`
      : `Work Entries (${params.entries.length} rows)`
  );

  const cols: PdfColumn[] = [
    { label: lang === 'bn' ? 'তারিখ' : 'Date', x: MARGIN_X + 6, width: 78, mono: true },
    { label: lang === 'bn' ? 'শিট / সেকশন' : 'Sheet', x: MARGIN_X + 88, width: 140 },
    { label: lang === 'bn' ? 'পাটি × লাইন' : 'Pati × Line', x: MARGIN_X + 234, width: 96, mono: true },
    { label: lang === 'bn' ? 'দর' : 'Rate', x: MARGIN_X + 334, width: 52, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 392, width: 82, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট টাকা' : 'Amount', x: MARGIN_X + 480, width: 92, align: 'right', mono: true },
    { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 580, width: 118, align: 'left' },
  ];

  builder.drawTableHeader(cols);
  params.entries.forEach((entry, idx) => {
    const secName = params.sheetTitleById?.[entry.sheetId]?.trim() || '—';
    const isPaid = Boolean(isFullyPaid || paidEntryIds?.has(entry.id));
    builder.drawTableRow(
      cols,
      [
        entry.sheetDate,
        secName,
        `${formatCleanNumber(entry.qty1)} × ${formatCleanNumber(entry.qty2)}`,
        formatCleanNumber(entry.ratePerThousand),
        formatCleanNumber(entry.totalBricks),
        `${formatCleanNumber(entry.totalAmount)} ${lang === 'bn' ? '৳' : 'Tk'}`,
        isPaid
          ? lang === 'bn'
            ? 'পেমেন্ট হয়ে গেছে'
            : 'Paid'
          : lang === 'bn'
          ? 'বাকি'
          : 'Unpaid',
      ],
      {
        striped: idx % 2 === 1,
        paidRow: isPaid,
        checkColIndex: isPaid ? 6 : undefined,
      }
    );
  });

  builder.addSpace(4);
  builder.drawTableRow(
    cols,
    [
      lang === 'bn' ? 'মোট' : 'TOTAL',
      `${params.entries.length} ${lang === 'bn' ? 'লাইন' : 'rows'}`,
      '',
      '',
      formatCleanNumber(totalBricks),
      `${formatCleanNumber(totalAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      isFullyPaid ? (lang === 'bn' ? 'পেমেন্ট সম্পন্ন' : 'Settled') : '',
    ],
    { highlight: true, repeatHeader: false }
  );

  if (params.payments && params.payments.length > 0) {
    builder.addSpace(18);
    builder.drawSectionTitle(
      lang === 'bn'
        ? `নগদ পেমেন্টের ইতিহাস (${params.payments.length}টি)`
        : `Cash Payment History (${params.payments.length})`
    );
    const pCols: PdfColumn[] = [
      { label: lang === 'bn' ? 'তারিখ' : 'Date', x: MARGIN_X + 6, width: 88, mono: true },
      { label: lang === 'bn' ? 'মাধ্যম' : 'Method', x: MARGIN_X + 100, width: 92 },
      { label: lang === 'bn' ? 'বিবরণ / নোট' : 'Note', x: MARGIN_X + 200, width: 256 },
      { label: lang === 'bn' ? 'পরিমাণ' : 'Amount', x: MARGIN_X + 464, width: 108, align: 'right', mono: true },
      { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 580, width: 118, align: 'left' },
    ];
    builder.drawTableHeader(pCols);
    params.payments.forEach((p, idx) => {
      builder.drawTableRow(
        pCols,
        [
          p.paymentDate,
          formatPaymentMethodLabel(p.method, lang),
          p.note || '—',
          `${formatCleanNumber(p.amount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
          lang === 'bn' ? 'পেমেন্ট হয়ে গেছে' : 'Paid',
        ],
        {
          striped: idx % 2 === 1,
          paidRow: true,
          checkColIndex: 4,
        }
      );
    });
  }

  const safeSlug =
    params.workerName
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'worker';
  return builder.build(`worker-ledger-${safeSlug}.pdf`);
}

// ---------------------------------------------------------------------------
// 4. All Saved Sheets Report PDF
// ---------------------------------------------------------------------------
export async function exportAllSheetsPdf(
  sheets: TallySheetDoc[],
  lang: Language = 'bn',
  paidSheetIds?: Set<string>
): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const grandBricks = sheets.reduce((s, x) => s + x.totalBricks, 0);
  const grandAmount =
    Math.round(sheets.reduce((s, x) => s + x.totalAmount, 0) * 100) / 100;
  const grandRows = sheets.reduce((s, x) => s + x.entryCount, 0);
  const paidCount = paidSheetIds
    ? sheets.filter((s) => paidSheetIds.has(s.id)).length
    : 0;

  const title =
    lang === 'bn'
      ? 'সকল দৈনিক শিটের পূর্ণাঙ্গ রিপোর্ট'
      : 'Full Daily Sheets Report';
  const subtitle =
    lang === 'bn'
      ? `মোট শিট: ${sheets.length}টি · তৈরি: ${getTodayIsoDate()}`
      : `Total Sheets: ${sheets.length} · Generated: ${getTodayIsoDate()}`;

  const builder = new A4CanvasBuilder({ lang, docTitle: title, subtitle });
  if (sheets.length > 0 && paidCount === sheets.length) {
    builder.drawPaidStamp(lang === 'bn' ? 'সব পেমেন্ট হয়ে গেছে' : 'ALL PAID');
  }
  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'মোট শিট' : 'Total Sheets',
      value: paidCount > 0 ? `${sheets.length} (${paidCount} ${lang === 'bn' ? 'পেইড' : 'paid'})` : `${sheets.length}`,
    },
    {
      label: lang === 'bn' ? 'মোট এন্ট্রি' : 'Total Entries',
      value: `${grandRows}`,
    },
    {
      label: lang === 'bn' ? 'সর্বমোট ইট' : 'Total Bricks',
      value: `${formatCleanNumber(grandBricks)}`,
      accent: 'sky',
    },
    {
      label: lang === 'bn' ? 'সর্বমোট টাকা' : 'Total Amount',
      value: `${formatCleanNumber(grandAmount)} ${lang === 'bn' ? '৳' : 'Tk'}`,
      accent: 'emerald',
    },
  ]);

  const cols: PdfColumn[] = [
    { label: '#', x: MARGIN_X + 6, width: 24, mono: true },
    { label: lang === 'bn' ? 'তারিখ' : 'Date', x: MARGIN_X + 34, width: 82, mono: true },
    { label: lang === 'bn' ? 'শিটের নাম / শিফট' : 'Sheet Title', x: MARGIN_X + 122, width: 194 },
    { label: lang === 'bn' ? 'সারি' : 'Rows', x: MARGIN_X + 322, width: 42, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 370, width: 92, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট টাকা' : 'Amount', x: MARGIN_X + 468, width: 102, align: 'right', mono: true },
    { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 580, width: 118, align: 'left' },
  ];

  builder.drawTableHeader(cols);
  sheets.forEach((s, idx) => {
    const isPaid = Boolean(paidSheetIds?.has(s.id));
    builder.drawTableRow(
      cols,
      [
        String(idx + 1),
        s.sheetDate,
        s.title || s.sheetDate,
        String(s.entryCount),
        formatCleanNumber(s.totalBricks),
        `${formatCleanNumber(s.totalAmount)} ${lang === 'bn' ? '৳' : 'Tk'}`,
        isPaid
          ? lang === 'bn'
            ? 'পেমেন্ট হয়ে গেছে'
            : 'Paid'
          : lang === 'bn'
          ? 'বাকি'
          : 'Unpaid',
      ],
      {
        striped: idx % 2 === 1,
        paidRow: isPaid,
        checkColIndex: isPaid ? 6 : undefined,
      }
    );
  });

  builder.addSpace(4);
  builder.drawTableRow(
    cols,
    [
      '',
      lang === 'bn' ? 'সর্বমোট' : 'GRAND TOTAL',
      `${sheets.length} ${lang === 'bn' ? 'টি শিট' : 'sheets'}`,
      String(grandRows),
      formatCleanNumber(grandBricks),
      `${formatCleanNumber(grandAmount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      paidCount > 0 ? `${paidCount}/${sheets.length}` : '',
    ],
    { highlight: true, repeatHeader: false }
  );

  return builder.build(`brick-kiln-all-sheets-${getTodayIsoDate()}.pdf`);
}

// ---------------------------------------------------------------------------
// 5. Workers Directory & Balances PDF
// ---------------------------------------------------------------------------
export async function exportWorkersDirectoryPdf(params: {
  workers: WorkerDirectoryPdfRow[];
  lang: Language;
}): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const { workers, lang } = params;
  const totalBricks = workers.reduce((s, w) => s + w.totalBricks, 0);
  const totalBilled =
    Math.round(workers.reduce((s, w) => s + w.totalAmount, 0) * 100) / 100;
  const totalPaid =
    Math.round(workers.reduce((s, w) => s + w.totalPaid, 0) * 100) / 100;
  const totalDue = Math.round((totalBilled - totalPaid) * 100) / 100;
  const paidWorkerCount = workers.filter((w) => w.totalPaid > 0 && w.due <= 0).length;

  const title =
    lang === 'bn'
      ? 'সকল শ্রমিকের হিসাব ও পাওনা তালিকা'
      : 'Worker Directory & Balance Summary';
  const subtitle =
    lang === 'bn'
      ? `মোট শ্রমিক: ${workers.length} জন (পেইড: ${paidWorkerCount} জন) · তারিখ: ${getTodayIsoDate()}`
      : `Total Workers: ${workers.length} (Paid: ${paidWorkerCount}) · Date: ${getTodayIsoDate()}`;

  const builder = new A4CanvasBuilder({ lang, docTitle: title, subtitle });
  if (workers.length > 0 && paidWorkerCount === workers.length) {
    builder.drawPaidStamp(lang === 'bn' ? 'সব পেমেন্ট হয়ে গেছে' : 'ALL PAID');
  }
  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'মোট ইট' : 'Total Bricks',
      value: formatCleanNumber(totalBricks),
    },
    {
      label: lang === 'bn' ? 'মোট বিল' : 'Total Billed',
      value: `${formatCleanNumber(totalBilled)} ${lang === 'bn' ? '৳' : 'Tk'}`,
    },
    {
      label: lang === 'bn' ? 'মোট পরিশোধ' : 'Total Paid',
      value: `${formatCleanNumber(totalPaid)} ${lang === 'bn' ? '৳' : 'Tk'}`,
      accent: 'sky',
    },
    {
      label: lang === 'bn' ? 'বাকি / অগ্রিম' : 'Net Due',
      value: `${formatCleanNumber(totalDue)} ${lang === 'bn' ? '৳' : 'Tk'}`,
      accent: 'emerald',
    },
  ]);

  const cols: PdfColumn[] = [
    { label: '#', x: MARGIN_X + 6, width: 22, mono: true },
    { label: lang === 'bn' ? 'নাম ও ফোন' : 'Name & Phone', x: MARGIN_X + 32, width: 170 },
    { label: lang === 'bn' ? 'দিন' : 'Days', x: MARGIN_X + 206, width: 32, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 242, width: 78, align: 'right', mono: true },
    { label: lang === 'bn' ? 'মোট বিল' : 'Billed', x: MARGIN_X + 326, width: 78, align: 'right', mono: true },
    { label: lang === 'bn' ? 'পরিশোধ' : 'Paid', x: MARGIN_X + 410, width: 78, align: 'right', mono: true },
    { label: lang === 'bn' ? 'বাকি' : 'Due', x: MARGIN_X + 494, width: 76, align: 'right', mono: true },
    { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 578, width: 120, align: 'left' },
  ];

  builder.drawTableHeader(cols);
  workers.forEach((w, idx) => {
    const label = w.phone ? `${w.name} (${w.phone})` : w.name;
    const isPaid = w.totalPaid > 0 && w.due <= 0;
    builder.drawTableRow(
      cols,
      [
        String(idx + 1),
        label,
        String(w.dayCount),
        formatCleanNumber(w.totalBricks),
        formatCleanNumber(w.totalAmount),
        formatCleanNumber(w.totalPaid),
        w.due < 0
          ? `+${formatCleanNumber(Math.abs(w.due))}`
          : formatCleanNumber(w.due),
        isPaid
          ? lang === 'bn'
            ? 'পেমেন্ট হয়ে গেছে'
            : 'Paid'
          : w.totalPaid > 0
          ? lang === 'bn'
            ? 'আংশিক'
            : 'Partial'
          : lang === 'bn'
          ? 'বাকি'
          : 'Unpaid',
      ],
      {
        striped: idx % 2 === 1,
        paidRow: isPaid,
        checkColIndex: isPaid ? 7 : undefined,
      }
    );
  });

  builder.addSpace(4);
  builder.drawTableRow(
    cols,
    [
      '',
      lang === 'bn' ? `সর্বমোট (${workers.length} জন)` : `TOTAL (${workers.length})`,
      '',
      formatCleanNumber(totalBricks),
      formatCleanNumber(totalBilled),
      formatCleanNumber(totalPaid),
      formatCleanNumber(totalDue),
      `${paidWorkerCount}/${workers.length}`,
    ],
    { highlight: true, repeatHeader: false }
  );

  return builder.build(`brick-kiln-workers-${getTodayIsoDate()}.pdf`);
}

// ---------------------------------------------------------------------------
// 6. Cash Payment Receipt PDF (with itemized Bricks & Sections)
// ---------------------------------------------------------------------------
export async function exportPaymentReceiptPdf(params: {
  workerName: string;
  workerPhone?: string;
  amount: number;
  paymentDate: string;
  note?: string;
  totalEarned: number;
  totalPaidAfter: number;
  remainingDue: number;
  workItems?: ReceiptWorkItem[];
  lang: Language;
}): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const { lang } = params;
  const title = lang === 'bn' ? 'নগদ পেমেন্ট রসিদ' : 'Cash Payment Receipt';
  const subtitle =
    lang === 'bn'
      ? `তারিখ: ${params.paymentDate} · মাধ্যম: নগদ (Cash)`
      : `Date: ${params.paymentDate} · Method: Cash Only`;

  const builder = new A4CanvasBuilder({ lang, docTitle: title, subtitle });

  builder.drawPaidStamp(
    params.remainingDue <= 0
      ? lang === 'bn'
        ? 'পেমেন্ট হয়ে গেছে'
        : 'FULLY PAID'
      : lang === 'bn'
      ? 'পেমেন্ট হয়েছে (বাকি আছে)'
      : 'PAID (DUE LEFT)'
  );

  builder.drawInfoGrid(
    [
      { label: lang === 'bn' ? 'শ্রমিকের নাম' : 'Worker Name', value: params.workerName },
      { label: lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone', value: params.workerPhone || '—' },
      { label: lang === 'bn' ? 'পেমেন্টের তারিখ' : 'Payment Date', value: params.paymentDate },
      { label: lang === 'bn' ? 'মাধ্যম' : 'Method', value: lang === 'bn' ? 'নগদ (Cash)' : 'Cash' },
    ],
    2
  );

  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'নগদ প্রদান' : 'Cash Paid Now',
      value: `${formatCleanNumber(params.amount)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      accent: 'emerald',
    },
    {
      label: lang === 'bn' ? 'মোট কাজের বিল' : 'Total Billed',
      value: `${formatCleanNumber(params.totalEarned)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
    },
    {
      label: lang === 'bn' ? 'মোট পরিশোধ' : 'Total Paid',
      value: `${formatCleanNumber(params.totalPaidAfter)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      accent: 'sky',
    },
    {
      label:
        params.remainingDue < 0
          ? lang === 'bn'
            ? 'অগ্রিম জমা'
            : 'Advance'
          : lang === 'bn'
          ? 'বাকি পাওনা'
          : 'Remaining Due',
      value: `${formatCleanNumber(Math.abs(params.remainingDue))} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      accent: params.remainingDue < 0 ? 'amber' : 'default',
    },
  ]);

  if (params.workItems && params.workItems.length > 0) {
    builder.drawSectionTitle(
      lang === 'bn'
        ? `কাজ ও সেকশনের বিবরণ (${params.workItems.length}টি)`
        : `Itemized Bricks & Sections (${params.workItems.length})`
    );
    const cols: PdfColumn[] = [
      { label: lang === 'bn' ? 'তারিখ' : 'Date', x: MARGIN_X + 8, width: 85, mono: true },
      { label: lang === 'bn' ? 'শিট / সেকশন' : 'Section', x: MARGIN_X + 100, width: 205 },
      { label: lang === 'bn' ? 'পাটি × লাইন' : 'Pati × Line', x: MARGIN_X + 314, width: 120, mono: true },
      { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 444, width: 112, align: 'right', mono: true },
      { label: lang === 'bn' ? 'বিল' : 'Bill (Tk)', x: MARGIN_X + 566, width: 130, align: 'right', mono: true },
    ];

    builder.drawTableHeader(cols);
    let itemBricks = 0;
    let itemAmount = 0;
    params.workItems.forEach((item, idx) => {
      itemBricks += item.totalBricks;
      itemAmount += item.totalAmount;
      builder.drawTableRow(
        cols,
        [
          item.sheetDate,
          item.sectionName,
          `${formatCleanNumber(item.qty1)} × ${formatCleanNumber(item.qty2)}`,
          formatCleanNumber(item.totalBricks),
          `${formatCleanNumber(item.totalAmount)} ${lang === 'bn' ? '৳' : 'Tk'}`,
        ],
        {
          striped: idx % 2 === 1,
          paidRow: true,
          checkColIndex: 0,
        }
      );
    });

    builder.addSpace(4);
    builder.drawTableRow(
      cols,
      [
        lang === 'bn' ? 'মোট' : 'TOTAL',
        `${params.workItems.length} ${lang === 'bn' ? 'সেকশন' : 'sections'}`,
        '',
        formatCleanNumber(itemBricks),
        `${formatCleanNumber(Math.round(itemAmount * 100) / 100)} ${lang === 'bn' ? 'টাকা' : 'Tk'}`,
      ],
      { highlight: true, repeatHeader: false }
    );
  }

  if (params.note?.trim()) {
    builder.addSpace(12);
    builder.drawNoteBox(lang === 'bn' ? 'পেমেন্ট নোট / বিবরণ:' : 'Payment Note:', params.note);
  }

  const safeSlug =
    params.workerName
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'receipt';
  return builder.build(`cash-receipt-${safeSlug}-${params.paymentDate}.pdf`);
}

// ---------------------------------------------------------------------------
// 7. Full Ledger Backup Report PDF (from Settings)
// ---------------------------------------------------------------------------
export async function exportFullLedgerPdf(params: {
  sheets: TallySheetDoc[];
  workers: WorkerDirectoryPdfRow[];
  lang: Language;
}): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const { sheets, workers, lang } = params;
  const totalBricks = sheets.reduce((s, x) => s + x.totalBricks, 0);
  const totalBilled =
    Math.round(sheets.reduce((s, x) => s + x.totalAmount, 0) * 100) / 100;
  const totalPaid =
    Math.round(workers.reduce((s, w) => s + w.totalPaid, 0) * 100) / 100;
  const totalDue = Math.round((totalBilled - totalPaid) * 100) / 100;

  const title =
    lang === 'bn'
      ? 'ইটভাটা সম্পূর্ণ লেজার রিপোর্ট'
      : 'Brick Kiln Complete Ledger Report';
  const subtitle =
    lang === 'bn'
      ? `${sheets.length}টি শিট · ${workers.length} জন শ্রমিক · তৈরি: ${getTodayIsoDate()}`
      : `${sheets.length} Sheets · ${workers.length} Workers · Generated: ${getTodayIsoDate()}`;

  const builder = new A4CanvasBuilder({ lang, docTitle: title, subtitle });
  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'মোট ইট' : 'Total Bricks',
      value: formatCleanNumber(totalBricks),
    },
    {
      label: lang === 'bn' ? 'মোট বিল' : 'Total Billed',
      value: `${formatCleanNumber(totalBilled)} ${lang === 'bn' ? '৳' : 'Tk'}`,
    },
    {
      label: lang === 'bn' ? 'মোট পরিশোধ' : 'Total Paid',
      value: `${formatCleanNumber(totalPaid)} ${lang === 'bn' ? '৳' : 'Tk'}`,
      accent: 'sky',
    },
    {
      label: lang === 'bn' ? 'বাকি পাওনা' : 'Net Due',
      value: `${formatCleanNumber(totalDue)} ${lang === 'bn' ? '৳' : 'Tk'}`,
      accent: 'emerald',
    },
  ]);

  if (workers.length > 0) {
    builder.drawSectionTitle(
      lang === 'bn'
        ? `শ্রমিকদের হিসাব (${workers.length} জন)`
        : `Worker Balances (${workers.length})`
    );
    const wCols: PdfColumn[] = [
      { label: '#', x: MARGIN_X + 6, width: 22, mono: true },
      { label: lang === 'bn' ? 'নাম ও ফোন' : 'Name & Phone', x: MARGIN_X + 32, width: 176 },
      { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 214, width: 84, align: 'right', mono: true },
      { label: lang === 'bn' ? 'মোট বিল' : 'Billed', x: MARGIN_X + 304, width: 86, align: 'right', mono: true },
      { label: lang === 'bn' ? 'পরিশোধ' : 'Paid', x: MARGIN_X + 396, width: 86, align: 'right', mono: true },
      { label: lang === 'bn' ? 'বাকি' : 'Due', x: MARGIN_X + 488, width: 84, align: 'right', mono: true },
      { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 580, width: 118, align: 'left' },
    ];
    builder.drawTableHeader(wCols);
    workers.forEach((w, idx) => {
      const isPaid = w.totalPaid > 0 && w.due <= 0;
      builder.drawTableRow(
        wCols,
        [
          String(idx + 1),
          w.phone ? `${w.name} (${w.phone})` : w.name,
          formatCleanNumber(w.totalBricks),
          formatCleanNumber(w.totalAmount),
          formatCleanNumber(w.totalPaid),
          w.due < 0
            ? `+${formatCleanNumber(Math.abs(w.due))}`
            : formatCleanNumber(w.due),
          isPaid
            ? lang === 'bn'
              ? 'পেমেন্ট হয়ে গেছে'
              : 'Paid'
            : w.totalPaid > 0
            ? lang === 'bn'
              ? 'আংশিক'
              : 'Partial'
            : lang === 'bn'
            ? 'বাকি'
            : 'Unpaid',
        ],
        {
          striped: idx % 2 === 1,
          paidRow: isPaid,
          checkColIndex: isPaid ? 6 : undefined,
        }
      );
    });
  }

  if (sheets.length > 0) {
    builder.addSpace(18);
    builder.drawSectionTitle(
      lang === 'bn'
        ? `দৈনিক শিট তালিকা (${sheets.length}টি)`
        : `Daily Sheets (${sheets.length})`
    );
    const sCols: PdfColumn[] = [
      { label: '#', x: MARGIN_X + 8, width: 32, mono: true },
      { label: lang === 'bn' ? 'তারিখ' : 'Date', x: MARGIN_X + 46, width: 92, mono: true },
      { label: lang === 'bn' ? 'শিটের নাম' : 'Sheet Title', x: MARGIN_X + 146, width: 250 },
      { label: lang === 'bn' ? 'সারি' : 'Rows', x: MARGIN_X + 406, width: 52, align: 'right', mono: true },
      { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 468, width: 100, align: 'right', mono: true },
      { label: lang === 'bn' ? 'মোট টাকা' : 'Amount', x: MARGIN_X + 578, width: 118, align: 'right', mono: true },
    ];
    builder.drawTableHeader(sCols);
    sheets.forEach((s, idx) => {
      builder.drawTableRow(
        sCols,
        [
          String(idx + 1),
          s.sheetDate,
          s.title || s.sheetDate,
          String(s.entryCount),
          formatCleanNumber(s.totalBricks),
          `${formatCleanNumber(s.totalAmount)} ${lang === 'bn' ? '৳' : 'Tk'}`,
        ],
        { striped: idx % 2 === 1 }
      );
    });
  }

  return builder.build(`brick-kiln-full-ledger-${getTodayIsoDate()}.pdf`);
}

// ---------------------------------------------------------------------------
// 8. Complete Single-Day Consolidated Report PDF (All Workers + Payments + Dues)
// ---------------------------------------------------------------------------
export async function exportCompleteDailyReportPdf(params: {
  sheetDate: string;
  sheetTitle?: string;
  allEntries: CalculatedEntry[];
  allPayments: PaymentRecord[];
  workers: WorkerProfileDoc[];
  paidEntryIds?: Set<string>;
  lang: Language;
}): Promise<GeneratedPdfResult> {
  await waitForFonts();
  const { sheetDate, sheetTitle, allEntries, allPayments, workers, paidEntryIds, lang } = params;
  const currency = lang === 'bn' ? '৳' : 'Tk';
  const dateParts = formatSheetDateParts(sheetDate, lang);

  const normalizeKey = (raw: string) => raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const profileByKey = new Map<string, WorkerProfileDoc>();
  for (const w of workers) {
    profileByKey.set(normalizeKey(w.workerKey || w.name), w);
  }

  // Overall earned & paid per worker across all dates (for exact remaining due)
  const lifetimeEarnedByKey = new Map<string, number>();
  const lifetimePaidByKey = new Map<string, number>();
  const workerDisplayNameByKey = new Map<string, string>();

  for (const e of allEntries) {
    const k = normalizeKey(e.workerKey || e.name);
    lifetimeEarnedByKey.set(
      k,
      Math.round(((lifetimeEarnedByKey.get(k) || 0) + e.totalAmount) * 100) / 100
    );
    if (!workerDisplayNameByKey.has(k)) workerDisplayNameByKey.set(k, e.name);
  }
  for (const p of allPayments) {
    const k = normalizeKey(p.workerKey || p.workerName);
    lifetimePaidByKey.set(
      k,
      Math.round(((lifetimePaidByKey.get(k) || 0) + p.amount) * 100) / 100
    );
    if (!workerDisplayNameByKey.has(k)) workerDisplayNameByKey.set(k, p.workerName);
  }

  // Filter strictly for the target single date
  const dayEntries = allEntries.filter((e) => e.sheetDate === sheetDate);
  const dayPayments = allPayments.filter((p) => p.paymentDate === sheetDate);

  const dayBricksTotal =
    Math.round(dayEntries.reduce((s, e) => s + e.totalBricks, 0) * 1000) / 1000;
  const dayEarnedTotal =
    Math.round(dayEntries.reduce((s, e) => s + e.totalAmount, 0) * 100) / 100;
  const dayPaidTotal =
    Math.round(dayPayments.reduce((s, p) => s + p.amount, 0) * 100) / 100;

  // Build unified per-worker rows for everyone active on this day (worked OR paid)
  const dayWorkerMap = new Map<
    string,
    {
      key: string;
      name: string;
      phone: string;
      entryCount: number;
      dayBricks: number;
      dayEarned: number;
      dayPaid: number;
      lifetimeEarned: number;
      lifetimePaid: number;
      due: number;
      status: 'paid' | 'partial' | 'unpaid';
    }
  >();

  const ensureDayWorker = (rawKey: string, fallbackName: string, fallbackPhone = '') => {
    const k = normalizeKey(rawKey || fallbackName);
    const existing = dayWorkerMap.get(k);
    if (existing) {
      if (!existing.phone && fallbackPhone) existing.phone = fallbackPhone;
      return existing;
    }
    const profile = profileByKey.get(k);
    const lifetimeEarned = lifetimeEarnedByKey.get(k) || 0;
    const lifetimePaid = lifetimePaidByKey.get(k) || 0;
    const due = Math.round((lifetimeEarned - lifetimePaid) * 100) / 100;
    const row = {
      key: k,
      name: profile?.name || workerDisplayNameByKey.get(k) || fallbackName,
      phone: profile?.phone || fallbackPhone || '',
      entryCount: 0,
      dayBricks: 0,
      dayEarned: 0,
      dayPaid: 0,
      lifetimeEarned,
      lifetimePaid,
      due,
      status: 'unpaid' as 'paid' | 'partial' | 'unpaid',
    };
    dayWorkerMap.set(k, row);
    return row;
  };

  for (const e of dayEntries) {
    const row = ensureDayWorker(e.workerKey || e.name, e.name);
    row.entryCount += 1;
    row.dayBricks = Math.round((row.dayBricks + e.totalBricks) * 1000) / 1000;
    row.dayEarned = Math.round((row.dayEarned + e.totalAmount) * 100) / 100;
  }

  for (const p of dayPayments) {
    const row = ensureDayWorker(p.workerKey || p.workerName, p.workerName, p.workerPhone);
    row.dayPaid = Math.round((row.dayPaid + p.amount) * 100) / 100;
  }

  const dayWorkers = Array.from(dayWorkerMap.values())
    .map((w) => {
      const status: 'paid' | 'partial' | 'unpaid' =
        w.lifetimePaid > 0 && w.due <= 0
          ? 'paid'
          : w.dayPaid > 0 || w.lifetimePaid > 0
          ? 'partial'
          : 'unpaid';
      return { ...w, status };
    })
    .sort((a, b) => b.dayEarned - a.dayEarned || b.dayPaid - a.dayPaid || a.name.localeCompare(b.name));

  const paidCount = dayWorkers.filter((w) => w.status === 'paid').length;
  const partialCount = dayWorkers.filter((w) => w.status === 'partial').length;
  const unpaidCount = dayWorkers.filter((w) => w.status === 'unpaid').length;
  const dayWorkersDueTotal =
    Math.round(dayWorkers.reduce((s, w) => s + Math.max(0, w.due), 0) * 100) / 100;

  const docTitle =
    lang === 'bn'
      ? `সম্পূর্ণ দিনের রিপোর্ট — ${dateParts.isoDate}`
      : `Complete Daily Report — ${dateParts.isoDate}`;
  const subtitle = sheetTitle
    ? `${sheetTitle} · ${dateParts.fullText}`
    : dateParts.fullText;

  const builder = new A4CanvasBuilder({ lang, docTitle, subtitle });

  // KPI Strip
  builder.drawKpiStrip([
    {
      label: lang === 'bn' ? 'মোট ইট (আজ)' : 'Total Bricks',
      value: formatCleanNumber(dayBricksTotal),
    },
    {
      label: lang === 'bn' ? 'আজকের মোট বিল' : 'Day Total Bill',
      value: `${formatCleanNumber(dayEarnedTotal)} ${currency}`,
    },
    {
      label: lang === 'bn' ? 'আজকের মোট পেমেন্ট' : 'Paid Today',
      value: `${formatCleanNumber(dayPaidTotal)} ${currency}`,
      accent: 'sky',
    },
    {
      label: lang === 'bn' ? 'মোট বাকি (এদের)' : 'Remaining Due',
      value: `${formatCleanNumber(dayWorkersDueTotal)} ${currency}`,
      accent: dayWorkersDueTotal > 0 ? 'amber' : 'emerald',
    },
  ]);

  builder.drawInfoGrid(
    [
      {
        label: lang === 'bn' ? 'মোট শ্রমিক (আজ)' : 'Active Workers',
        value: lang === 'bn' ? `${dayWorkers.length} জন` : `${dayWorkers.length}`,
      },
      {
        label: lang === 'bn' ? 'মোট এন্ট্রি / পেমেন্ট' : 'Entries / Payments',
        value:
          lang === 'bn'
            ? `${dayEntries.length}টি কাজ · ${dayPayments.length}টি পেমেন্ট`
            : `${dayEntries.length} entries · ${dayPayments.length} payments`,
      },
      {
        label: lang === 'bn' ? 'পেমেন্ট অবস্থা' : 'Payment Status',
        value:
          lang === 'bn'
            ? `পেইড ${paidCount} · আংশিক ${partialCount} · বাকি ${unpaidCount}`
            : `Paid ${paidCount} · Partial ${partialCount} · Due ${unpaidCount}`,
      },
    ],
    3
  );

  // Section 1: Unified Worker-by-Worker Summary (Bill + Paid Today + Status + Remaining Due)
  builder.drawSectionTitle(
    lang === 'bn'
      ? `১. শ্রমিকভিত্তিক সম্পূর্ণ হিসাব ও পেমেন্ট অবস্থা (${dayWorkers.length} জন)`
      : `1. Worker-by-Worker Summary & Payment Status (${dayWorkers.length})`
  );

  if (dayWorkers.length === 0) {
    builder.drawNoteBox(
      lang === 'bn' ? 'তথ্য' : 'Info',
      lang === 'bn'
        ? 'এই তারিখে কোনো কাজের এন্ট্রি বা পেমেন্ট পাওয়া যায়নি।'
        : 'No work entries or payments recorded for this date.'
    );
  } else {
    const wCols: PdfColumn[] = [
      { label: '#', x: MARGIN_X + 6, width: 22, mono: true },
      { label: lang === 'bn' ? 'নাম ও ফোন' : 'Name & Phone', x: MARGIN_X + 32, width: 156 },
      { label: lang === 'bn' ? 'ইট' : 'Bricks', x: MARGIN_X + 194, width: 68, align: 'right', mono: true },
      { label: lang === 'bn' ? 'আজকের বিল' : 'Day Bill', x: MARGIN_X + 268, width: 82, align: 'right', mono: true },
      { label: lang === 'bn' ? 'আজকে পেমেন্ট' : 'Paid Today', x: MARGIN_X + 356, width: 86, align: 'right', mono: true },
      { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 450, width: 122, align: 'left' },
      { label: lang === 'bn' ? 'মোট বাকি' : 'Total Due', x: MARGIN_X + 578, width: 120, align: 'right', mono: true },
    ];
    builder.drawTableHeader(wCols);
    dayWorkers.forEach((w, idx) => {
      const isPaid = w.status === 'paid';
      const statusLabel =
        isPaid
          ? lang === 'bn'
            ? 'পেমেন্ট হয়ে গেছে'
            : 'Paid'
          : w.status === 'partial'
          ? lang === 'bn'
            ? 'আংশিক'
            : 'Partial'
          : lang === 'bn'
          ? 'বাকি'
          : 'Unpaid';
      const dueText =
        w.due < 0
          ? `${lang === 'bn' ? 'অগ্রিম ' : 'Adv '}${formatCleanNumber(Math.abs(w.due))} ${currency}`
          : w.due === 0
          ? `0 ${currency}`
          : `${formatCleanNumber(w.due)} ${currency}`;
      builder.drawTableRow(
        wCols,
        [
          String(idx + 1),
          w.phone ? `${w.name} (${w.phone})` : w.name,
          formatCleanNumber(w.dayBricks),
          `${formatCleanNumber(w.dayEarned)} ${currency}`,
          `${formatCleanNumber(w.dayPaid)} ${currency}`,
          statusLabel,
          dueText,
        ],
        {
          striped: idx % 2 === 1,
          paidRow: isPaid,
          checkColIndex: isPaid ? 5 : undefined,
        }
      );
    });
    builder.drawTableRow(
      wCols,
      [
        '',
        lang === 'bn' ? `সর্বমোট (${dayWorkers.length} জন)` : `Total (${dayWorkers.length})`,
        formatCleanNumber(dayBricksTotal),
        `${formatCleanNumber(dayEarnedTotal)} ${currency}`,
        `${formatCleanNumber(dayPaidTotal)} ${currency}`,
        '',
        `${formatCleanNumber(dayWorkersDueTotal)} ${currency}`,
      ],
      { highlight: true, repeatHeader: false }
    );
  }

  // Section 2: Detailed Work Entries for This Day
  if (dayEntries.length > 0) {
    builder.addSpace(18);
    builder.drawSectionTitle(
      lang === 'bn'
        ? `২. আজকের সব কাজের বিবরণ (${dayEntries.length}টি)`
        : `2. All Work Entries (${dayEntries.length})`
    );
    const eCols: PdfColumn[] = [
      { label: '#', x: MARGIN_X + 6, width: 22, mono: true },
      { label: lang === 'bn' ? 'নাম' : 'Name', x: MARGIN_X + 32, width: 170 },
      { label: lang === 'bn' ? 'হিসাব' : 'Calc', x: MARGIN_X + 208, width: 96, mono: true },
      { label: lang === 'bn' ? 'মোট ইট' : 'Bricks', x: MARGIN_X + 310, width: 78, align: 'right', mono: true },
      { label: lang === 'bn' ? 'দর/১০০০' : 'Rate/1k', x: MARGIN_X + 394, width: 72, align: 'right', mono: true },
      { label: lang === 'bn' ? 'টাকা' : 'Amount', x: MARGIN_X + 472, width: 98, align: 'right', mono: true },
      { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 578, width: 120, align: 'left' },
    ];
    builder.drawTableHeader(eCols);
    const paidDayWorkerKeySet = new Set(
      dayWorkers.filter((w) => w.status === 'paid').map((w) => w.key)
    );
    dayEntries.forEach((e, idx) => {
      const ek = normalizeKey(e.workerKey || e.name);
      const isPaid = Boolean(paidEntryIds?.has(e.id) || paidDayWorkerKeySet.has(ek));
      builder.drawTableRow(
        eCols,
        [
          String(idx + 1),
          e.name,
          `${formatCleanNumber(e.qty1)} × ${formatCleanNumber(e.qty2)}`,
          formatCleanNumber(e.totalBricks),
          `${formatCleanNumber(e.ratePerThousand)} ${currency}`,
          `${formatCleanNumber(e.totalAmount)} ${currency}`,
          isPaid
            ? lang === 'bn'
              ? 'পেমেন্ট হয়ে গেছে'
              : 'Paid'
            : lang === 'bn'
            ? 'বাকি'
            : 'Unpaid',
        ],
        {
          striped: idx % 2 === 1,
          paidRow: isPaid,
          checkColIndex: isPaid ? 6 : undefined,
        }
      );
    });
    builder.drawTableRow(
      eCols,
      [
        '',
        lang === 'bn' ? `মোট (${dayEntries.length}টি এন্ট্রি)` : `Total (${dayEntries.length})`,
        '',
        formatCleanNumber(dayBricksTotal),
        '',
        `${formatCleanNumber(dayEarnedTotal)} ${currency}`,
        '',
      ],
      { highlight: true, repeatHeader: false }
    );
  }

  // Section 3: All Payments Made on This Day
  builder.addSpace(18);
  builder.drawSectionTitle(
    lang === 'bn'
      ? `৩. আজকের সব পেমেন্ট বিবরণ (${dayPayments.length}টি)`
      : `3. All Payments Made Today (${dayPayments.length})`
  );
  if (dayPayments.length === 0) {
    builder.drawNoteBox(
      lang === 'bn' ? 'পেমেন্ট' : 'Payments',
      lang === 'bn'
        ? 'এই তারিখে এখনো কোনো পেমেন্ট রেকর্ড করা হয়নি।'
        : 'No payments were recorded on this date.'
    );
  } else {
    const pCols: PdfColumn[] = [
      { label: '#', x: MARGIN_X + 6, width: 22, mono: true },
      { label: lang === 'bn' ? 'নাম ও ফোন' : 'Worker & Phone', x: MARGIN_X + 32, width: 176 },
      { label: lang === 'bn' ? 'মাধ্যম' : 'Method', x: MARGIN_X + 214, width: 78 },
      { label: lang === 'bn' ? 'নোট / মাইনাস / বাকি' : 'Note / Deduction', x: MARGIN_X + 298, width: 168 },
      { label: lang === 'bn' ? 'প্রদত্ত টাকা' : 'Paid Amount', x: MARGIN_X + 472, width: 98, align: 'right', mono: true },
      { label: lang === 'bn' ? 'অবস্থা' : 'Status', x: MARGIN_X + 578, width: 120, align: 'left' },
    ];
    builder.drawTableHeader(pCols);
    dayPayments.forEach((p, idx) => {
      builder.drawTableRow(
        pCols,
        [
          String(idx + 1),
          p.workerPhone ? `${p.workerName} (${p.workerPhone})` : p.workerName,
          formatPaymentMethodLabel(p.method, lang),
          p.note || '—',
          `${formatCleanNumber(p.amount)} ${currency}`,
          lang === 'bn' ? 'পেমেন্ট হয়ে গেছে' : 'Paid',
        ],
        {
          striped: idx % 2 === 1,
          paidRow: true,
          checkColIndex: 5,
        }
      );
    });
    builder.drawTableRow(
      pCols,
      [
        '',
        lang === 'bn' ? `মোট পেমেন্ট (${dayPayments.length}টি)` : `Total Paid (${dayPayments.length})`,
        '',
        '',
        `${formatCleanNumber(dayPaidTotal)} ${currency}`,
        '',
      ],
      { highlight: true, repeatHeader: false }
    );
  }

  return builder.build(`daily-complete-report-${dateParts.isoDate}.pdf`);
}

