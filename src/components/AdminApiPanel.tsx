import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { Language } from '../types/ledger';
import { testTelegramConnection } from '../services/telegramPublisher';
import {
  getSavedApiBaseUrl,
  isCapacitorNativeOrigin,
  resolveApiUrl,
  setSavedApiBaseUrl,
} from '../utils/apiBase';
import {
  type ApiRunMode,
  type DirectApiKeyName,
  type DirectApiKeysMap,
  getApiRunMode,
  getDirectApiKeys,
  hasLocalAdminPasscode,
  setApiRunMode,
  setDirectApiKeys,
  setLocalAdminPasscode,
  verifyLocalAdminPasscode,
} from '../utils/directApiConfig';

interface AdminKeyStatus {
  key: string;
  configured: boolean;
  source: 'runtime' | 'env' | 'direct' | 'unset';
}

interface AdminApiPanelProps {
  lang: Language;
  onConfigUpdated?: () => void;
}

const KEY_METADATA: {
  key: string;
  directKey?: DirectApiKeyName;
  labelBn: string;
  labelEn: string;
  placeholderBn: string;
  placeholderEn: string;
}[] = [
  {
    key: 'TELEGRAM_BOT_TOKEN',
    directKey: 'TELEGRAM_BOT_TOKEN',
    labelBn: 'টেলিগ্রাম বট টোকেন (Bot Token)',
    labelEn: 'Telegram Bot Token',
    placeholderBn: 'BotFather থেকে পাওয়া টোকেন লিখুন',
    placeholderEn: 'Paste token from BotFather',
  },
  {
    key: 'TELEGRAM_CHANNEL_ID',
    directKey: 'TELEGRAM_CHANNEL_ID',
    labelBn: 'টেলিগ্রাম চ্যানেল আইডি (Channel ID)',
    labelEn: 'Telegram Channel ID',
    placeholderBn: '@channel_username অথবা -100...',
    placeholderEn: '@channel_username or -100...',
  },
  {
    key: 'TEXTBEE_API_KEY',
    directKey: 'TEXTBEE_API_KEY',
    labelBn: 'এসএমএস API Key (TextBee)',
    labelEn: 'TextBee SMS API Key',
    placeholderBn: 'TextBee ড্যাশবোর্ডের API Key দিন',
    placeholderEn: 'Paste TextBee API Key',
  },
  {
    key: 'TEXTBEE_DEVICE_ID',
    directKey: 'TEXTBEE_DEVICE_ID',
    labelBn: 'এসএমএস Device ID (TextBee)',
    labelEn: 'TextBee Device ID',
    placeholderBn: 'TextBee ফোনের Device ID দিন',
    placeholderEn: 'Paste TextBee Device ID',
  },
  {
    key: 'TELEGRAM_TEST_TOKEN',
    labelBn: 'টেলিগ্রাম টেস্ট টোকেন (ঐচ্ছিক)',
    labelEn: 'Telegram Test Token (Optional)',
    placeholderBn: 'টেস্ট হেডার টোকেন দিন (প্রয়োজন হলে)',
    placeholderEn: 'Optional test header token',
  },
  {
    key: 'GEMINI_API_KEY',
    labelBn: 'জেমিনি API Key (ঐচ্ছিক)',
    labelEn: 'Gemini API Key (Optional)',
    placeholderBn: 'Gemini API Key দিন (প্রয়োজন হলে)',
    placeholderEn: 'Optional Gemini API Key',
  },
];

