import { getSavedApiBaseUrl, isCapacitorNativeOrigin } from './apiBase';

export type DirectApiKeyName =
  | 'TELEGRAM_BOT_TOKEN'
  | 'TELEGRAM_CHANNEL_ID'
  | 'TEXTBEE_API_KEY'
  | 'TEXTBEE_DEVICE_ID';

export type ApiRunMode = 'auto' | 'direct' | 'server';

export type DirectApiKeysMap = Partial<Record<DirectApiKeyName, string>>;

const DIRECT_KEYS_STORAGE_KEY = 'brick_kiln_direct_api_keys_v1';
const API_RUN_MODE_STORAGE_KEY = 'brick_kiln_api_run_mode_v1';
const LOCAL_ADMIN_HASH_KEY = 'brick_kiln_local_admin_hash_v1';

const DIRECT_KEY_NAMES: DirectApiKeyName[] = [
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHANNEL_ID',
  'TEXTBEE_API_KEY',
  'TEXTBEE_DEVICE_ID',
];

export function normalizeTelegramBotToken(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^bot(\d+:[a-zA-Z0-9_-]+)$/i);
  return match ? match[1] : trimmed;
}

export function normalizeTelegramChannelId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^-?\d+$/.test(trimmed)) return trimmed;
  if (trimmed.startsWith('@')) return trimmed;
  const tmeMatch = trimmed.match(/^(?:https?:\/\/)?t\.me\/([a-zA-Z0-9_]+)\/?$/i);
  if (tmeMatch) return `@${tmeMatch[1]}`;
  return trimmed;
}

export function normalizeBangladeshiPhone(raw: string): string {
  let clean = raw.replace(/[\s\-()]/g, '');
  if (!clean) return '';
  if (clean.startsWith('01') && clean.length === 11) {
    clean = `+88${clean}`;
  } else if (clean.startsWith('880') && clean.length === 13) {
    clean = `+${clean}`;
  }
  return clean;
}

export function getApiRunMode(): ApiRunMode {
  if (typeof window === 'undefined') return 'direct';
  try {
    const val = window.localStorage.getItem(API_RUN_MODE_STORAGE_KEY);
    if (val === 'direct' || val === 'server' || val === 'auto') {
      return val;
    }
  } catch {
    // Ignore storage read failures
  }
  return 'direct';
}

export function setApiRunMode(mode: ApiRunMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(API_RUN_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write failures
  }
}

export function shouldTryDirectFirst(): boolean {
  const mode = getApiRunMode();
  if (mode === 'direct') return true;
  if (mode === 'server') return false;
  return isCapacitorNativeOrigin() && !getSavedApiBaseUrl();
}

