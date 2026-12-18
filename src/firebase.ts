import { initializeApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  waitForPendingWrites,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { Language } from './types/ledger';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function isEmbeddedWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /\bwv\b|Capacitor|FBAN|FBAV|Instagram|Line\//i.test(ua) ||
    (typeof window !== 'undefined' && 'Capacitor' in window)
  );
}

export async function signInWithGoogle() {
  if (isEmbeddedWebView()) {
    throw new Error('auth/webview-blocked');
  }
  return signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
}

export function formatGoogleAuthError(error: unknown, lang: Language): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const message = error instanceof Error ? error.message : String(error);
  const lowerMessage = message.toLowerCase();

  if (
    code === 'auth/network-request-failed' ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return lang === 'bn'
      ? 'ইন্টারনেট সংযোগ নেই। গুগল লগইন করতে ইন্টারনেট চালু করুন অথবা নিচের "অফলাইনে ব্যবহার করুন" বাটনে চাপুন।'
      : 'No internet connection. Connect to the internet for Google sign-in or tap "Use Offline" below.';
  }

  if (
    message === 'auth/webview-blocked' ||
    code === 'auth/unauthorized-domain' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    lowerMessage.includes('disallowed_useragent')
  ) {
    return lang === 'bn'
      ? 'APK বা ইন-অ্যাপ WebView-তে Google লগইন অনুমোদিত নয়। এই অ্যাপে কাজ করতে নিচের "অফলাইনে ব্যবহার করুন" বাটনে চাপুন।'
      : 'Google sign-in is blocked inside embedded WebViews. Tap "Use Offline" below, or open in Chrome.';
  }

  if (code === 'auth/popup-blocked') {
    return lang === 'bn'
      ? 'আপনার ব্রাউজার লগইন পপ-আপটি ব্লক করেছে। Pop-ups Allow করে আবার চেষ্টা করুন, অথবা অফলাইন মোড ব্যবহার করুন।'
      : 'Your browser blocked the sign-in popup. Allow pop-ups and try again, or use Offline Mode.';
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return lang === 'bn'
      ? 'লগইন পপ-আপটি বন্ধ হয়ে গেছে। আবার "গুগল দিয়ে লগইন করুন" বাটনে চাপুন।'
      : 'Sign-in window was closed. Please tap "Sign in with Google" again.';
  }

  return code ? `${code}: ${message}` : message;
}

export async function flushFirestoreNetwork(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await waitForPendingWrites(db);
  } catch {
    // Background sync continues automatically
  }
}

export async function signOutUser() {
  return signOut(auth);
}
