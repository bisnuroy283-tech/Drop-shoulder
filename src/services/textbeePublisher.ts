import { auth } from '../firebase';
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

  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      ok: false,
      code: 'NOT_SIGNED_IN',
      error:
        lang === 'bn'
          ? 'SMS পাঠাতে গুগল অ্যাকাউন্ট দিয়ে সাইন-ইন করুন।'
          : 'Sign in with Google to send SMS.',
    };
  }

  try {
    const idToken = await currentUser.getIdToken();
    const resp = await fetch('/api/send-sms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        recipient: recipientPhone,
        message,
      }),
    });

    const data = (await resp.json().catch(() => null)) as TextBeeSmsResult | null;
    if (!data) {
      return {
        ok: false,
        code: 'TEXTBEE_BAD_RESPONSE',
        error: `HTTP ${resp.status}`,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      code: 'TEXTBEE_NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