export function getDirectApiKeys(): DirectApiKeysMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DIRECT_KEYS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: DirectApiKeysMap = {};
    for (const key of DIRECT_KEY_NAMES) {
      const val = parsed[key];
      if (typeof val === 'string' && val.trim()) {
        result[key] =
          key === 'TELEGRAM_BOT_TOKEN'
            ? normalizeTelegramBotToken(val)
            : key === 'TELEGRAM_CHANNEL_ID'
            ? normalizeTelegramChannelId(val)
            : val.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function setDirectApiKeys(
  updates: DirectApiKeysMap,
  clearKeys: string[] = []
): DirectApiKeysMap {
  const next: DirectApiKeysMap = { ...getDirectApiKeys() };
  for (const key of DIRECT_KEY_NAMES) {
    const raw = updates[key];
    if (typeof raw === 'string' && raw.trim()) {
      next[key] =
        key === 'TELEGRAM_BOT_TOKEN'
          ? normalizeTelegramBotToken(raw)
          : key === 'TELEGRAM_CHANNEL_ID'
          ? normalizeTelegramChannelId(raw)
          : raw.trim();
    }
  }
  for (const rawKey of clearKeys) {
    if ((DIRECT_KEY_NAMES as string[]).includes(rawKey)) {
      delete next[rawKey as DirectApiKeyName];
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DIRECT_KEYS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function hasDirectTelegramConfig(): boolean {
  const keys = getDirectApiKeys();
  return Boolean(keys.TELEGRAM_BOT_TOKEN && keys.TELEGRAM_CHANNEL_ID);
}

export function hasDirectTextBeeConfig(): boolean {
  const keys = getDirectApiKeys();
  return Boolean(keys.TEXTBEE_API_KEY);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const pairs = hex.match(/.{1,2}/g) || [];
  return new Uint8Array(pairs.map((p) => parseInt(p, 16)));
}

async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', enc);
    return bytesToHex(new Uint8Array(digest));
  }
  // Lightweight deterministic fallback if SubtleCrypto is unavailable on insecure origin
  let h1 = 0xdeadbeef ^ enc.length;
  let h2 = 0x41c6ce57 ^ enc.length;
  for (let i = 0; i < enc.length; i++) {
    const ch = enc[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function hasLocalAdminPasscode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem(LOCAL_ADMIN_HASH_KEY));
  } catch {
    return false;
  }
}

export async function setLocalAdminPasscode(passcode: string): Promise<void> {
  const clean = passcode.trim();
  const saltBytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(saltBytes);
  } else {
    for (let i = 0; i < saltBytes.length; i++) {
      saltBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const saltHex = bytesToHex(saltBytes);
  const hashHex = await sha256Hex(`${saltHex}:${clean}`);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(LOCAL_ADMIN_HASH_KEY, `${saltHex}:${hashHex}`);
  }
}

export async function verifyLocalAdminPasscode(passcode: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const stored = window.localStorage.getItem(LOCAL_ADMIN_HASH_KEY) || '';
  const sepIdx = stored.indexOf(':');
  if (sepIdx <= 0) return false;
  const saltHex = stored.slice(0, sepIdx);
  const expectedHash = stored.slice(sepIdx + 1);
  if (!expectedHash || hexToBytes(saltHex).length === 0) return false;
  const actualHash = await sha256Hex(`${saltHex}:${passcode.trim()}`);
  return actualHash === expectedHash;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const base64 = parts[1] || dataUrl;
  const mimeMatch = header.match(/data:([^;]+);/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export interface DirectResult {
  ok: boolean;
  code?: string;
  error?: string;
  botUsername?: string;
  messageId?: number | null;
  data?: unknown;
}

export async function directTelegramTest(lang: 'bn' | 'en'): Promise<DirectResult> {
  const keys = getDirectApiKeys();
  const token = keys.TELEGRAM_BOT_TOKEN || '';
  const channelId = keys.TELEGRAM_CHANNEL_ID || '';
  if (!token || !channelId) {
    return {
      ok: false,
      code: 'TELEGRAM_NOT_CONFIGURED',
      error:
        lang === 'bn'
          ? 'অ্যাডমিন প্যানেলে Telegram Bot Token ও Channel ID দিন।'
          : 'Set Telegram Bot Token and Channel ID in the Admin Panel.',
    };
  }
  try {
    const meResp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/getMe`
    );
    const meJson = (await meResp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: { username?: string };
    } | null;
    if (!meResp.ok || !meJson?.ok) {
      return {
        ok: false,
        code: 'TELEGRAM_INVALID_TOKEN',
        error: meJson?.description || `Telegram HTTP ${meResp.status}`,
      };
    }
    const botUsername = meJson.result?.username || 'bot';
    const text =
      lang === 'bn'
        ? `ইটভাটা লেজার — সরাসরি অ্যাপ কানেকশন সফল! (সার্ভার ছাড়াই)\nবট: @${botUsername}`
        : `Brick Kiln Ledger — Direct in-app connection successful! (No server required)\nBot: @${botUsername}`;
    const sendResp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: channelId,
          text,
        }),
      }
    );
    const sendJson = (await sendResp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    } | null;
    if (!sendResp.ok || !sendJson?.ok) {
      return {
        ok: false,
        code: 'TELEGRAM_API_ERROR',
        botUsername,
        error: sendJson?.description || `Telegram HTTP ${sendResp.status}`,
      };
    }
    return {
      ok: true,
      botUsername,
      messageId: sendJson.result?.message_id ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'TELEGRAM_NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function directTelegramSendPhoto(params: {
  photoBase64: string;
  fileName: string;
}): Promise<DirectResult> {
  const keys = getDirectApiKeys();
  const token = keys.TELEGRAM_BOT_TOKEN || '';
  const channelId = keys.TELEGRAM_CHANNEL_ID || '';
  if (!token || !channelId) {
    return { ok: false, code: 'TELEGRAM_NOT_CONFIGURED' };
  }
  try {
    const form = new FormData();
    form.append('chat_id', channelId);
    form.append('photo', dataUrlToBlob(params.photoBase64), params.fileName || 'report.jpg');
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendPhoto`,
      { method: 'POST', body: form }
    );
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    } | null;
    if (!resp.ok || !json?.ok) {
      return {
        ok: false,
        code: 'TELEGRAM_API_ERROR',
        error: json?.description || `Telegram HTTP ${resp.status}`,
      };
    }
    return { ok: true, messageId: json.result?.message_id ?? null };
  } catch (err) {
    return {
      ok: false,
      code: 'TELEGRAM_NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function directTelegramSendPdf(params: {
  blob: Blob;
  fileName: string;
  caption?: string;
}): Promise<DirectResult> {
  const keys = getDirectApiKeys();
  const token = keys.TELEGRAM_BOT_TOKEN || '';
  const channelId = keys.TELEGRAM_CHANNEL_ID || '';
  if (!token || !channelId) {
    return { ok: false, code: 'TELEGRAM_NOT_CONFIGURED' };
  }
  try {
    const form = new FormData();
    form.append('chat_id', channelId);
    form.append('document', params.blob, params.fileName || 'report.pdf');
    if (params.caption) {
      form.append('caption', params.caption.slice(0, 1000));
    }
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendDocument`,
      { method: 'POST', body: form }
    );
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    } | null;
    if (!resp.ok || !json?.ok) {
      return {
        ok: false,
        code: 'TELEGRAM_API_ERROR',
        error: json?.description || `Telegram HTTP ${resp.status}`,
      };
    }
    return { ok: true, messageId: json.result?.message_id ?? null };
  } catch (err) {
    return {
      ok: false,
      code: 'TELEGRAM_NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function directTextBeeSendSms(
  recipientPhone: string,
  message: string,
  lang: 'bn' | 'en' = 'bn'
): Promise<DirectResult> {
  const keys = getDirectApiKeys();
  const apiKey = keys.TEXTBEE_API_KEY || '';
  const deviceId = keys.TEXTBEE_DEVICE_ID || '';
  if (!apiKey) {
    return {
      ok: false,
      code: 'TEXTBEE_NOT_CONFIGURED',
      error:
        lang === 'bn'
          ? 'অ্যাডমিন প্যানেলে TextBee API Key সেট করুন।'
          : 'Set TextBee API Key in the Admin Panel.',
    };
  }
  const normalizedPhone = normalizeBangladeshiPhone(recipientPhone);
  if (normalizedPhone.length < 10 || !message.trim()) {
    return {
      ok: false,
      code: 'INVALID_SMS_PAYLOAD',
      error:
        lang === 'bn'
          ? 'সঠিক ফোন নম্বর ও মেসেজ দিন।'
          : 'Valid recipient phone number and message are required.',
    };
  }
  const payload: Record<string, unknown> = {
    recipients: [normalizedPhone],
    message,
  };
  if (deviceId) {
    payload.deviceId = deviceId;
  }
  try {
    const resp = await fetch('https://api.textbee.dev/api/v1/gateway/send-sms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });
    const json = (await resp.json().catch(() => null)) as {
      message?: string;
      error?: string;
    } | null;
    if (!resp.ok) {
      return {
        ok: false,
        code: 'TEXTBEE_API_ERROR',
        error: json?.message || json?.error || `TextBee HTTP ${resp.status}`,
      };
    }
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      code: 'TEXTBEE_NETWORK_ERROR',
      error:
        lang === 'bn'
          ? 'সরাসরি TextBee SMS পাঠাতে নেটওয়ার্ক/ব্রাউজার বাধা দিয়েছে। APK বা লাইভ সার্ভার URL ব্যবহার করুন।'
          : err instanceof Error
          ? err.message
          : 'Network/CORS error calling TextBee directly.',
    };
  }
}
