import { auth } from '../firebase';
import { resolveApiUrl } from '../utils/apiBase';
import {
  directTextBeeSendSms,
  directTextBeeTest,
  hasDirectTextBeeConfig,
  shouldTryDirectFirst,
} from '../utils/directApiConfig';
import type { Language } from '../types/ledger';

export interface TextBeeSmsResult {
  ok: boolean;
  code?: string;
  error?: string;
  message?: string;
  data?: unknown;
}

export async function testTextBeeConnection(
  lang: Language = 'bn'
): Promise<TextBeeSmsResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      code: 'OFFLINE_NETWORK',
      error: lang === 'bn' ? 'ইন্টারনেট সংযোগ নেই।' : 'No internet connection.',
    };
  }

  if (shouldTryDirectFirst() && hasDirectTextBeeConfig()) {
    const res = await directTextBeeTest(lang);
    return {
      ok: res.ok,
      code: res.code,
      message: res.ok ? res.error : undefined,
      error: res.ok ? undefined : res.error,
      data: res.data,
    };
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const currentUser = auth.currentUser;
    if (currentUser) {
      const idToken = await currentUser.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    }
    const resp = await fetch(resolveApiUrl('/api/textbee-test'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ lang }),
    });
    const data = (await resp.json().catch(() => null)) as TextBeeSmsResult | null;
    if (!data || (!data.ok && data.code === 'TEXTBEE_NOT_CONFIGURED')) {
      if (hasDirectTextBeeConfig()) {
        const res = await directTextBeeTest(lang);
        return {
          ok: res.ok,
          code: res.code,
          message: res.ok ? res.error : undefined,
          error: res.ok ? undefined : res.error,
          data: res.data,
        };
      }
      return {
        ok: false,
        code: 'TEXTBEE_NOT_CONFIGURED',
        error:
          lang === 'bn'
            ? 'অ্যাডমিন প্যানেলে TextBee API Key সেট করা নেই।'
            : 'TextBee API Key is not configured in the Admin Panel.',
      };
    }
    return data;
  } catch (err) {
    if (hasDirectTextBeeConfig()) {
      const res = await directTextBeeTest(lang);
      return {
        ok: res.ok,
        code: res.code,
        message: res.ok ? res.error : undefined,
        error: res.ok ? undefined : res.error,
        data: res.data,
      };
    }
    return {
      ok: false,
      code: 'TEXTBEE_NETWORK_ERROR',
      error:
        lang === 'bn'
          ? 'অ্যাডমিন প্যানেলে TextBee API Key দিন অথবা ইন্টারনেট সংযোগ যাচাই করুন।'
          : err instanceof Error
          ? err.message
          : 'Network error',
    };
  }
}

export async function sendTextBeeSms(
  recipientPhone: string,
  message: string,
  lang: Language = 'bn'
): Promise<TextBeeSmsResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      code: 'OFFLINE_NETWORK',
      error: lang === 'bn' ? 'ইন্টারনেট সংযোগ নেই।' : 'No internet connection.',
    };
  }

  if (shouldTryDirectFirst() && hasDirectTextBeeConfig()) {
    return await directTextBeeSendSms(recipientPhone, message, lang);
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const currentUser = auth.currentUser;
    if (currentUser) {
      const idToken = await currentUser.getIdToken();
      headers.Authorization = `Bearer ${idToken}`;
    }
    const resp = await fetch(resolveApiUrl('/api/send-sms'), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        recipient: recipientPhone,
        message,
      }),
    });

    const data = (await resp.json().catch(() => null)) as TextBeeSmsResult | null;
    if (!data || (!data.ok && data.code === 'TEXTBEE_NOT_CONFIGURED')) {
      if (hasDirectTextBeeConfig()) {
        return await directTextBeeSendSms(recipientPhone, message, lang);
      }
      return {
        ok: false,
        code: 'TEXTBEE_NOT_CONFIGURED',
        error:
          lang === 'bn'
            ? 'অ্যাডমিন প্যানেলে TextBee API Key সেট করা নেই। সেটিংস → এডমিন প্যানেলে API Key দিন।'
            : 'TextBee API Key is not configured. Add it in Settings → Admin Panel.',
      };
    }
    return data;
  } catch (err) {
    if (hasDirectTextBeeConfig()) {
      return await directTextBeeSendSms(recipientPhone, message, lang);
    }
    return {
      ok: false,
      code: 'TEXTBEE_NETWORK_ERROR',
      error:
        shouldTryDirectFirst()
          ? lang === 'bn'
            ? 'অ্যাডমিন প্যানেলে TextBee API Key সেট করা নেই। সেটিংস → এডমিন প্যানেলে API Key দিন।'
            : 'TextBee API Key is not configured. Add it in Settings → Admin Panel.'
          : err instanceof Error
          ? err.message
          : 'Network error',
    };
  }
}
