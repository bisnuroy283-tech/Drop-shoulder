import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  MessageSquare,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { Language } from '../types/ledger';
import { testTelegramConnection } from '../services/telegramPublisher';
import { testTextBeeConnection } from '../services/textbeePublisher';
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

interface KeyMetaItem {
  key: string;
  directKey?: DirectApiKeyName;
  optional?: boolean;
  labelBn: string;
  labelEn: string;
  hintBn: string;
  hintEn: string;
  placeholderBn: string;
  placeholderEn: string;
}

const KEY_METADATA: KeyMetaItem[] = [
  {
    key: 'TELEGRAM_BOT_TOKEN',
    directKey: 'TELEGRAM_BOT_TOKEN',
    labelBn: 'টেলিগ্রাম বট টোকেন (Bot Token)',
    labelEn: 'Telegram Bot Token',
    hintBn: 'BotFather থেকে পাওয়া পুরো টোকেনটি এখানে পেস্ট করে সেভ করুন।',
    hintEn: 'Paste the full token from BotFather and click Save.',
    placeholderBn: 'যেমন: 123456789:ABCdef...',
    placeholderEn: 'e.g. 123456789:ABCdef...',
  },
  {
    key: 'TELEGRAM_CHANNEL_ID',
    directKey: 'TELEGRAM_CHANNEL_ID',
    labelBn: 'টেলিগ্রাম চ্যানেল আইডি (Channel ID)',
    labelEn: 'Telegram Channel ID',
    hintBn: 'আপনার চ্যানেলের @username অথবা -100... আইডি দিয়ে সেভ করুন।',
    hintEn: 'Enter your channel @username or -100... numeric ID.',
    placeholderBn: '@channel_username অথবা -100...',
    placeholderEn: '@channel_username or -100...',
  },
  {
    key: 'TEXTBEE_API_KEY',
    directKey: 'TEXTBEE_API_KEY',
    labelBn: 'এসএমএস API Key (TextBee)',
    labelEn: 'TextBee SMS API Key',
    hintBn: 'TextBee ড্যাশবোর্ড থেকে পাওয়া API Key এখানে বসিয়ে সেভ করুন।',
    hintEn: 'Paste your API Key from the TextBee dashboard.',
    placeholderBn: 'TextBee ড্যাশবোর্ডের API Key দিন',
    placeholderEn: 'Paste TextBee API Key',
  },
  {
    key: 'TEXTBEE_DEVICE_ID',
    directKey: 'TEXTBEE_DEVICE_ID',
    labelBn: 'এসএমএস Device ID (TextBee)',
    labelEn: 'TextBee Device ID',
    hintBn: 'TextBee অ্যাপ যুক্ত ফোনের Device ID দিন। নিশ্চিত না হলে খালি রেখে "SMS টেস্ট" বাটনে যাচাই করুন।',
    hintEn: 'Paste the Device ID of your TextBee phone, or leave blank to use your default device.',
    placeholderBn: 'TextBee ফোনের Device ID দিন',
    placeholderEn: 'Paste TextBee Device ID',
  },
  {
    key: 'TELEGRAM_TEST_TOKEN',
    optional: true,
    labelBn: 'টেলিগ্রাম টেস্ট টোকেন (ঐচ্ছিক)',
    labelEn: 'Telegram Test Token (Optional)',
    hintBn: 'সার্ভার টেস্টের জন্য প্রয়োজন হলে দিন।',
    hintEn: 'Optional header token for server test requests.',
    placeholderBn: 'টেস্ট হেডার টোকেন দিন (ঐচ্ছিক)',
    placeholderEn: 'Optional test header token',
  },
  {
    key: 'GEMINI_API_KEY',
    optional: true,
    labelBn: 'জেমিনি API Key (ঐচ্ছিক)',
    labelEn: 'Gemini API Key (Optional)',
    hintBn: 'AI ফিচারের জন্য প্রয়োজন হলে দিন।',
    hintEn: 'Optional key for Gemini API features.',
    placeholderBn: 'Gemini API Key দিন (ঐচ্ছিক)',
    placeholderEn: 'Optional Gemini API Key',
  },
];

