import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface FirebaseConfigFile {
  projectId?: string;
}

function resolveFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(import.meta.dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    if (parsed.projectId) return parsed.projectId.trim();
  } catch {
    // Fallback below
  }
  return '';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();

// ---------------------------------------------------------------------------
// Firebase ID Token Verification (RS256 via Google Public X.509 Certs)
// ---------------------------------------------------------------------------
let cachedCerts: Record<string, string> = {};
let certsExpiresAtMs = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAtMs && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(FIREBASE_CERTS_URL, {
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public certs (${resp.status})`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAtMs = now + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const pad = (4 - (normalized.length % 4)) % 4;
    const raw = Buffer.from(normalized + '='.repeat(pad), 'base64').toString('utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

interface VerifiedCaller {
  uid: string;
  email?: string;
}

async function verifyFirebaseBearerToken(
  authHeader: string | undefined
): Promise<VerifiedCaller | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(parts[0]);
  const payload = decodeBase64UrlJson<{
    exp?: number;
    iat?: number;
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
  }>(parts[1]);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || !header.kid) return null;
  if (!FIREBASE_PROJECT_ID) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload.sub !== 'string' || !payload.sub) return null;
  if (payload.email_verified !== true) return null;

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) return null;

  const signatureInput = `${parts[0]}.${parts[1]}`;
  const sigNorm = parts[2].replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = (4 - (sigNorm.length % 4)) % 4;
  const signature = Buffer.from(sigNorm + '='.repeat(sigPad), 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signatureInput);
  verifier.end();

  if (!verifier.verify(certPem, signature)) return null;

  return {
    uid: payload.sub,
    email: payload.email,
  };
}

// ---------------------------------------------------------------------------
// Idempotency Store & Rate Limiter for Telegram Publishing
// ---------------------------------------------------------------------------
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_IDEMPOTENCY_CACHE = 5000;
const ONE_MINUTE_MS = 60_000;
const ONE_HOUR_MS = 3_600_000;
const MAX_TG_PER_MINUTE = 20;
const MAX_TG_PER_HOUR = 200;

interface IdempotencyRecord {
  status: 'pending' | 'sent';
  messageId?: number;
  expiresAtMs: number;
}

const idempotencyStore = new Map<string, IdempotencyRecord>();
const tgRateLogByActor = new Map<string, number[]>();

function cleanupIdempotencyStore(now: number): void {
  if (idempotencyStore.size <= MAX_IDEMPOTENCY_CACHE) return;
  for (const [key, val] of idempotencyStore.entries()) {
    if (now >= val.expiresAtMs) {
      idempotencyStore.delete(key);
    }
    if (idempotencyStore.size <= MAX_IDEMPOTENCY_CACHE * 0.8) break;
  }
}

function checkRateLimit(actorKey: string): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  const list = (tgRateLogByActor.get(actorKey) || []).filter((ts) => now - ts < ONE_HOUR_MS);
  const lastMin = list.filter((ts) => now - ts < ONE_MINUTE_MS);

  if (lastMin.length >= MAX_TG_PER_MINUTE) {
    const retryAfterSec = Math.max(1, Math.ceil((ONE_MINUTE_MS - (now - lastMin[0])) / 1000));
    tgRateLogByActor.set(actorKey, list);
    return { allowed: false, retryAfterSec };
  }
  if (list.length >= MAX_TG_PER_HOUR) {
    const retryAfterSec = Math.max(1, Math.ceil((ONE_HOUR_MS - (now - list[0])) / 1000));
    tgRateLogByActor.set(actorKey, list);
    return { allowed: false, retryAfterSec };
  }

  list.push(now);
  tgRateLogByActor.set(actorKey, list);
  return { allowed: true };
}

// ---------------------------------------------------------------------------
// Server-Side Admin Panel Auth & Runtime API Config Store
// ---------------------------------------------------------------------------
const ALLOWED_ADMIN_CONFIG_KEYS = [
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHANNEL_ID',
  'TEXTBEE_API_KEY',
  'TEXTBEE_DEVICE_ID',
  'TELEGRAM_TEST_TOKEN',
  'GEMINI_API_KEY',
] as const;

type AllowedAdminConfigKey = (typeof ALLOWED_ADMIN_CONFIG_KEYS)[number];

const ADMIN_CONFIG_KEY_SET = new Set<string>(ALLOWED_ADMIN_CONFIG_KEYS);
const runtimeSecrets = new Map<AllowedAdminConfigKey, string>();

function normalizeBotToken(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^bot(\d+:[a-zA-Z0-9_-]+)$/i);
  return match ? match[1] : trimmed;
}

function getSecret(key: AllowedAdminConfigKey): string {
  const raw = runtimeSecrets.has(key)
    ? (runtimeSecrets.get(key) || '').trim()
    : (process.env[key] || '').trim();
  if (key === 'TELEGRAM_BOT_TOKEN') {
    return normalizeBotToken(raw);
  }
  return raw;
}

function getSecretSource(key: AllowedAdminConfigKey): 'runtime' | 'env' | 'unset' {
  if (runtimeSecrets.has(key)) {
    return (runtimeSecrets.get(key) || '').trim() ? 'runtime' : 'unset';
  }
  return (process.env[key] || '').trim() ? 'env' : 'unset';
}

const ADMIN_SESSION_TTL_MS = 60 * 60 * 1000;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_MAX_FAILED_ATTEMPTS = 8;

const adminSessions = new Map<string, number>();
const adminFailedAttempts = new Map<string, number[]>();
let claimedAdminPasscodeHash: { salt: string; hashHex: string } | null = null;

function hashPasscode(passcode: string, saltHex?: string): { salt: string; hashHex: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 32).toString('hex');
  return { salt, hashHex: derived };
}

function safeComparePasscode(input: string, target: string): boolean {
  const a = crypto.scryptSync(input, 'kiln-admin-env-salt-v1', 32);
  const b = crypto.scryptSync(target, 'kiln-admin-env-salt-v1', 32);
  return crypto.timingSafeEqual(a, b);
}

function verifyAdminPasscode(passcode: string): boolean {
  const envPasscode = (process.env.ADMIN_PANEL_PASSCODE || '').trim();
  if (envPasscode) {
    return safeComparePasscode(passcode, envPasscode);
  }
  if (claimedAdminPasscodeHash) {
    const derived = crypto.scryptSync(passcode, claimedAdminPasscodeHash.salt, 32);
    const stored = Buffer.from(claimedAdminPasscodeHash.hashHex, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }
  return false;
}

function checkAdminLoginLimit(ipKey: string): boolean {
  const now = Date.now();
  const attempts = (adminFailedAttempts.get(ipKey) || []).filter(
    (ts) => now - ts < ADMIN_LOGIN_WINDOW_MS
  );
  adminFailedAttempts.set(ipKey, attempts);
  return attempts.length < ADMIN_MAX_FAILED_ATTEMPTS;
}

function recordAdminFailedAttempt(ipKey: string): void {
  const now = Date.now();
  const attempts = (adminFailedAttempts.get(ipKey) || []).filter(
    (ts) => now - ts < ADMIN_LOGIN_WINDOW_MS
  );
  attempts.push(now);
  adminFailedAttempts.set(ipKey, attempts);
}

function createAdminSession(): { token: string; expiresAtMs: number } {
  const now = Date.now();
  for (const [tok, exp] of adminSessions.entries()) {
    if (now >= exp) adminSessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAtMs = now + ADMIN_SESSION_TTL_MS;
  adminSessions.set(token, expiresAtMs);
  return { token, expiresAtMs };
}

function verifyAdminBearer(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const exp = adminSessions.get(token);
  if (!exp) return null;
  if (Date.now() >= exp) {
    adminSessions.delete(token);
    return null;
  }
  return token;
}

function buildAdminConfigSnapshot() {
  return ALLOWED_ADMIN_CONFIG_KEYS.map((key) => {
    const source = getSecretSource(key);
    return {
      key,
      configured: source !== 'unset',
      source,
    };
  });
}

// ---------------------------------------------------------------------------
// Safe Formatting Helpers for Telegram HTML Parse Mode
// ---------------------------------------------------------------------------
function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeNum(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return val;
}

function formatNumber(val: number): string {
  return (Math.round(val * 100) / 100).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  });
}

function normalizeChannelId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Accept @channelusername, -1001234567890, bare username, or t.me/channelusername -> @channelusername
  const tmeMatch = trimmed.match(/^https?:\/\/t\.me\/([a-zA-Z0-9_]{5,})$/i);
  if (tmeMatch) {
    return `@${tmeMatch[1]}`;
  }
  if (/^[a-zA-Z][a-zA-Z0-9_]{4,}$/.test(trimmed)) {
    return `@${trimmed}`;
  }
  return trimmed;
}

function formatTelegramMessageHtml(body: Record<string, unknown>): {
  ok: true;
  html: string;
} | {
  ok: false;
  error: string;
} {
  const type = safeStr(body.type, 32);
  const lang = safeStr(body.lang, 8) === 'en' ? 'en' : 'bn';
  const payload =
    body.data && typeof body.data === 'object' && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : null;

  if (!payload) {
    return { ok: false, error: 'Missing structured data payload.' };
  }

  if (type === 'entry') {
    const name = safeStr(payload.name, 120);
    const sheetTitle = safeStr(payload.sheetTitle, 120) || (lang === 'bn' ? 'টালি শিট' : 'Tally Sheet');
    const sheetDate = safeStr(payload.sheetDate, 20);
    const qty1 = safeNum(payload.qty1);
    const qty2 = safeNum(payload.qty2);
    const totalBricks = safeNum(payload.totalBricks);
    const ratePerThousand = safeNum(payload.ratePerThousand);
    const totalAmount = safeNum(payload.totalAmount);

    if (
      !name ||
      qty1 === null ||
      qty2 === null ||
      totalBricks === null ||
      ratePerThousand === null ||
      totalAmount === null
    ) {
      return { ok: false, error: 'Invalid entry fields.' };
    }

    const lines =
      lang === 'bn'
        ? [
            `🧱 <b>ইটভাটা লেজার — নতুন হিসাব সেভ</b>`,
            `📋 <b>শিট / সেকশন:</b> ${escapeHtml(sheetTitle)}`,
            sheetDate ? `📅 <b>তারিখ:</b> ${escapeHtml(sheetDate)}` : '',
            `👤 <b>নাম:</b> ${escapeHtml(name)}`,
            `🔢 <b>হিসাব:</b> ${formatNumber(qty1)} পাটি × ${formatNumber(qty2)} লাইন = <b>${formatNumber(totalBricks)} ইট</b>`,
            `💵 <b>দর:</b> ${formatNumber(ratePerThousand)} টাকা / ১,০০০ · <b>মোট: ${formatNumber(totalAmount)} টাকা</b>`,
          ]
        : [
            `🧱 <b>Brick Kiln Ledger — New Entry Saved</b>`,
            `📋 <b>Sheet / Section:</b> ${escapeHtml(sheetTitle)}`,
            sheetDate ? `📅 <b>Date:</b> ${escapeHtml(sheetDate)}` : '',
            `👤 <b>Name:</b> ${escapeHtml(name)}`,
            `🔢 <b>Calc:</b> ${formatNumber(qty1)} Pati × ${formatNumber(qty2)} Line = <b>${formatNumber(totalBricks)} bricks</b>`,
            `💵 <b>Rate:</b> ${formatNumber(ratePerThousand)} Tk / 1,000 · <b>Total: ${formatNumber(totalAmount)} Tk</b>`,
          ];

    return { ok: true, html: lines.filter(Boolean).join('\n') };
  }

  if (type === 'daily_summary') {
    const sheetTitle = safeStr(payload.sheetTitle, 120) || (lang === 'bn' ? 'দৈনিক চার্ট' : 'Daily Chart');
    const sheetDate = safeStr(payload.sheetDate, 20);
    const ratePerThousand = safeNum(payload.ratePerThousand) ?? 0;
    const totalBricks = safeNum(payload.totalBricks);
    const totalAmount = safeNum(payload.totalAmount);
    const rawParties = Array.isArray(payload.parties) ? payload.parties.slice(0, 40) : [];

    if (totalBricks === null || totalAmount === null || rawParties.length === 0) {
      return { ok: false, error: 'Invalid daily summary payload.' };
    }

    const partyLines: string[] = [];
    rawParties.forEach((p, idx) => {
      if (!p || typeof p !== 'object') return;
      const item = p as Record<string, unknown>;
      const pName = safeStr(item.name, 120);
      const pCount = safeNum(item.entryCount) ?? 1;
      const pBricks = safeNum(item.totalBricks) ?? 0;
      const pAmount = safeNum(item.totalAmount) ?? 0;
      if (!pName) return;
      if (lang === 'bn') {
        partyLines.push(
          `${idx + 1}. <b>${escapeHtml(pName)}</b> (${formatNumber(pCount)} লাইন): ${formatNumber(pBricks)} ইট = ${formatNumber(pAmount)} টাকা`
        );
      } else {
        partyLines.push(
          `${idx + 1}. <b>${escapeHtml(pName)}</b> (${formatNumber(pCount)} lines): ${formatNumber(pBricks)} bricks = ${formatNumber(pAmount)} Tk`
        );
      }
    });

    const headerLines =
      lang === 'bn'
        ? [
            `📊 <b>ইটভাটা লেজার — দৈনিক চার্ট রিপোর্ট</b>`,
            `📋 <b>শিট:</b> ${escapeHtml(sheetTitle)}`,
            sheetDate ? `📅 <b>তারিখ:</b> ${escapeHtml(sheetDate)} · দর: ${formatNumber(ratePerThousand)} টাকা` : '',
            '',
            ...partyLines,
            '',
            `✅ <b>সর্বমোট (${partyLines.length} জন): ${formatNumber(totalBricks)} ইট = ${formatNumber(totalAmount)} টাকা</b>`,
          ]
        : [
            `📊 <b>Brick Kiln Ledger — Daily Chart Report</b>`,
            `📋 <b>Sheet:</b> ${escapeHtml(sheetTitle)}`,
            sheetDate ? `📅 <b>Date:</b> ${escapeHtml(sheetDate)} · Rate: ${formatNumber(ratePerThousand)} Tk` : '',
            '',
            ...partyLines,
            '',
            `✅ <b>GRAND TOTAL (${partyLines.length}): ${formatNumber(totalBricks)} bricks = ${formatNumber(totalAmount)} Tk</b>`,
          ];

    return { ok: true, html: headerLines.filter((l) => l !== undefined).join('\n').slice(0, 3900) };
  }

  if (type === 'payment') {
    const workerName = safeStr(payload.workerName, 120);
    const amount = safeNum(payload.amount);
    const paymentDate = safeStr(payload.paymentDate, 20);
    const note = safeStr(payload.note, 240);
    const remainingDue = safeNum(payload.remainingDue);

    if (!workerName || amount === null || amount <= 0) {
      return { ok: false, error: 'Invalid payment payload.' };
    }

    const lines =
      lang === 'bn'
        ? [
            `💵 <b>ইটভাটা লেজার — নগদ পেমেন্ট আপডেট</b>`,
            `👤 <b>নাম:</b> ${escapeHtml(workerName)}`,
            paymentDate ? `📅 <b>তারিখ:</b> ${escapeHtml(paymentDate)}` : '',
            `✅ <b>নগদ পরিশোধ:</b> ${formatNumber(amount)} টাকা`,
            remainingDue !== null
              ? remainingDue < 0
                ? `💰 <b>অগ্রিম জমা:</b> ${formatNumber(Math.abs(remainingDue))} টাকা`
                : `📌 <b>বাকি পাওনা:</b> ${formatNumber(remainingDue)} টাকা`
              : '',
            note ? `📝 <b>বিবরণ:</b> ${escapeHtml(note)}` : '',
          ]
        : [
            `💵 <b>Brick Kiln Ledger — Cash Payment Update</b>`,
            `👤 <b>Name:</b> ${escapeHtml(workerName)}`,
            paymentDate ? `📅 <b>Date:</b> ${escapeHtml(paymentDate)}` : '',
            `✅ <b>Cash Paid:</b> ${formatNumber(amount)} Tk`,
            remainingDue !== null
              ? remainingDue < 0
                ? `💰 <b>Advance:</b> ${formatNumber(Math.abs(remainingDue))} Tk`
                : `📌 <b>Remaining Due:</b> ${formatNumber(remainingDue)} Tk`
              : '',
            note ? `📝 <b>Note:</b> ${escapeHtml(note)}` : '',
          ];

    return { ok: true, html: lines.filter(Boolean).join('\n') };
  }

  return { ok: false, error: 'Unsupported publish type.' };
}

// ---------------------------------------------------------------------------
// Express App Setup
// ---------------------------------------------------------------------------
async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Allow strictly Capacitor/local APK origins (no wildcard CORS)
  const ALLOWED_APK_ORIGINS = new Set([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
  ]);
  app.use((req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_APK_ORIGINS.has(origin) && req.path.startsWith('/api/')) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Telegram-Test-Token'
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  const defaultJsonParser = express.json({ limit: '32kb' });
  app.use((req: Request, res: Response, next) => {
    if (
      req.path === '/api/telegram-send-pdf' ||
      req.path === '/api/telegram-send-photo'
    ) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // -------------------------------------------------------------------------
  // Admin Panel Endpoints (Server-Side Passcode Auth & Runtime API Config)
  // -------------------------------------------------------------------------
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const hasEnvPasscode = Boolean((process.env.ADMIN_PANEL_PASSCODE || '').trim());
    const needsSetup = !hasEnvPasscode && !claimedAdminPasscodeHash;
    res.json({ ok: true, needsSetup });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    const hasEnvPasscode = Boolean((process.env.ADMIN_PANEL_PASSCODE || '').trim());
    if (hasEnvPasscode || claimedAdminPasscodeHash) {
      res.status(409).json({
        ok: false,
        code: 'ALREADY_CONFIGURED',
        error: 'Admin passcode is already configured.',
      });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 4 || passcode.length > 128) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_PASSCODE',
        error: 'Passcode must be between 4 and 128 characters.',
      });
      return;
    }
    claimedAdminPasscodeHash = hashPasscode(passcode);
    const session = createAdminSession();
    res.json({
      ok: true,
      token: session.token,
      expiresAtMs: session.expiresAtMs,
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const ipKey = `admin-ip:${req.ip || 'unknown'}`;
    if (!checkAdminLoginLimit(ipKey)) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many failed attempts. Please try again later.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode || !verifyAdminPasscode(passcode)) {
      recordAdminFailedAttempt(ipKey);
      res.status(401).json({
        ok: false,
        code: 'INVALID_PASSCODE',
        error: 'Invalid admin password.',
      });
      return;
    }

    adminFailedAttempts.delete(ipKey);
    const session = createAdminSession();
    res.json({
      ok: true,
      token: session.token,
      expiresAtMs: session.expiresAtMs,
    });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = verifyAdminBearer(req.headers.authorization);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/config', (req: Request, res: Response) => {
    const token = verifyAdminBearer(req.headers.authorization);
    if (!token) {
      res.status(401).json({ ok: false, code: 'UNAUTHORIZED', error: 'Admin login required.' });
      return;
    }
    res.json({
      ok: true,
      keys: buildAdminConfigSnapshot(),
    });
  });

  app.post('/api/admin/config', (req: Request, res: Response) => {
    const token = verifyAdminBearer(req.headers.authorization);
    if (!token) {
      res.status(401).json({ ok: false, code: 'UNAUTHORIZED', error: 'Admin login required.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const updates = body.updates;
    const clearKeys = body.clearKeys;

    if (updates !== undefined && (typeof updates !== 'object' || updates === null || Array.isArray(updates))) {
      res.status(400).json({ ok: false, code: 'INVALID_PAYLOAD', error: 'updates must be an object.' });
      return;
    }

    const updatedList: string[] = [];

    if (updates && typeof updates === 'object') {
      for (const [rawKey, rawVal] of Object.entries(updates as Record<string, unknown>)) {
        if (!ADMIN_CONFIG_KEY_SET.has(rawKey)) continue;
        if (typeof rawVal !== 'string') continue;
        const val = rawVal.trim();
        if (!val) continue;
        if (val.length > 512 || /[\r\n\0]/.test(val)) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_VALUE',
            error: `Invalid value provided for ${rawKey}.`,
          });
          return;
        }
        const typedKey = rawKey as AllowedAdminConfigKey;
        const normalizedVal =
          typedKey === 'TELEGRAM_CHANNEL_ID'
            ? normalizeChannelId(val)
            : typedKey === 'TELEGRAM_BOT_TOKEN'
            ? normalizeBotToken(val)
            : val;
        runtimeSecrets.set(typedKey, normalizedVal);
        updatedList.push(typedKey);
      }
    }

    if (Array.isArray(clearKeys)) {
      for (const rawKey of clearKeys) {
        if (typeof rawKey !== 'string' || !ADMIN_CONFIG_KEY_SET.has(rawKey)) continue;
        runtimeSecrets.set(rawKey as AllowedAdminConfigKey, '');
        updatedList.push(rawKey);
      }
    }

    res.json({
      ok: true,
      updatedKeys: Array.from(new Set(updatedList)),
      keys: buildAdminConfigSnapshot(),
    });
  });

  app.get('/api/telegram-status', (_req: Request, res: Response) => {
    const hasToken = Boolean(getSecret('TELEGRAM_BOT_TOKEN'));
    const hasChannelId = Boolean(normalizeChannelId(getSecret('TELEGRAM_CHANNEL_ID')));
    const hasTextBeeApiKey = Boolean(getSecret('TEXTBEE_API_KEY'));
    const hasTextBeeDeviceId = Boolean(getSecret('TEXTBEE_DEVICE_ID'));
    res.json({
      configured: hasToken && hasChannelId,
      hasToken,
      hasChannelId,
      hasTextBeeApiKey,
      hasTextBeeDeviceId,
    });
  });

  app.post('/api/telegram-test', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      const actorKey = caller ? `uid:${caller.uid}` : `ip:${req.ip || 'unknown'}`;

      const botToken = getSecret('TELEGRAM_BOT_TOKEN');
      const channelId = normalizeChannelId(getSecret('TELEGRAM_CHANNEL_ID'));
      if (!botToken || !channelId) {
        const missing = [
          !botToken ? 'TELEGRAM_BOT_TOKEN' : '',
          !channelId ? 'TELEGRAM_CHANNEL_ID' : '',
        ].filter(Boolean);
        res.status(503).json({
          ok: false,
          code: 'TELEGRAM_NOT_CONFIGURED',
          hasToken: Boolean(botToken),
          hasChannelId: Boolean(channelId),
          error: `Missing server environment variable(s): ${missing.join(', ')}`,
        });
        return;
      }

      const rateDecision = checkRateLimit(actorKey);
      if (!rateDecision.allowed) {
        res.setHeader('Retry-After', String(rateDecision.retryAfterSec));
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          error: `Rate limit exceeded. Retry in ${rateDecision.retryAfterSec}s.`,
        });
        return;
      }

      const meResp = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`,
        { signal: AbortSignal.timeout(8000) }
      );
      const meJson = (await meResp.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { username?: string };
      } | null;

      if (!meResp.ok || !meJson?.ok) {
        res.status(400).json({
          ok: false,
          code: 'TELEGRAM_TOKEN_INVALID',
          error: meJson?.description || `Invalid bot token (HTTP ${meResp.status})`,
        });
        return;
      }

      const botUsername = meJson.result?.username ? `@${meJson.result.username}` : 'Bot';
      const body = (req.body || {}) as Record<string, unknown>;
      const lang = safeStr(body.lang, 8) === 'en' ? 'en' : 'bn';
      const testText =
        lang === 'bn'
          ? `✅ <b>ইটভাটা লেজার</b> — Telegram চ্যানেল সংযোগ সফল হয়েছে! (${escapeHtml(botUsername)})`
          : `✅ <b>Brick Kiln Ledger</b> — Telegram channel connected! (${escapeHtml(botUsername)})`;

      const sendResp = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: channelId,
            text: testText,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(10_000),
        }
      );

      const sendJson = (await sendResp.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      } | null;

      if (!sendResp.ok || !sendJson?.ok) {
        res.status(sendResp.status >= 500 ? 502 : 400).json({
          ok: false,
          code: 'TELEGRAM_API_ERROR',
          botUsername,
          error: sendJson?.description || `Telegram HTTP ${sendResp.status}`,
        });
        return;
      }

      res.json({
        ok: true,
        botUsername,
        messageId: sendJson.result?.message_id ?? null,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Server error';
      console.error('[TelegramTestError]', msg);
      res.status(500).json({
        ok: false,
        code: 'TELEGRAM_SERVER_ERROR',
        error: 'Failed to reach Telegram Bot API.',
      });
    }
  });

  app.post('/api/textbee-test', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      const actorKey = caller ? `uid:${caller.uid}` : `ip:${req.ip || 'unknown'}`;
      const rate = checkRateLimit(actorKey);
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSec));
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          error: `Rate limit exceeded. Retry in ${rate.retryAfterSec}s.`,
        });
        return;
      }

      const apiKey = getSecret('TEXTBEE_API_KEY').replace(/^Bearer\s+/i, '').trim();
      const deviceId = getSecret('TEXTBEE_DEVICE_ID').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const lang = safeStr(body.lang, 8) === 'en' ? 'en' : 'bn';

      if (!apiKey) {
        res.status(503).json({
          ok: false,
          code: 'TEXTBEE_NOT_CONFIGURED',
          error:
            lang === 'bn'
              ? 'সার্ভারে TEXTBEE_API_KEY সেট করা নেই।'
              : 'TEXTBEE_API_KEY is not configured on the server.',
        });
        return;
      }

      const tbResp = await fetch('https://api.textbee.dev/api/v1/gateway/devices', {
        method: 'GET',
        headers: { 'x-api-key': apiKey },
        signal: AbortSignal.timeout(10_000),
      });
      const tbJson = (await tbResp.json().catch(() => null)) as {
        data?: Array<{ _id?: string; id?: string; name?: string; enabled?: boolean }>;
        message?: string | string[];
        error?: string;
      } | null;

      if (!tbResp.ok) {
        const rawMsg = tbJson?.message
          ? Array.isArray(tbJson.message)
            ? tbJson.message.join(', ')
            : String(tbJson.message)
          : tbJson?.error || `TextBee HTTP ${tbResp.status}`;
        res.status(tbResp.status >= 500 ? 502 : 400).json({
          ok: false,
          code: 'TEXTBEE_API_ERROR',
          error:
            tbResp.status === 401 || tbResp.status === 403
              ? lang === 'bn'
                ? `TextBee API Key ভুল বা বাতিল হয়েছে (${rawMsg})।`
                : `TextBee API Key is invalid (${rawMsg}).`
              : rawMsg,
        });
        return;
      }

      const devices = Array.isArray(tbJson?.data)
        ? tbJson.data
        : Array.isArray(tbJson)
        ? (tbJson as Array<{ _id?: string; id?: string; name?: string; enabled?: boolean }>)
        : [];
      if (devices.length === 0) {
        res.status(400).json({
          ok: false,
          code: 'TEXTBEE_NO_DEVICE',
          error:
            lang === 'bn'
              ? 'API Key সঠিক, কিন্তু TextBee-তে কোনো ফোন যুক্ত নেই।'
              : 'API Key is valid, but no device is connected in TextBee.',
        });
        return;
      }
      if (deviceId) {
        const matched = devices.find((d) => (d._id || d.id) === deviceId);
        if (!matched) {
          res.status(400).json({
            ok: false,
            code: 'TEXTBEE_DEVICE_NOT_FOUND',
            error:
              lang === 'bn'
                ? `সংরক্ষিত Device ID পাওয়া যায়নি (মোট যুক্ত ফোন: ${devices.length}টি)।`
                : `Saved Device ID was not found (${devices.length} device(s) connected).`,
          });
          return;
        }
        if (matched.enabled === false) {
          res.status(400).json({
            ok: false,
            code: 'TEXTBEE_DEVICE_DISABLED',
            error:
              lang === 'bn'
                ? `ফোনটি (${matched.name || 'Device'}) TextBee-তে বন্ধ আছে।`
                : `Device (${matched.name || 'Device'}) is disabled in TextBee.`,
          });
          return;
        }
        res.json({
          ok: true,
          message:
            lang === 'bn'
              ? `TextBee সংযোগ সফল! ফোন: ${matched.name || deviceId}`
              : `TextBee connected! Device: ${matched.name || deviceId}`,
        });
        return;
      }
      res.json({
        ok: true,
        message:
          lang === 'bn'
            ? `TextBee সংযোগ সফল! যুক্ত ফোন: ${devices.length}টি।`
            : `TextBee connected! ${devices.length} device(s) found.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Server error';
      console.error('[TextBeeTestError]', msg);
      res.status(500).json({
        ok: false,
        code: 'TEXTBEE_SERVER_ERROR',
        error: 'Failed to communicate with TextBee SMS Gateway.',
      });
    }
  });

  app.post('/api/send-sms', async (req: Request, res: Response) => {
    try {
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      const actorKey = caller ? `uid:${caller.uid}` : `ip:${req.ip || 'unknown'}`;
      const smsRate = checkRateLimit(actorKey);
      if (!smsRate.allowed) {
        res.setHeader('Retry-After', String(smsRate.retryAfterSec));
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          error: `Rate limit exceeded. Retry in ${smsRate.retryAfterSec}s.`,
        });
        return;
      }

      const apiKey = getSecret('TEXTBEE_API_KEY').replace(/^Bearer\s+/i, '').trim();
      const deviceId = getSecret('TEXTBEE_DEVICE_ID').trim();

      if (!apiKey) {
        res.status(503).json({
          ok: false,
          code: 'TEXTBEE_NOT_CONFIGURED',
          error: 'TEXTBEE_API_KEY is not configured on the server environment variables.',
        });
        return;
      }

      const bnDigits: Record<string, string> = {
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
      const normalizeServerPhone = (raw: unknown): string => {
        const ascii = Array.from(String(raw || ''))
          .map((ch) => bnDigits[ch] ?? ch)
          .join('');
        let cleaned = ascii.replace(/[^\d+]/g, '');
        if (!cleaned) return '';
        if (cleaned.startsWith('00')) cleaned = `+${cleaned.slice(2)}`;
        const hasPlus = cleaned.startsWith('+');
        const digits = cleaned.replace(/\D/g, '');
        if (!digits) return '';
        if (/^88001[3-9]\d{8}$/.test(digits)) return `+880${digits.slice(4)}`;
        if (/^01[3-9]\d{8}$/.test(digits)) return `+88${digits}`;
        if (/^8801[3-9]\d{8}$/.test(digits)) return `+${digits}`;
        if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
        if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
        if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
        return hasPlus ? `+${digits}` : digits;
      };

      const body = (req.body || {}) as Record<string, unknown>;
      const message = safeStr(body.message, 1000);
      const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [body.recipient];
      const validRecipients: string[] = [];

      for (const r of rawRecipients) {
        const normalized = normalizeServerPhone(r);
        if (normalized.replace(/\D/g, '').length >= 10) {
          validRecipients.push(normalized);
        }
      }

      if (!message || validRecipients.length === 0) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_SMS_PAYLOAD',
          error: 'Message and at least one valid recipient phone number are required.',
        });
        return;
      }

      const payload: Record<string, unknown> = {
        recipients: validRecipients,
        message,
      };
      if (deviceId) {
        payload.deviceId = deviceId;
      }

      const tbResp = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12_000),
      });

      const tbJson = (await tbResp.json().catch(() => null)) as Record<string, unknown> | null;

      if (!tbResp.ok) {
        const rawMsg = tbJson?.message
          ? Array.isArray(tbJson.message)
            ? tbJson.message.join(', ')
            : String(tbJson.message)
          : (tbJson?.error as string) || `TextBee HTTP ${tbResp.status}`;
        res.status(tbResp.status >= 500 ? 502 : 400).json({
          ok: false,
          code: 'TEXTBEE_API_ERROR',
          error: rawMsg,
        });
        return;
      }

      res.json({
        ok: true,
        data: tbJson?.data || tbJson,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Server error';
      console.error('[TextBeeSmsError]', msg);
      res.status(500).json({
        ok: false,
        code: 'TEXTBEE_SERVER_ERROR',
        error: 'Failed to communicate with TextBee SMS Gateway.',
      });
    }
  });

  app.post('/api/telegram-publish', async (req: Request, res: Response) => {
    let scopedIdempotencyKey: string | null = null;

    try {
      // 1. Identify caller (supports both local offline mode and signed-in accounts)
      const caller = await verifyFirebaseBearerToken(req.headers.authorization);
      const configuredTestToken = getSecret('TELEGRAM_TEST_TOKEN');
      const providedTestToken = String(req.headers['x-telegram-test-token'] || '').trim();
      const testTokenAuthorized =
        Boolean(configuredTestToken) &&
        providedTestToken.length === configuredTestToken.length &&
        crypto.timingSafeEqual(
          Buffer.from(providedTestToken),
          Buffer.from(configuredTestToken)
        );
      void testTokenAuthorized;

      // 2. Read server-side secrets (never exposed to client)
      const botToken = getSecret('TELEGRAM_BOT_TOKEN');
      const channelId = normalizeChannelId(getSecret('TELEGRAM_CHANNEL_ID'));

      if (!botToken || !channelId) {
        res.status(503).json({
          ok: false,
          code: 'TELEGRAM_NOT_CONFIGURED',
          error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHANNEL_ID is not configured on the server.',
        });
        return;
      }

      // 3. Validate idempotency key & structured payload
      const body = (req.body || {}) as Record<string, unknown>;
      const rawKey = safeStr(body.idempotencyKey, 128);
      if (!rawKey || !/^[a-zA-Z0-9_\-:.]{6,128}$/.test(rawKey)) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_IDEMPOTENCY_KEY',
          error: 'Valid idempotencyKey is required.',
        });
        return;
      }

      const formatted = formatTelegramMessageHtml(body);
      if (!formatted.ok) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_PAYLOAD',
          error: formatted.error,
        });
        return;
      }

      const actorKey = caller ? `uid:${caller.uid}` : `ip:${req.ip || 'unknown'}`;
      scopedIdempotencyKey = `${actorKey}:${rawKey}`;
      const now = Date.now();
      cleanupIdempotencyStore(now);

      const existing = idempotencyStore.get(scopedIdempotencyKey);
      if (existing && now < existing.expiresAtMs) {
        res.json({
          ok: true,
          deduplicated: true,
          messageId: existing.messageId ?? null,
        });
        return;
      }

      // 4. Rate limit check
      const rateDecision = checkRateLimit(actorKey);
      if (!rateDecision.allowed) {
        res.setHeader('Retry-After', String(rateDecision.retryAfterSec));
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          retryAfterSec: rateDecision.retryAfterSec,
          error: `Rate limit exceeded. Retry in ${rateDecision.retryAfterSec}s.`,
        });
        return;
      }

      // Reserve idempotency lock while request is in-flight
      idempotencyStore.set(scopedIdempotencyKey, {
        status: 'pending',
        expiresAtMs: now + IDEMPOTENCY_TTL_MS,
      });

      // 5. Call Telegram Bot API sendMessage (Server-to-Server)
      const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
      const tgResp = await fetch(tgUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: channelId,
          text: formatted.html,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      const tgJson = (await tgResp.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        error_code?: number;
        result?: { message_id?: number };
      } | null;

      if (!tgResp.ok || !tgJson?.ok) {
        idempotencyStore.delete(scopedIdempotencyKey);
        const safeDesc = tgJson?.description || `Telegram HTTP ${tgResp.status}`;
        console.error('[TelegramPublishError]', {
          actor: actorKey,
          status: tgResp.status,
          errorCode: tgJson?.error_code,
          description: safeDesc,
        });
        res.status(tgResp.status >= 500 ? 502 : 400).json({
          ok: false,
          code: 'TELEGRAM_API_ERROR',
          error: safeDesc,
        });
        return;
      }

      const messageId = tgJson.result?.message_id ?? null;
      idempotencyStore.set(scopedIdempotencyKey, {
        status: 'sent',
        messageId: messageId ?? undefined,
        expiresAtMs: Date.now() + IDEMPOTENCY_TTL_MS,
      });

      res.json({
        ok: true,
        deduplicated: false,
        messageId,
      });
    } catch (error) {
      if (scopedIdempotencyKey) {
        idempotencyStore.delete(scopedIdempotencyKey);
      }
      const errMsg = error instanceof Error ? error.message : 'Unexpected server error';
      console.error('[TelegramPublishException]', errMsg);
      res.status(500).json({
        ok: false,
        code: 'TELEGRAM_SERVER_ERROR',
        error: 'Failed to reach Telegram Bot API.',
      });
    }
  });

  app.post(
    '/api/telegram-send-pdf',
    express.json({ limit: '6mb' }),
    async (req: Request, res: Response) => {
      let scopedIdempotencyKey: string | null = null;

      try {
        const caller = await verifyFirebaseBearerToken(req.headers.authorization);
        const botToken = getSecret('TELEGRAM_BOT_TOKEN');
        const channelId = normalizeChannelId(getSecret('TELEGRAM_CHANNEL_ID'));

        if (!botToken || !channelId) {
          res.status(503).json({
            ok: false,
            code: 'TELEGRAM_NOT_CONFIGURED',
            error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHANNEL_ID is not configured on the server.',
          });
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const rawKey = safeStr(body.idempotencyKey, 128);
        if (!rawKey || !/^[a-zA-Z0-9_\-:.]{6,128}$/.test(rawKey)) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_IDEMPOTENCY_KEY',
            error: 'Valid idempotencyKey is required.',
          });
          return;
        }

        const rawBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
        const cleanedBase64 = rawBase64
          .replace(/^data:application\/pdf;base64,/i, '')
          .replace(/\s+/g, '');

        if (!cleanedBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_PDF_PAYLOAD',
            error: 'Valid base64-encoded PDF data is required.',
          });
          return;
        }

        const pdfBuffer = Buffer.from(cleanedBase64, 'base64');
        const maxPdfBytes = 4.5 * 1024 * 1024;
        if (pdfBuffer.length < 100 || pdfBuffer.length > maxPdfBytes) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_PDF_SIZE',
            error: 'PDF file size must be between 100 bytes and 4.5 MB.',
          });
          return;
        }

        if (pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
          res.status(400).json({
            ok: false,
            code: 'INVALID_PDF_HEADER',
            error: 'Uploaded data is not a valid PDF document.',
          });
          return;
        }

        const rawFileName = safeStr(body.fileName, 120);
        const safeBaseName = rawFileName
          .replace(/[/\\]+/g, '-')
          .replace(/[^a-zA-Z0-9._-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '');
        const finalFileName = safeBaseName
          ? safeBaseName.toLowerCase().endsWith('.pdf')
            ? safeBaseName
            : `${safeBaseName}.pdf`
          : 'brick-kiln-report.pdf';

        const caption = safeStr(body.caption, 1024);

        const actorKey = caller ? `uid:${caller.uid}` : `ip:${req.ip || 'unknown'}`;
        scopedIdempotencyKey = `${actorKey}:pdf:${rawKey}`;
        const now = Date.now();
        cleanupIdempotencyStore(now);

        const existing = idempotencyStore.get(scopedIdempotencyKey);
        if (existing && now < existing.expiresAtMs) {
          res.json({
            ok: true,
            deduplicated: true,
            messageId: existing.messageId ?? null,
          });
          return;
        }

        const rateDecision = checkRateLimit(actorKey);
        if (!rateDecision.allowed) {
          res.setHeader('Retry-After', String(rateDecision.retryAfterSec));
          res.status(429).json({
            ok: false,
            code: 'RATE_LIMITED',
            retryAfterSec: rateDecision.retryAfterSec,
            error: `Rate limit exceeded. Retry in ${rateDecision.retryAfterSec}s.`,
          });
          return;
        }

        idempotencyStore.set(scopedIdempotencyKey, {
          status: 'pending',
          expiresAtMs: now + IDEMPOTENCY_TTL_MS,
        });

        const formData = new FormData();
        formData.append('chat_id', channelId);
        formData.append(
          'document',
          new Blob([pdfBuffer], { type: 'application/pdf' }),
          finalFileName
        );
        if (caption) {
          formData.append('caption', caption);
        }

        const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendDocument`;
        const tgResp = await fetch(tgUrl, {
          method: 'POST',
          body: formData,
          signal: AbortSignal.timeout(25_000),
        });

        const tgJson = (await tgResp.json().catch(() => null)) as {
          ok?: boolean;
          description?: string;
          error_code?: number;
          result?: { message_id?: number };
        } | null;

        if (!tgResp.ok || !tgJson?.ok) {
          idempotencyStore.delete(scopedIdempotencyKey);
          const safeDesc = tgJson?.description || `Telegram HTTP ${tgResp.status}`;
          console.error('[TelegramSendPdfError]', {
            actor: actorKey,
            status: tgResp.status,
            errorCode: tgJson?.error_code,
            description: safeDesc,
          });
          res.status(tgResp.status >= 500 ? 502 : 400).json({
            ok: false,
            code: 'TELEGRAM_API_ERROR',
            error: safeDesc,
          });
          return;
        }

        const messageId = tgJson.result?.message_id ?? null;
        idempotencyStore.set(scopedIdempotencyKey, {
          status: 'sent',
          messageId: messageId ?? undefined,
          expiresAtMs: Date.now() + IDEMPOTENCY_TTL_MS,
        });

        res.json({
          ok: true,
          deduplicated: false,
          messageId,
        });
      } catch (error) {
        if (scopedIdempotencyKey) {
          idempotencyStore.delete(scopedIdempotencyKey);
        }
        const errMsg = error instanceof Error ? error.message : 'Unexpected server error';
        console.error('[TelegramSendPdfException]', errMsg);
        res.status(500).json({
          ok: false,
          code: 'TELEGRAM_SERVER_ERROR',
          error: 'Failed to upload PDF to Telegram Bot API.',
        });
      }
    }
  );

  app.post(
    '/api/telegram-send-photo',
    express.json({ limit: '6mb' }),
    async (req: Request, res: Response) => {
      let scopedIdempotencyKey: string | null = null;

      try {
        const caller = await verifyFirebaseBearerToken(req.headers.authorization);
        const botToken = getSecret('TELEGRAM_BOT_TOKEN');
        const channelId = normalizeChannelId(getSecret('TELEGRAM_CHANNEL_ID'));

        if (!botToken || !channelId) {
          res.status(503).json({
            ok: false,
            code: 'TELEGRAM_NOT_CONFIGURED',
            error: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHANNEL_ID is not configured on the server.',
          });
          return;
        }

        const body = (req.body || {}) as Record<string, unknown>;
        const rawKey = safeStr(body.idempotencyKey, 128);
        if (!rawKey || !/^[a-zA-Z0-9_\-:.]{6,128}$/.test(rawKey)) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_IDEMPOTENCY_KEY',
            error: 'Valid idempotencyKey is required.',
          });
          return;
        }

        const rawBase64 = typeof body.photoBase64 === 'string' ? body.photoBase64.trim() : '';
        const cleanedBase64 = rawBase64
          .replace(/^data:image\/(jpeg|jpg|png);base64,/i, '')
          .replace(/\s+/g, '');

        if (!cleanedBase64 || !/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_PHOTO_PAYLOAD',
            error: 'Valid base64-encoded JPEG/PNG image data is required.',
          });
          return;
        }

        const photoBuffer = Buffer.from(cleanedBase64, 'base64');
        const maxPhotoBytes = 4.5 * 1024 * 1024;
        if (photoBuffer.length < 100 || photoBuffer.length > maxPhotoBytes) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_PHOTO_SIZE',
            error: 'Photo file size must be between 100 bytes and 4.5 MB.',
          });
          return;
        }

        const isJpeg =
          photoBuffer[0] === 0xff &&
          photoBuffer[1] === 0xd8 &&
          photoBuffer[2] === 0xff;
        const isPng =
          photoBuffer[0] === 0x89 &&
          photoBuffer[1] === 0x50 &&
          photoBuffer[2] === 0x4e &&
          photoBuffer[3] === 0x47;

        if (!isJpeg && !isPng) {
          res.status(400).json({
            ok: false,
            code: 'INVALID_PHOTO_HEADER',
            error: 'Uploaded data is not a valid JPEG or PNG image.',
          });
          return;
        }

        const mimeType = isPng ? 'image/png' : 'image/jpeg';
        const defaultExt = isPng ? '.png' : '.jpg';
        const rawFileName = safeStr(body.fileName, 120);
        const safeBaseName = rawFileName
          .replace(/[/\\]+/g, '-')
          .replace(/[^a-zA-Z0-9._-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '')
          .replace(/\.pdf$/i, '');
        const finalFileName = safeBaseName
          ? /\.(jpe?g|png)$/i.test(safeBaseName)
            ? safeBaseName
            : `${safeBaseName}${defaultExt}`
          : `brick-kiln-report${defaultExt}`;

        const actorKey = caller ? `uid:${caller.uid}` : `ip:${req.ip || 'unknown'}`;
        scopedIdempotencyKey = `${actorKey}:photo:${rawKey}`;
        const now = Date.now();
        cleanupIdempotencyStore(now);

        const existing = idempotencyStore.get(scopedIdempotencyKey);
        if (existing && now < existing.expiresAtMs) {
          res.json({
            ok: true,
            deduplicated: true,
            messageId: existing.messageId ?? null,
          });
          return;
        }

        const rateDecision = checkRateLimit(actorKey);
        if (!rateDecision.allowed) {
          res.setHeader('Retry-After', String(rateDecision.retryAfterSec));
          res.status(429).json({
            ok: false,
            code: 'RATE_LIMITED',
            retryAfterSec: rateDecision.retryAfterSec,
            error: `Rate limit exceeded. Retry in ${rateDecision.retryAfterSec}s.`,
          });
          return;
        }

        idempotencyStore.set(scopedIdempotencyKey, {
          status: 'pending',
          expiresAtMs: now + IDEMPOTENCY_TTL_MS,
        });

        const formData = new FormData();
        formData.append('chat_id', channelId);
        formData.append(
          'photo',
          new Blob([photoBuffer], { type: mimeType }),
          finalFileName
        );

        const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendPhoto`;
        const tgResp = await fetch(tgUrl, {
          method: 'POST',
          body: formData,
          signal: AbortSignal.timeout(25_000),
        });

        const tgJson = (await tgResp.json().catch(() => null)) as {
          ok?: boolean;
          description?: string;
          error_code?: number;
          result?: { message_id?: number };
        } | null;

        if (!tgResp.ok || !tgJson?.ok) {
          idempotencyStore.delete(scopedIdempotencyKey);
          const safeDesc = tgJson?.description || `Telegram HTTP ${tgResp.status}`;
          console.error('[TelegramSendPhotoError]', {
            actor: actorKey,
            status: tgResp.status,
            errorCode: tgJson?.error_code,
            description: safeDesc,
          });
          res.status(tgResp.status >= 500 ? 502 : 400).json({
            ok: false,
            code: 'TELEGRAM_API_ERROR',
            error: safeDesc,
          });
          return;
        }

        const messageId = tgJson.result?.message_id ?? null;
        idempotencyStore.set(scopedIdempotencyKey, {
          status: 'sent',
          messageId: messageId ?? undefined,
          expiresAtMs: Date.now() + IDEMPOTENCY_TTL_MS,
        });

        res.json({
          ok: true,
          deduplicated: false,
          messageId,
        });
      } catch (error) {
        if (scopedIdempotencyKey) {
          idempotencyStore.delete(scopedIdempotencyKey);
        }
        const errMsg = error instanceof Error ? error.message : 'Unexpected server error';
        console.error('[TelegramSendPhotoException]', errMsg);
        res.status(500).json({
          ok: false,
          code: 'TELEGRAM_SERVER_ERROR',
          error: 'Failed to upload photo to Telegram Bot API.',
        });
      }
    }
  );

  const httpServer = http.createServer(app);

  // Mount Vite middlewares in dev (bound to httpServer on port 3000), or serve static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // Self-unregistering cleanup SW in dev mode so stale Workbox caches of index.html are wiped immediately
    app.get(['/dev-sw.js', '/sw.js'], (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(`
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const cacheKeys = await caches.keys();
      await Promise.all(cacheKeys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
    try {
      const clientList = await self.clients.matchAll({ type: 'window' });
      for (const client of clientList) {
        client.navigate(client.url);
      }
    } catch {}
  })());
});
`.trim());
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