export const AdminApiPanel: React.FC<AdminApiPanelProps> = ({
  lang,
  onConfigUpdated,
}) => {
  const [runMode, setRunModeState] = useState<ApiRunMode>(() => getApiRunMode());
  const [serverReachable, setServerReachable] = useState<boolean | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [unlockedMode, setUnlockedMode] = useState<'server' | 'direct' | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [keyStatuses, setKeyStatuses] = useState<Record<string, AdminKeyStatus>>({});
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [visibleFields, setVisibleFields] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isNativeApk = isCapacitorNativeOrigin();
  const [serverUrlInput, setServerUrlInput] = useState(() => getSavedApiBaseUrl());
  const [showServerUrlBox, setShowServerUrlBox] = useState(
    () => isNativeApk && Boolean(getSavedApiBaseUrl())
  );
  const [serverUrlMsg, setServerUrlMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isDirectActive =
    runMode === 'direct' ||
    (runMode === 'auto' && serverReachable === false);

  const buildDirectStatuses = useCallback((): Record<string, AdminKeyStatus> => {
    const localKeys = getDirectApiKeys();
    const map: Record<string, AdminKeyStatus> = {};
    for (const meta of KEY_METADATA) {
      const val = meta.directKey ? localKeys[meta.directKey] : '';
      map[meta.key] = {
        key: meta.key,
        configured: Boolean(val),
        source: val ? 'direct' : 'unset',
      };
    }
    return map;
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    if (runMode === 'direct') {
      setServerReachable(false);
      setNeedsSetup(!hasLocalAdminPasscode());
      return;
    }
    try {
      const r = await fetch(resolveApiUrl('/api/admin/status'));
      const data = (await r.json().catch(() => null)) as { needsSetup?: boolean } | null;
      if (r.ok && typeof data?.needsSetup === 'boolean') {
        setServerReachable(true);
        setNeedsSetup(data.needsSetup);
        return;
      }
      setServerReachable(false);
      setNeedsSetup(!hasLocalAdminPasscode());
    } catch {
      setServerReachable(false);
      setNeedsSetup(!hasLocalAdminPasscode());
    }
  }, [runMode]);

  useEffect(() => {
    void refreshAdminStatus();
  }, [refreshAdminStatus]);

  const applyStatuses = useCallback((list: AdminKeyStatus[]) => {
    const map: Record<string, AdminKeyStatus> = {};
    for (const item of list) {
      map[item.key] = item;
    }
    setKeyStatuses(map);
  }, []);

  const loadConfigStatuses = useCallback(
    async (token: string) => {
      const resp = await fetch(resolveApiUrl('/api/admin/config'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setUnlockedMode(null);
        return;
      }
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        keys?: AdminKeyStatus[];
      } | null;
      if (data?.ok && Array.isArray(data.keys)) {
        applyStatuses(data.keys);
      }
    },
    [applyStatuses]
  );

  const handleChangeRunMode = (nextMode: ApiRunMode) => {
    setApiRunMode(nextMode);
    setRunModeState(nextMode);
    setAdminToken(null);
    setUnlockedMode(null);
    setAuthError(null);
    setFeedback(null);
    if (nextMode === 'direct') {
      setServerReachable(false);
      setNeedsSetup(!hasLocalAdminPasscode());
    } else if (nextMode === 'server') {
      setShowServerUrlBox(true);
    }
    onConfigUpdated?.();
  };

  const handleSaveServerUrl = () => {
    const res = setSavedApiBaseUrl(serverUrlInput);
    if (!res.ok) {
      setServerUrlMsg({
        ok: false,
        text:
          lang === 'bn'
            ? 'সঠিক HTTPS সার্ভার লিংক দিন (যেমন: https://your-app.run.app)।'
            : 'Enter a valid HTTPS server URL (e.g. https://your-app.run.app).',
      });
      return;
    }
    setServerUrlInput(res.value);
    setAuthError(null);
    setServerUrlMsg({
      ok: true,
      text: res.value
        ? lang === 'bn'
          ? `সার্ভার লিংক সেভ হয়েছে: ${res.value}`
          : `Server URL saved: ${res.value}`
        : lang === 'bn'
        ? 'ডিফল্ট অটো মোড চালু হয়েছে।'
        : 'Reset to default auto mode.',
    });
    void refreshAdminStatus();
    onConfigUpdated?.();
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passcode.trim();
    if (!trimmed || authLoading) return;
    setAuthLoading(true);
    setAuthError(null);
    setFeedback(null);

    // Direct (Serverless / In-App) unlock path
    if (isDirectActive) {
      try {
        if (trimmed.length < 4) {
          setAuthError(
            lang === 'bn'
              ? 'পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।'
              : 'Passcode must be at least 4 characters.'
          );
          return;
        }
        if (!hasLocalAdminPasscode()) {
          await setLocalAdminPasscode(trimmed);
          setNeedsSetup(false);
          setUnlockedMode('direct');
          setPasscode('');
          setKeyStatuses(buildDirectStatuses());
          return;
        }
        const ok = await verifyLocalAdminPasscode(trimmed);
        if (!ok) {
          setAuthError(
            lang === 'bn'
              ? 'ভুল পাসওয়ার্ড! এই ডিভাইসের এডমিন পাসওয়ার্ড দিন।'
              : 'Invalid passcode for this device.'
          );
          return;
        }
        setUnlockedMode('direct');
        setPasscode('');
        setKeyStatuses(buildDirectStatuses());
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    // Backend server unlock path
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const resp = await fetch(resolveApiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        token?: string;
        error?: string;
        code?: string;
      } | null;

      if (!resp.ok || !data?.ok || !data.token) {
        setAuthError(
          data?.code === 'RATE_LIMITED'
            ? lang === 'bn'
              ? 'অনেকবার ভুল পাসওয়ার্ড দেওয়া হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।'
              : 'Too many failed attempts. Please try again later.'
            : lang === 'bn'
            ? 'ভুল পাসওয়ার্ড! সঠিক এডমিন পাসওয়ার্ড দিন।'
            : 'Invalid password. Please enter the correct admin passcode.'
        );
        return;
      }

      setAdminToken(data.token);
      setUnlockedMode('server');
      setNeedsSetup(false);
      setPasscode('');
      await loadConfigStatuses(data.token);
    } catch {
      setServerReachable(false);
      setNeedsSetup(!hasLocalAdminPasscode());
      setAuthError(
        lang === 'bn'
          ? 'সার্ভার পাওয়া যায়নি — এখন "সরাসরি অ্যাপ" মোডে আবার আনলক করুন (সার্ভার ছাড়াই চলবে)।'
          : 'Server unreachable — switched to Direct in-app mode. Unlock again to manage keys locally.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLock = async () => {
    const token = adminToken;
    setAdminToken(null);
    setUnlockedMode(null);
    setDraftValues({});
    setVisibleFields({});
    setFeedback(null);
    if (token) {
      try {
        await fetch(resolveApiUrl('/api/admin/logout'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore logout network errors
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockedMode || saving) return;

    const updates: Record<string, string> = {};
    for (const meta of KEY_METADATA) {
      const val = (draftValues[meta.key] || '').trim();
      if (val) updates[meta.key] = val;
    }

    if (Object.keys(updates).length === 0) {
      setFeedback({
        ok: false,
        text:
          lang === 'bn'
            ? 'সেভ করার জন্য অন্তত একটি ঘরে API মান লিখুন।'
            : 'Enter at least one API value to save.',
      });
      return;
    }

    // Save locally in Direct (Serverless) mode
    if (unlockedMode === 'direct') {
      const directUpdates: DirectApiKeysMap = {};
      let savedCount = 0;
      for (const meta of KEY_METADATA) {
        if (meta.directKey && updates[meta.key]) {
          directUpdates[meta.directKey] = updates[meta.key];
          savedCount++;
        }
      }
      if (savedCount === 0) {
        setFeedback({
          ok: false,
          text:
            lang === 'bn'
              ? 'সরাসরি অ্যাপ মোডে Telegram ও TextBee ঘরের মান সেভ করা যায়।'
              : 'In Direct mode, Telegram and TextBee keys are saved on this device.',
        });
        return;
      }
      setDirectApiKeys(directUpdates);
      setKeyStatuses(buildDirectStatuses());
      setDraftValues({});
      setVisibleFields({});
      setFeedback({
        ok: true,
        text:
          lang === 'bn'
            ? `সফল! ${savedCount}টি API এই ডিভাইসে সেভ হয়েছে — আলাদা সার্ভার ছাড়াই এখন চালু আছে।`
            : `Saved ${savedCount} API key(s) directly on this device — ready without any external server!`,
      });
      onConfigUpdated?.();
      return;
    }

    // Save on backend server
    if (!adminToken) return;
    setSaving(true);
    setFeedback(null);
    try {
      const resp = await fetch(resolveApiUrl('/api/admin/config'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ updates }),
      });

      if (resp.status === 401) {
        setAdminToken(null);
        setUnlockedMode(null);
        setAuthError(
          lang === 'bn'
            ? 'সেশনের মেয়াদ শেষ হয়েছে, আবার পাসওয়ার্ড দিন।'
            : 'Session expired. Please unlock again.'
        );
        return;
      }

      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        keys?: AdminKeyStatus[];
        updatedKeys?: string[];
        error?: string;
      } | null;

      if (!resp.ok || !data?.ok) {
        setFeedback({
          ok: false,
          text:
            data?.error ||
            (lang === 'bn' ? 'API সেভ করা যায়নি।' : 'Failed to save API keys.'),
        });
        return;
      }

      // Also mirror Telegram/TextBee keys locally only when user explicitly uses Direct fallback later
      if (Array.isArray(data.keys)) applyStatuses(data.keys);
      setDraftValues({});
      setVisibleFields({});
      setFeedback({
        ok: true,
        text:
          lang === 'bn'
            ? `সফলভাবে ${data.updatedKeys?.length || Object.keys(updates).length}টি API সেভ হয়েছে এবং এখনই চালু আছে!`
            : `Saved ${data.updatedKeys?.length || Object.keys(updates).length} API key(s) and activated immediately!`,
      });
      onConfigUpdated?.();
    } catch {
      setFeedback({
        ok: false,
        text:
          lang === 'bn' ? 'সার্ভারে সেভ করতে সমস্যা হয়েছে।' : 'Network error while saving.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (keyName: string) => {
    if (!unlockedMode || saving) return;

    if (unlockedMode === 'direct') {
      setDirectApiKeys({}, [keyName]);
      setKeyStatuses(buildDirectStatuses());
      setFeedback({
        ok: true,
        text:
          lang === 'bn' ? `${keyName} মুছে ফেলা হয়েছে।` : `Cleared ${keyName}.`,
      });
      onConfigUpdated?.();
      return;
    }

    if (!adminToken) return;
    setSaving(true);
    setFeedback(null);
    try {
      const resp = await fetch(resolveApiUrl('/api/admin/config'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ clearKeys: [keyName] }),
      });
      if (resp.status === 401) {
        setAdminToken(null);
        setUnlockedMode(null);
        return;
      }
      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        keys?: AdminKeyStatus[];
      } | null;
      if (data?.ok && Array.isArray(data.keys)) {
        applyStatuses(data.keys);
        setFeedback({
          ok: true,
          text:
            lang === 'bn'
              ? `${keyName} মুছে ফেলা হয়েছে।`
              : `Cleared ${keyName}.`,
        });
        onConfigUpdated?.();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleInlineTelegramTest = async () => {
    if (testingTg) return;
    setTestingTg(true);
    setFeedback(null);
    try {
      const res = await testTelegramConnection(lang);
      if (res.ok) {
        const handle = res.botUsername?.replace(/^@/, '') || 'bot';
        setFeedback({
          ok: true,
          text:
            lang === 'bn'
              ? `সফল! @${handle} থেকে টেলিগ্রাম চ্যানেলে টেস্ট মেসেজ পাঠানো হয়েছে।`
              : `Success! Sent a test message from @${handle} to Telegram.`,
        });
      } else {
        setFeedback({
          ok: false,
          text:
            res.error ||
            (lang === 'bn'
              ? 'টেলিগ্রাম কানেকশন ব্যর্থ হয়েছে। Token ও Channel ID যাচাই করুন।'
              : 'Telegram test failed. Verify Token and Channel ID.'),
        });
      }
      onConfigUpdated?.();
    } finally {
      setTestingTg(false);
    }
  };

  const visibleMetadata =
    unlockedMode === 'direct'
      ? KEY_METADATA.filter((m) => Boolean(m.directKey))
      : KEY_METADATA;

  return (
    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <ShieldCheck
            className="w-4 h-4 text-orange-600 dark:text-orange-400"
            aria-hidden="true"
          />
          <span>
            {lang === 'bn' ? 'এডমিন প্যানেল (API সেটিংস)' : 'Admin Panel (API Settings)'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowServerUrlBox((prev) => !prev)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
            title={lang === 'bn' ? 'ঐচ্ছিক সার্ভার লিংক' : 'Optional Server URL'}
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{lang === 'bn' ? 'সার্ভার লিংক' : 'Server'}</span>
          </button>

          {unlockedMode && (
            <button
              type="button"
              onClick={() => void handleLock()}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'লক করুন' : 'Lock'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mode Switch: Auto / Direct (No Server) / Server */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 p-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
          {isDirectActive ? (
            <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isDirectActive
              ? lang === 'bn'
                ? 'সার্ভার ছাড়াই সরাসরি অ্যাপ মোড চালু'
                : 'Running Direct inside App (No Server)'
              : lang === 'bn'
              ? 'লাইভ সার্ভার মোড চালু'
              : 'Connected to Live Server'}
          </span>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-300/60 dark:border-slate-700">
          {(
            [
              { id: 'auto', bn: 'অটো', en: 'Auto' },
              { id: 'direct', bn: 'সরাসরি অ্যাপ', en: 'Direct' },
              { id: 'server', bn: 'সার্ভার', en: 'Server' },
            ] as { id: ApiRunMode; bn: string; en: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleChangeRunMode(opt.id)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                runMode === opt.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {lang === 'bn' ? opt.bn : opt.en}
            </button>
          ))}
        </div>
      </div>

      {showServerUrlBox && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2">
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            {lang === 'bn'
              ? 'ঐচ্ছিক সার্ভার URL (আলাদা লাইভ সার্ভার ব্যবহার করতে চাইলে দিন, নাহলে "সরাসরি অ্যাপ" মোডে সার্ভার ছাড়াই চলবে)'
              : 'Optional Server URL (leave blank to run directly inside the app without a server)'}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={serverUrlInput}
              onChange={(e) => {
                setServerUrlInput(e.target.value);
                setServerUrlMsg(null);
              }}
              placeholder="https://your-app.run.app"
              className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleSaveServerUrl}
              className="h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-orange-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-orange-500 whitespace-nowrap cursor-pointer"
            >
              {lang === 'bn' ? 'লিংক সেভ' : 'Save URL'}
            </button>
          </div>
          {serverUrlMsg && (
            <p
              className={`text-[11px] font-medium ${
                serverUrlMsg.ok
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {serverUrlMsg.text}
            </p>
          )}
        </div>
      )}

      {!unlockedMode ? (
        <form
          onSubmit={(e) => void handleUnlock(e)}
          className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 p-4 space-y-3"
        >
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isDirectActive
              ? needsSetup
                ? lang === 'bn'
                  ? 'সার্ভার ছাড়াই এই ডিভাইসে একটি এডমিন পাসওয়ার্ড সেট করুন — তারপর Telegram ও TextBee API Key সরাসরি অ্যাপে বসাতে পারবেন।'
                  : 'Create a local device passcode to store Telegram & TextBee API keys directly inside the app without a server.'
                : lang === 'bn'
                ? 'এই ডিভাইসে সেভ করা API Key দেখতে বা পরিবর্তন করতে পাসওয়ার্ড দিন।'
                : 'Enter your local device passcode to manage direct API keys.'
              : needsSetup
              ? lang === 'bn'
                ? 'প্রথমবার এডমিন পাসওয়ার্ড সেট করুন, তারপর সব API Key পরিবর্তন করতে পারবেন।'
                : 'Set your admin passcode first to manage server API keys.'
              : lang === 'bn'
              ? 'সব API Key সেট বা পরিবর্তন করতে এডমিন পাসওয়ার্ড দিয়ে আনলক করুন।'
              : 'Enter the admin password to unlock API key configuration.'}
          </p>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <KeyRound
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type={showPasscode ? 'text' : 'password'}
                autoComplete="off"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  setAuthError(null);
                }}
                placeholder={
                  needsSetup
                    ? lang === 'bn'
                      ? 'নতুন পাসওয়ার্ড লিখুন (কমপক্ষে ৪ অক্ষর)'
                      : 'Create passcode (min 4 chars)'
                    : lang === 'bn'
                    ? 'এডমিন পাসওয়ার্ড দিন'
                    : 'Enter admin password'
                }
                className="w-full h-11 pl-9 pr-10 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((prev) => !prev)}
                aria-label={showPasscode ? 'Hide password' : 'Show password'}
                className="w-9 h-9 absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
              >
                {showPasscode ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <button
              type="submit"
              disabled={authLoading || !passcode.trim()}
              className="h-11 px-5 rounded-xl bg-slate-900 dark:bg-orange-600 hover:bg-slate-800 dark:hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Unlock className="w-4 h-4" aria-hidden="true" />
              <span>
                {authLoading
                  ? lang === 'bn'
                    ? 'যাচাই হচ্ছে...'
                    : 'Checking...'
                  : needsSetup
                  ? lang === 'bn'
                    ? 'সেট ও আনলক'
                    : 'Set & Unlock'
                  : lang === 'bn'
                  ? 'আনলক করুন'
                  : 'Unlock'}
              </span>
            </button>
          </div>

          {authError && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {authError}
            </p>
          )}
        </form>
      ) : (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 p-4 space-y-4"
        >
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {unlockedMode === 'direct'
              ? lang === 'bn'
                ? 'সরাসরি অ্যাপ মোড: এখানে দেওয়া API Key শুধু আপনার এই ফোন বা ব্রাউজারে সেভ থাকবে। আলাদা কোনো সার্ভার ছাড়াই অ্যাপ নিজেই টেলিগ্রাম ও এসএমএস পাঠাবে।'
                : 'Direct App Mode: Keys entered here stay only on this device so the app calls Telegram & TextBee directly with no external server.'
              : lang === 'bn'
              ? 'যেই API গুলো নতুন করে সেট বা আপডেট করতে চান শুধু সেই খালি ঘরে মান বসিয়ে “API সেভ করুন” চাপুন। নিরাপত্তার জন্য আগের মানগুলো এখানে দেখানো হয় না।'
              : 'Paste new values into any blank field below and click Save API Keys. Existing values stay hidden on the server for security.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visibleMetadata.map((meta) => {
              const status = keyStatuses[meta.key];
              const isConfigured = status?.configured ?? false;
              const isVisible = Boolean(visibleFields[meta.key]);
              return (
                <div key={meta.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`admin-key-${meta.key}`}
                      className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate"
                    >
                      {lang === 'bn' ? meta.labelBn : meta.labelEn}
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] font-bold inline-flex items-center gap-0.5 ${
                          isConfigured
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {isConfigured && (
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>
                          {isConfigured
                            ? status?.source === 'direct'
                              ? lang === 'bn'
                                ? 'ডিভাইসে সেভ আছে'
                                : 'Set (Local)'
                              : status?.source === 'runtime'
                              ? lang === 'bn'
                                ? 'সেট আছে (এডমিন)'
                                : 'Set (Admin)'
                              : lang === 'bn'
                              ? 'সেট আছে (সার্ভার)'
                              : 'Set (Env)'
                            : lang === 'bn'
                            ? 'খালি'
                            : 'Empty'}
                        </span>
                      </span>
                      {isConfigured && (
                        <button
                          type="button"
                          onClick={() => void handleClearKey(meta.key)}
                          disabled={saving}
                          title={lang === 'bn' ? 'মুছে ফেলুন' : 'Clear key'}
                          aria-label={`Clear ${meta.key}`}
                          className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="relative">
                    <input
                      id={`admin-key-${meta.key}`}
                      type={isVisible ? 'text' : 'password'}
                      autoComplete="off"
                      value={draftValues[meta.key] || ''}
                      onChange={(e) =>
                        setDraftValues((prev) => ({
                          ...prev,
                          [meta.key]: e.target.value,
                        }))
                      }
                      placeholder={
                        lang === 'bn' ? meta.placeholderBn : meta.placeholderEn
                      }
                      className="w-full h-10 pl-3 pr-9 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleFields((prev) => ({
                          ...prev,
                          [meta.key]: !prev[meta.key],
                        }))
                      }
                      aria-label={isVisible ? 'Hide value' : 'Show value'}
                      className="w-8 h-8 absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
                    >
                      {isVisible ? (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {unlockedMode === 'direct'
                ? lang === 'bn'
                  ? 'আলাদা সার্ভার ছাড়াই এই ফোন থেকেই টেলিগ্রাম ও এসএমএস কাজ করবে।'
                  : 'Runs directly from this phone without needing a backend server.'
                : lang === 'bn'
                ? 'সেভ করার সাথে সাথেই API চালু হবে। স্থায়ী করতে AI Studio Secrets-এও একই মান যোগ করুন।'
                : 'Keys activate immediately after saving. Add them to Secrets to persist across restarts.'}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleInlineTelegramTest()}
                disabled={testingTg || saving}
                className="min-h-[40px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {testingTg
                    ? lang === 'bn'
                      ? 'টেস্ট হচ্ছে...'
                      : 'Testing...'
                    : lang === 'bn'
                    ? 'টেলিগ্রাম টেস্ট'
                    : 'Test Telegram'}
                </span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>
                  {saving
                    ? lang === 'bn'
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : lang === 'bn'
                    ? 'API সেভ করুন'
                    : 'Save API Keys'}
                </span>
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
                feedback.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </form>
      )}
    </div>
  );
};
