import { auth } from '../firebase';
import { resolveApiUrl } from '../utils/apiBase';
import {
  directTextBeeSendSms,
  hasDirectTextBeeConfig,
  shouldTryDirectFirst,
} from '../utils/directApiConfig';
import type { Language } from '../types/ledger';

export interface TextBeeSmsResult {
  ok: boolean;
  code?: string;
  error?: string;
  data?: unknown;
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
    if (!data || (!data.ok && data.code === 'TEXTBEE_NOT_CONFIGURED' && hasDirectTextBeeConfig())) {
      if (hasDirectTextBeeConfig()) {
        return await directTextBeeSendSms(recipientPhone, message, lang);
      }
      return {
        ok: false,
        code: 'TEXTBEE_BAD_RESPONSE',
        error: `HTTP ${resp.status}`,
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
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
