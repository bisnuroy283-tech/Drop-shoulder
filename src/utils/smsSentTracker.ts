const SMS_SENT_REGISTRY_KEY = 'brick_kiln_sms_sent_once_v1';
const SMS_SENT_EVENT = 'brick-kiln-sms-sent-changed';

interface SmsSentRecord {
  sentAtMs: number;
  phone: string;
}

type SmsSentRegistry = Record<string, SmsSentRecord>;

const inFlightIds = new Set<string>();

function loadRegistry(): SmsSentRegistry {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SMS_SENT_REGISTRY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as SmsSentRegistry)
      : {};
  } catch {
    return {};
  }
}

function saveRegistry(registry: SmsSentRegistry): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SMS_SENT_REGISTRY_KEY, JSON.stringify(registry));
  } catch {
    // Ignore storage quota errors
  }
  try {
    window.dispatchEvent(new CustomEvent(SMS_SENT_EVENT));
  } catch {
    // Ignore event failures
  }
}

export function getSentSmsIdSet(): Set<string> {
  return new Set(Object.keys(loadRegistry()));
}

export function hasSmsBeenSentForId(id: string | null | undefined): boolean {
  if (!id) return false;
  const registry = loadRegistry();
  return Boolean(registry[id]);
}

export function markSmsSentForId(id: string, phone: string): void {
  if (!id) return;
  const registry = loadRegistry();
  registry[id] = {
    sentAtMs: Date.now(),
    phone: phone.trim(),
  };
  saveRegistry(registry);
}

export function tryAcquireSmsLock(id: string): boolean {
  if (!id) return false;
  if (hasSmsBeenSentForId(id) || inFlightIds.has(id)) {
    return false;
  }
  inFlightIds.add(id);
  return true;
}

export function releaseSmsLock(id: string): void {
  if (!id) return;
  inFlightIds.delete(id);
}

export function subscribeSmsSentRegistry(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === SMS_SENT_REGISTRY_KEY) listener();
  };
  window.addEventListener(SMS_SENT_EVENT, listener);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(SMS_SENT_EVENT, listener);
    window.removeEventListener('storage', handleStorage);
  };
}
