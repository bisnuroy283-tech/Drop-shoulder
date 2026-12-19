const SERVER_URL_STORAGE_KEY = 'brick_kiln_server_url_v1';

export function isCapacitorNativeOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (typeof win.Capacitor?.isNativePlatform === 'function') {
    try {
      if (win.Capacitor.isNativePlatform()) return true;
    } catch {
      // Ignore
    }
  }
  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return true;
  if (protocol === 'https:' && hostname === 'localhost' && !port) return true;
  return false;
}

export function normalizeServerBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function getSavedApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const stored = window.localStorage.getItem(SERVER_URL_STORAGE_KEY) || '';
    const normalized = normalizeServerBaseUrl(stored);
    if (normalized) return normalized;
  } catch {
    // Ignore storage access errors
  }
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return normalizeServerBaseUrl(envBase) || '';
}

export function setSavedApiBaseUrl(raw: string): { ok: boolean; value: string } {
  const normalized = normalizeServerBaseUrl(raw);
  if (normalized === null) {
    return { ok: false, value: '' };
  }
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  }
  return { ok: true, value: normalized };
}

export function resolveApiUrl(apiPath: string): string {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const savedBase = getSavedApiBaseUrl();
  if (savedBase) {
    return `${savedBase}${cleanPath}`;
  }
  return cleanPath;
}