const REQUIRED_KEYS = KEY_METADATA.filter((m) => !m.optional);
const BN_NUMS = ['১', '২', '৩', '৪', '৫', '৬'];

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
  const [visibleFields, setVisibleFields] = useState<Record<string, boolean>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [testingTg, setTestingTg] = useState(false);
  const [testingSms, setTestingSms] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [showAllAtOnce, setShowAllAtOnce] = useState(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const passcodeInputRef = useRef<HTMLInputElement | null>(null);

  const isNativeApk = isCapacitorNativeOrigin();
  const [serverUrlInput, setServerUrlInput] = useState(() => getSavedApiBaseUrl());
  const [showServerUrlBox, setShowServerUrlBox] = useState(
    () => isNativeApk && Boolean(getSavedApiBaseUrl())
  );
  const [serverUrlMsg, setServerUrlMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isDirectActive =
    runMode === 'direct' || (runMode === 'auto' && serverReachable === false);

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
    return map;
  }, []);

  const pickFirstMissingStep = (statusMap: Record<string, AdminKeyStatus>) => {
    const idx = REQUIRED_KEYS.findIndex((m) => !statusMap[m.key]?.configured);
    return idx >= 0 ? idx : 0;
  };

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
        const map = applyStatuses(data.keys);
        setActiveStepIdx(pickFirstMissingStep(map));
      }
    },
    [applyStatuses]
  );

  const requiredCompletedCount = useMemo(
    () => REQUIRED_KEYS.filter((m) => keyStatuses[m.key]?.configured).length,
    [keyStatuses]
  );
  const allRequiredComplete = requiredCompletedCount === REQUIRED_KEYS.length;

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
    const trimmed = (passcodeInputRef.current?.value ?? passcode).trim();
    if (!trimmed || authLoading) return;
    setAuthLoading(true);
    setAuthError(null);
    setFeedback(null);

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
          if (passcodeInputRef.current) passcodeInputRef.current.value = '';
          const map = buildDirectStatuses();
          setKeyStatuses(map);
          setActiveStepIdx(pickFirstMissingStep(map));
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
        if (passcodeInputRef.current) passcodeInputRef.current.value = '';
        const map = buildDirectStatuses();
        setKeyStatuses(map);
        setActiveStepIdx(pickFirstMissingStep(map));
      } finally {
        setAuthLoading(false);
      }
      return;
    }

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
      if (passcodeInputRef.current) passcodeInputRef.current.value = '';
      await loadConfigStatuses(data.token);
    } catch {
      setServerReachable(false);
      setNeedsSetup(!hasLocalAdminPasscode());
      setAuthError(
        lang === 'bn'
          ? 'সার্ভার পাওয়া যায়নি — এখন "সরাসরি অ্যাপ" মোডে আবার আনলক করুন।'
          : 'Server unreachable — switched to Direct in-app mode. Unlock again.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLock = async () => {
    const token = adminToken;
    setAdminToken(null);
    setUnlockedMode(null);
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

  const readLiveInputValue = (keyName: string): string => {
    return (inputRefs.current[keyName]?.value ?? '').trim();
  };

  const clearInputElement = (keyName: string) => {
    const el = inputRefs.current[keyName];
    if (el) el.value = '';
  };

  const advanceAfterSave = (savedKeyName: string, nextMap: Record<string, AdminKeyStatus>) => {
    const nextIncomplete = REQUIRED_KEYS.findIndex(
      (m) => m.key !== savedKeyName && !nextMap[m.key]?.configured
    );
    if (nextIncomplete >= 0) {
      setActiveStepIdx(nextIncomplete);
    }
  };

  const handleSaveSingleKey = async (meta: KeyMetaItem) => {
    if (!unlockedMode || savingKey) return;
    const rawVal = readLiveInputValue(meta.key);
    if (!rawVal) {
      setFeedback({
        ok: false,
        text:
          lang === 'bn'
            ? `"${meta.labelBn}" ঘরে API মান লিখে বা পেস্ট করে সেভ করুন।`
            : `Please enter or paste a value for "${meta.labelEn}".`,
      });
      inputRefs.current[meta.key]?.focus();
      return;
    }

    setSavingKey(meta.key);
    setFeedback(null);

    try {
      if (unlockedMode === 'direct') {
        if (!meta.directKey) {
          setFeedback({
            ok: false,
            text:
              lang === 'bn'
                ? 'এই ঐচ্ছিক মানটি শুধু সার্ভার মোডে লাগে।'
                : 'This optional key is only needed in server mode.',
          });
          return;
        }
        const updatePayload: DirectApiKeysMap = { [meta.directKey]: rawVal };
        setDirectApiKeys(updatePayload);
        const nextMap = buildDirectStatuses();
        setKeyStatuses(nextMap);
        clearInputElement(meta.key);

        const doneNow = REQUIRED_KEYS.filter((m) => nextMap[m.key]?.configured).length;
        const isAllDone = doneNow === REQUIRED_KEYS.length;

        setFeedback({
          ok: true,
          text: isAllDone
            ? lang === 'bn'
              ? `কমপ্লিট! সব ${REQUIRED_KEYS.length}টি API সফলভাবে সেভ হয়েছে এবং এখনই চালু আছে।`
              : `Complete! All ${REQUIRED_KEYS.length} API keys are saved and active.`
            : lang === 'bn'
            ? `"${meta.labelBn}" সেভ হয়েছে (${doneNow}/${REQUIRED_KEYS.length} সম্পন্ন)। এবার পরের API দিন।`
            : `Saved "${meta.labelEn}" (${doneNow}/${REQUIRED_KEYS.length} done). Enter the next key.`,
        });
        advanceAfterSave(meta.key, nextMap);
        onConfigUpdated?.();
        return;
      }

      if (!adminToken) return;
      const resp = await fetch(resolveApiUrl('/api/admin/config'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ updates: { [meta.key]: rawVal } }),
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
        error?: string;
      } | null;

      if (!resp.ok || !data?.ok || !Array.isArray(data.keys)) {
        setFeedback({
          ok: false,
          text:
            data?.error ||
            (lang === 'bn' ? 'API সেভ করা যায়নি।' : 'Failed to save API key.'),
        });
        return;
      }

      const nextMap = applyStatuses(data.keys);
      clearInputElement(meta.key);
      const doneNow = REQUIRED_KEYS.filter((m) => nextMap[m.key]?.configured).length;
      const isAllDone = doneNow === REQUIRED_KEYS.length;

      setFeedback({
        ok: true,
        text: isAllDone
          ? lang === 'bn'
            ? `কমপ্লিট! সব ${REQUIRED_KEYS.length}টি API সফলভাবে সেভ হয়েছে এবং চালু আছে।`
            : `Complete! All ${REQUIRED_KEYS.length} API keys are saved and active.`
          : lang === 'bn'
          ? `"${meta.labelBn}" সেভ হয়েছে (${doneNow}/${REQUIRED_KEYS.length} সম্পন্ন)। এবার পরের API দিন।`
          : `Saved "${meta.labelEn}" (${doneNow}/${REQUIRED_KEYS.length} done). Enter the next key.`,
      });
      advanceAfterSave(meta.key, nextMap);
      onConfigUpdated?.();
    } catch {
      setFeedback({
        ok: false,
        text:
          lang === 'bn' ? 'সেভ করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Network error while saving.',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleClearKey = async (keyName: string) => {
    if (!unlockedMode || savingKey) return;
    setSavingKey(keyName);
    setFeedback(null);

    try {
      if (unlockedMode === 'direct') {
        setDirectApiKeys({}, [keyName]);
        setKeyStatuses(buildDirectStatuses());
        clearInputElement(keyName);
        setFeedback({
          ok: true,
          text: lang === 'bn' ? `${keyName} মুছে ফেলা হয়েছে।` : `Cleared ${keyName}.`,
        });
        onConfigUpdated?.();
        return;
      }

      if (!adminToken) return;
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
        clearInputElement(keyName);
        setFeedback({
          ok: true,
          text: lang === 'bn' ? `${keyName} মুছে ফেলা হয়েছে।` : `Cleared ${keyName}.`,
        });
        onConfigUpdated?.();
      }
    } finally {
      setSavingKey(null);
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

  const handleInlineSmsTest = async () => {
    if (testingSms) return;
    setTestingSms(true);
    setFeedback(null);
    try {
      const res = await testTextBeeConnection(lang);
      if (res.ok) {
        setFeedback({
          ok: true,
          text:
            res.message ||
            (lang === 'bn'
              ? 'সফল! TextBee SMS কানেকশন ও ফোন প্রস্তুত আছে।'
              : 'Success! TextBee SMS gateway and device are ready.'),
        });
      } else {
        setFeedback({
          ok: false,
          text:
            res.error ||
            (lang === 'bn'
              ? 'TextBee SMS যাচাই ব্যর্থ হয়েছে। API Key ও Device ID পরীক্ষা করুন।'
              : 'TextBee test failed. Check API Key and Device ID.'),
        });
      }
      onConfigUpdated?.();
    } finally {
      setTestingSms(false);
    }
  };

  const renderKeyCard = (meta: KeyMetaItem, stepIndex?: number) => {
    const status = keyStatuses[meta.key];
    const isConfigured = status?.configured ?? false;
    const isVisible = Boolean(visibleFields[meta.key]);
    const isSavingThis = savingKey === meta.key;

    return (
      <div
        key={meta.key}
        className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
          isConfigured
            ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {typeof stepIndex === 'number' && (
              <span
                className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                  isConfigured
                    ? 'bg-emerald-600 text-white'
                    : 'bg-orange-600 text-white'
                }`}
              >
                {isConfigured ? '✓' : lang === 'bn' ? BN_NUMS[stepIndex] : stepIndex + 1}
              </span>
            )}
            <label
              htmlFor={`admin-key-${meta.key}`}
              className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
            >
              {lang === 'bn' ? meta.labelBn : meta.labelEn}
            </label>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`text-[10px] font-bold inline-flex items-center gap-0.5 ${
                isConfigured
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {isConfigured && <CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
              <span>
                {isConfigured
                  ? status?.source === 'direct'
                    ? lang === 'bn'
                      ? 'সেভ আছে ✓'
                      : 'Saved ✓'
                    : status?.source === 'runtime'
                    ? lang === 'bn'
                      ? 'সেট আছে (এডমিন)'
                      : 'Set (Admin)'
                    : lang === 'bn'
                    ? 'সেট আছে (সার্ভার)'
                    : 'Set (Env)'
                  : lang === 'bn'
                  ? 'বাকি আছে'
                  : 'Pending'}
              </span>
            </span>

            {isConfigured && (
              <button
                type="button"
                onClick={() => void handleClearKey(meta.key)}
                disabled={Boolean(savingKey)}
                title={lang === 'bn' ? 'মুছে ফেলুন' : 'Clear key'}
                aria-label={`Clear ${meta.key}`}
                className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <p className="text-[11px] text-slate-600 dark:text-slate-400">
          {lang === 'bn' ? meta.hintBn : meta.hintEn}
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <input
              ref={(el) => {
                inputRefs.current[meta.key] = el;
              }}
              id={`admin-key-${meta.key}`}
              type={isVisible ? 'text' : 'password'}
              inputMode="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              defaultValue=""
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveSingleKey(meta);
                }
              }}
              placeholder={
                isConfigured
                  ? lang === 'bn'
                    ? 'নতুন মান দিয়ে আপডেট করতে চাইলে এখানে লিখুন'
                    : 'Paste new value to update'
                  : lang === 'bn'
                  ? meta.placeholderBn
                  : meta.placeholderEn
              }
              className="w-full h-11 pl-3 pr-9 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:font-sans focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-600/20 focus:border-orange-600"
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
              className="w-8 h-9 absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
            >
              {isVisible ? (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleSaveSingleKey(meta)}
            disabled={Boolean(savingKey)}
            className="h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {isSavingThis
                ? lang === 'bn'
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : lang === 'bn'
                ? typeof stepIndex === 'number' && !allRequiredComplete
                  ? 'সেভ ও পরের ধাপ'
                  : 'সেভ করুন'
                : 'Save'}
            </span>
          </button>
        </div>
      </div>
    );
  };

  const activeMeta = REQUIRED_KEYS[activeStepIdx] || REQUIRED_KEYS[0];
  const optionalKeys =
    unlockedMode === 'direct' ? [] : KEY_METADATA.filter((m) => m.optional);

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

      {/* Mode Switch */}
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
              ? 'ঐচ্ছিক সার্ভার URL (আলাদা সার্ভার ব্যবহার করতে চাইলে দিন)'
              : 'Optional Server URL (leave blank to run directly inside the app)'}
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
                  ? 'সার্ভার ছাড়াই এই ডিভাইসে একটি এডমিন পাসওয়ার্ড সেট করুন — তারপর একে একে সব API Key বসাতে পারবেন।'
                  : 'Create a local device passcode to enter API keys step by step without a server.'
                : lang === 'bn'
                ? 'এই ডিভাইসে সেভ করা API Key দেখতে বা পরিবর্তন করতে পাসওয়ার্ড দিন।'
                : 'Enter your local device passcode to manage direct API keys.'
              : needsSetup
              ? lang === 'bn'
                ? 'প্রথমবার এডমিন পাসওয়ার্ড সেট করুন, তারপর একে একে সব API Key বসাতে পারবেন।'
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
                ref={passcodeInputRef}
                type={showPasscode ? 'text' : 'password'}
                autoComplete="off"
                defaultValue={passcode}
                onInput={(e) => {
                  setPasscode(e.currentTarget.value);
                  setAuthError(null);
                }}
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
              disabled={authLoading}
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
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 p-4 space-y-4">
          {/* Progress Header */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {lang === 'bn'
                  ? `API সেটআপ অগ্রগতি: ${BN_NUMS[requiredCompletedCount - 1] ?? '০'} / ${BN_NUMS[REQUIRED_KEYS.length - 1]}`
                  : `API Setup Progress: ${requiredCompletedCount} / ${REQUIRED_KEYS.length}`}
              </div>

              <button
                type="button"
                onClick={() => setShowAllAtOnce((prev) => !prev)}
                className="text-[11px] font-semibold text-orange-700 dark:text-orange-400 hover:underline cursor-pointer"
              >
                {showAllAtOnce
                  ? lang === 'bn'
                    ? 'একে একে দেখুন'
                    : 'Step-by-step view'
                  : lang === 'bn'
                  ? 'সবগুলো একসাথে দেখুন'
                  : 'Show all boxes'}
              </button>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  allRequiredComplete ? 'bg-emerald-500' : 'bg-orange-500'
                }`}
                style={{
                  width: `${Math.round((requiredCompletedCount / REQUIRED_KEYS.length) * 100)}%`,
                }}
              />
            </div>

            {/* Step Selector Pills */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {REQUIRED_KEYS.map((meta, idx) => {
                const done = Boolean(keyStatuses[meta.key]?.configured);
                const isActive = !showAllAtOnce && activeStepIdx === idx;
                return (
                  <button
                    key={meta.key}
                    type="button"
                    onClick={() => {
                      setShowAllAtOnce(false);
                      setActiveStepIdx(idx);
                    }}
                    className={`min-h-[38px] px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                      done
                        ? isActive
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                        : isActive
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span>{done ? '✓' : lang === 'bn' ? BN_NUMS[idx] : idx + 1}</span>
                    <span className="truncate hidden sm:inline">
                      {idx === 0
                        ? lang === 'bn'
                          ? 'টোকেন'
                          : 'Token'
                        : idx === 1
                        ? lang === 'bn'
                          ? 'চ্যানেল'
                          : 'Channel'
                        : idx === 2
                        ? 'SMS Key'
                        : 'Device ID'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Complete Banner when all 4 required keys are saved */}
          {allRequiredComplete && (
            <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-emerald-900 dark:text-emerald-100">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-sm font-bold">
                    {lang === 'bn' ? 'কমপ্লিট! সব API Key সেভ হয়েছে ✓' : 'Complete! All API Keys Saved ✓'}
                  </div>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    {lang === 'bn'
                      ? 'টেলিগ্রাম ও TextBee SMS এখন ব্যবহারের জন্য পুরোপুরি প্রস্তুত।'
                      : 'Telegram and TextBee SMS are now fully configured and ready to use.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleInlineTelegramTest()}
                  disabled={testingTg}
                  className="min-h-[38px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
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
                  type="button"
                  onClick={() => void handleInlineSmsTest()}
                  disabled={testingSms}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {testingSms
                      ? lang === 'bn'
                        ? 'যাচাই হচ্ছে...'
                        : 'Checking...'
                      : lang === 'bn'
                      ? 'SMS টেস্ট'
                      : 'Test SMS'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Step-by-Step OR All-at-Once Key Cards */}
          {showAllAtOnce ? (
            <div className="space-y-2.5">
              {REQUIRED_KEYS.map((meta, idx) => renderKeyCard(meta, idx))}
              {optionalKeys.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {lang === 'bn' ? 'ঐচ্ছিক সার্ভার API (প্রয়োজন হলে)' : 'Optional Server APIs'}
                  </div>
                  {optionalKeys.map((meta) => renderKeyCard(meta))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {renderKeyCard(activeMeta, activeStepIdx)}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveStepIdx((prev) => Math.max(0, prev - 1))}
                  disabled={activeStepIdx === 0}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'আগের ধাপ' : 'Previous'}</span>
                </button>

                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleInlineTelegramTest()}
                    disabled={testingTg}
                    className="h-9 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
                    type="button"
                    onClick={() => void handleInlineSmsTest()}
                    disabled={testingSms}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {testingSms
                        ? lang === 'bn'
                          ? 'যাচাই হচ্ছে...'
                          : 'Checking...'
                        : lang === 'bn'
                        ? 'SMS টেস্ট'
                        : 'Test SMS'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setActiveStepIdx((prev) => Math.min(REQUIRED_KEYS.length - 1, prev + 1))
                  }
                  disabled={activeStepIdx === REQUIRED_KEYS.length - 1}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>{lang === 'bn' ? 'পরের ধাপ' : 'Next'}</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
                feedback.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
