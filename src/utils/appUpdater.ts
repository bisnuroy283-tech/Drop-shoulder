export const CURRENT_APP_VERSION_CODE = 1;
export const CURRENT_APP_VERSION_NAME = '1.0.0';

const UPDATE_CONFIG_KEY = 'brick_kiln_app_update_config_v1';
const DISMISSED_VERSION_KEY = 'brick_kiln_app_update_dismissed_v1';
const NOTIFIED_VERSION_KEY = 'brick_kiln_app_update_notified_v1';

export interface InstalledAppVersion {
  versionCode: number;
  versionName: string;
  packageName: string;
  isNativeApk: boolean;
}

export interface AppUpdateManifest {
  versionCode: number;
  versionName: string;
  downloadUrl: string;
  releaseNotes: string;
  forceUpdate: boolean;
  fileName?: string;
  updatedAt?: string;
}

export interface AppUpdateConfig {
  manifestUrl: string;
  autoCheckOnOpen: boolean;
  lastCheckedAt?: string;
  lastKnownRemoteVersion?: string;
}

export interface AppUpdateCheckResult {
  ok: boolean;
  hasUpdate: boolean;
  installed: InstalledAppVersion;
  manifest?: AppUpdateManifest;
  manifestUrl?: string;
  error?: string;
  errorCode?:
    | 'NO_URL'
    | 'INVALID_URL'
    | 'OFFLINE'
    | 'NETWORK_ERROR'
    | 'INVALID_JSON'
    | 'INVALID_MANIFEST';
}

export interface ApkDownloadProgress {
  status: 'starting' | 'downloading' | 'verifying' | 'installing' | 'permission_required' | 'completed' | 'error';
  percent: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message?: string;
  code?: string;
}

interface AndroidUpdaterBridge {
  getAppVersionInfo?: () => string;
  canInstallPackages?: () => boolean;
  openInstallPermissionSettings?: () => boolean;
  downloadAndInstallApk?: (urlStr: string, fileName: string) => string;
  hasNotificationPermission?: () => boolean;
  requestNotificationPermission?: () => void;
  showUpdateNotification?: (title: string, body: string, versionCode: number) => boolean;
}

interface UpdaterWindow {
  AndroidFileBridge?: AndroidUpdaterBridge;
}

function getUpdaterWindow(): UpdaterWindow | null {
  if (typeof window === 'undefined') return null;
  return window as unknown as UpdaterWindow;
}

export function isNativeUpdaterAvailable(): boolean {
  const w = getUpdaterWindow();
  return typeof w?.AndroidFileBridge?.downloadAndInstallApk === 'function';
}

export function canRequestInstallPermission(): boolean {
  const w = getUpdaterWindow();
  if (typeof w?.AndroidFileBridge?.canInstallPackages !== 'function') {
    return true;
  }
  try {
    return Boolean(w.AndroidFileBridge.canInstallPackages());
  } catch {
    return false;
  }
}

export function openInstallPermissionSettings(): boolean {
  const w = getUpdaterWindow();
  if (typeof w?.AndroidFileBridge?.openInstallPermissionSettings !== 'function') {
    return false;
  }
  try {
    return Boolean(w.AndroidFileBridge.openInstallPermissionSettings());
  } catch {
    return false;
  }
}

export function getInstalledAppVersion(): InstalledAppVersion {
  const w = getUpdaterWindow();
  if (typeof w?.AndroidFileBridge?.getAppVersionInfo === 'function') {
    try {
      const raw = w.AndroidFileBridge.getAppVersionInfo();
      const parsed = JSON.parse(raw || '{}') as {
        versionCode?: number | string;
        versionName?: string;
        packageName?: string;
      };
      const code = Number(parsed.versionCode);
      const name = typeof parsed.versionName === 'string' ? parsed.versionName.trim() : '';
      if (Number.isFinite(code) && code > 0 && name) {
        return {
          versionCode: Math.floor(code),
          versionName: name,
          packageName:
            typeof parsed.packageName === 'string' && parsed.packageName.trim()
              ? parsed.packageName.trim()
              : 'com.brickkiln.ledger',
          isNativeApk: true,
        };
      }
    } catch {
      // Fall back to bundled web version constants
    }
  }
  return {
    versionCode: CURRENT_APP_VERSION_CODE,
    versionName: CURRENT_APP_VERSION_NAME,
    packageName: 'com.brickkiln.ledger',
    isNativeApk: false,
  };
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.local') || h === '::1' || h === '[::1]') {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

export function validateStrictHttpsUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (isBlockedHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const safe = validateStrictHttpsUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'drive.google.com' && host !== 'docs.google.com') {
      return null;
    }
    const fileMatch = /\/file\/d\/([a-zA-Z0-9_-]{10,})/.exec(parsed.pathname);
    if (fileMatch?.[1]) return fileMatch[1];

    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
      return idParam;
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeDirectDownloadUrl(rawUrl: string): string | null {
  const safe = validateStrictHttpsUrl(rawUrl);
  if (!safe) return null;
  const driveId = extractGoogleDriveFileId(safe);
  if (driveId) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`;
  }
  // Convert GitHub blob URL to raw URL automatically for update.json convenience
  try {
    const parsed = new URL(safe);
    if (
      parsed.hostname.toLowerCase() === 'github.com' &&
      parsed.pathname.includes('/blob/')
    ) {
      const rawPath = parsed.pathname.replace('/blob/', '/');
      return `https://raw.githubusercontent.com${rawPath}`;
    }
  } catch {
    // Keep original safe URL
  }
  return safe;
}

export function normalizeDirectApkUrl(rawUrl: string): string | null {
  const safe = validateStrictHttpsUrl(rawUrl);
  if (!safe) return null;
  const driveId = extractGoogleDriveFileId(safe);
  if (driveId) {
    return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`;
  }
  return safe;
}

export function getDefaultManifestUrlFromEnv(): string {
  const raw =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_APP_UPDATE_JSON_URL || '';
  return validateStrictHttpsUrl(raw) || '';
}

export function loadUpdateConfig(): AppUpdateConfig {
  const envDefault = getDefaultManifestUrlFromEnv();
  if (typeof window === 'undefined') {
    return { manifestUrl: envDefault, autoCheckOnOpen: true };
  }
  try {
    const raw = window.localStorage.getItem(UPDATE_CONFIG_KEY);
    if (!raw) {
      return { manifestUrl: envDefault, autoCheckOnOpen: true };
    }
    const parsed = JSON.parse(raw) as Partial<AppUpdateConfig>;
    const savedUrl =
      typeof parsed.manifestUrl === 'string'
        ? validateStrictHttpsUrl(parsed.manifestUrl) || ''
        : '';
    return {
      manifestUrl: savedUrl || envDefault,
      autoCheckOnOpen: parsed.autoCheckOnOpen !== false,
      lastCheckedAt:
        typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : undefined,
      lastKnownRemoteVersion:
        typeof parsed.lastKnownRemoteVersion === 'string'
          ? parsed.lastKnownRemoteVersion
          : undefined,
    };
  } catch {
    return { manifestUrl: envDefault, autoCheckOnOpen: true };
  }
}

export function saveUpdateConfig(config: AppUpdateConfig): AppUpdateConfig {
  const clean: AppUpdateConfig = {
    manifestUrl: config.manifestUrl.trim()
      ? validateStrictHttpsUrl(config.manifestUrl) || ''
      : '',
    autoCheckOnOpen: config.autoCheckOnOpen !== false,
    lastCheckedAt: config.lastCheckedAt,
    lastKnownRemoteVersion: config.lastKnownRemoteVersion,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UPDATE_CONFIG_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
  }
  return clean;
}

export function getDismissedVersionCode(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(DISMISSED_VERSION_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

export function setDismissedVersionCode(versionCode: number): void {
  if (typeof window === 'undefined') return;
  try {
    if (versionCode > 0) {
      window.localStorage.setItem(DISMISSED_VERSION_KEY, String(Math.floor(versionCode)));
    } else {
      window.localStorage.removeItem(DISMISSED_VERSION_KEY);
    }
  } catch {
    // Ignore
  }
}

export function getLastNotifiedVersionCode(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(NOTIFIED_VERSION_KEY);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

export function setLastNotifiedVersionCode(versionCode: number): void {
  if (typeof window === 'undefined') return;
  try {
    if (versionCode > 0) {
      window.localStorage.setItem(NOTIFIED_VERSION_KEY, String(Math.floor(versionCode)));
    } else {
      window.localStorage.removeItem(NOTIFIED_VERSION_KEY);
    }
  } catch {
    // Ignore
  }
}

export function getNotificationPermissionState():
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported' {
  const w = getUpdaterWindow();
  if (typeof w?.AndroidFileBridge?.hasNotificationPermission === 'function') {
    try {
      return w.AndroidFileBridge.hasNotificationPermission() ? 'granted' : 'default';
    } catch {
      return 'default';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestAppNotificationPermission(): Promise<boolean> {
  const w = getUpdaterWindow();
  if (typeof w?.AndroidFileBridge?.requestNotificationPermission === 'function') {
    try {
      const already =
        typeof w.AndroidFileBridge.hasNotificationPermission === 'function'
          ? Boolean(w.AndroidFileBridge.hasNotificationPermission())
          : false;
      if (already) return true;
      w.AndroidFileBridge.requestNotificationPermission();
      // Give Android dialog time if needed; UI also refreshes on focus/visibility
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      return typeof w.AndroidFileBridge.hasNotificationPermission === 'function'
        ? Boolean(w.AndroidFileBridge.hasNotificationPermission())
        : true;
    } catch {
      return false;
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

export async function sendUpdateDeviceNotification(params: {
  title: string;
  body: string;
  versionCode: number;
  force?: boolean;
  onOpenUpdate?: () => void;
}): Promise<boolean> {
  const { title, body, versionCode, force = false, onOpenUpdate } = params;
  if (!force && versionCode > 0 && getLastNotifiedVersionCode() >= versionCode) {
    return false;
  }

  let sent = false;
  const w = getUpdaterWindow();

  // 1) Native Android APK status-bar notification (high importance + tap opens update modal)
  if (typeof w?.AndroidFileBridge?.showUpdateNotification === 'function') {
    try {
      sent = Boolean(w.AndroidFileBridge.showUpdateNotification(title, body, versionCode));
    } catch {
      sent = false;
    }
  }

  // 2) Web / PWA notification fallback
  if (!sent && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: `app-update-${versionCode || 'test'}`,
            renotify: force,
          } as NotificationOptions);
          sent = true;
        }
      }
      if (!sent) {
        const notif = new Notification(title, {
          body,
          icon: '/pwa-192x192.png',
          tag: `app-update-${versionCode || 'test'}`,
        });
        notif.onclick = () => {
          try {
            window.focus();
          } catch {
            // Ignore
          }
          onOpenUpdate?.();
          notif.close();
        };
        sent = true;
      }
    } catch {
      sent = false;
    }
  }

  if (sent && !force && versionCode > 0) {
    setLastNotifiedVersionCode(versionCode);
  }
  return sent;
}

function appendCacheBuster(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    parsed.searchParams.set('t', String(Date.now()));
    return parsed.toString();
  } catch {
    return urlStr;
  }
}

function parseManifest(raw: unknown): AppUpdateManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawCode = Number(obj.versionCode ?? obj.version_code);
  const rawName = String(obj.versionName ?? obj.version_name ?? obj.version ?? '').trim();
  const rawUrl = String(obj.downloadUrl ?? obj.download_url ?? obj.apkUrl ?? obj.url ?? '').trim();
  const safeDownloadUrl = normalizeDirectApkUrl(rawUrl);

  if (!Number.isFinite(rawCode) || rawCode <= 0) return null;
  if (!rawName) return null;
  if (!safeDownloadUrl) return null;

  const rawNotes = obj.releaseNotes ?? obj.release_notes ?? obj.changelog ?? '';
  const releaseNotes = Array.isArray(rawNotes)
    ? rawNotes.map((line) => String(line)).join('\n')
    : String(rawNotes || '');

  const rawFileName = String(obj.fileName ?? obj.file_name ?? '').trim();
  const cleanedName = rawFileName
    ? rawFileName.replace(/[/\\:*?"<>|\r\n]+/g, '-').replace(/^-|-$/g, '')
    : '';
  const safeFileName = cleanedName
    ? cleanedName.toLowerCase().endsWith('.apk')
      ? cleanedName
      : `${cleanedName}.apk`
    : `brick-kiln-ledger-v${rawName.replace(/[^a-zA-Z0-9._-]+/g, '-')}.apk`;

  return {
    versionCode: Math.floor(rawCode),
    versionName: rawName,
    downloadUrl: safeDownloadUrl,
    releaseNotes: releaseNotes.trim(),
    forceUpdate: Boolean(obj.forceUpdate ?? obj.force_update ?? false),
    fileName: safeFileName,
    updatedAt:
      typeof (obj.updatedAt ?? obj.updated_at) === 'string'
        ? String(obj.updatedAt ?? obj.updated_at)
        : undefined,
  };
}

export async function checkForAppUpdate(
  overrideUrl?: string
): Promise<AppUpdateCheckResult> {
  const installed = getInstalledAppVersion();
  const cfg = loadUpdateConfig();
  const rawCandidate = (overrideUrl !== undefined ? overrideUrl : cfg.manifestUrl).trim();

  if (!rawCandidate) {
    return {
      ok: false,
      hasUpdate: false,
      installed,
      errorCode: 'NO_URL',
    };
  }

  const normalizedUrl = normalizeDirectDownloadUrl(rawCandidate);
  if (!normalizedUrl) {
    return {
      ok: false,
      hasUpdate: false,
      installed,
      errorCode: 'INVALID_URL',
      error: 'Only valid https:// URLs are allowed.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      hasUpdate: false,
      installed,
      manifestUrl: normalizedUrl,
      errorCode: 'OFFLINE',
    };
  }

  try {
    const response = await fetch(appendCacheBuster(normalizedUrl), {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json, text/plain, */*',
      },
    });

    if (!response.ok) {
      return {
        ok: false,
        hasUpdate: false,
        installed,
        manifestUrl: normalizedUrl,
        errorCode: 'NETWORK_ERROR',
        error: `HTTP ${response.status}`,
      };
    }

    const text = await response.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return {
        ok: false,
        hasUpdate: false,
        installed,
        manifestUrl: normalizedUrl,
        errorCode: 'INVALID_JSON',
      };
    }

    const manifest = parseManifest(json);
    if (!manifest) {
      return {
        ok: false,
        hasUpdate: false,
        installed,
        manifestUrl: normalizedUrl,
        errorCode: 'INVALID_MANIFEST',
      };
    }

    const hasUpdate = manifest.versionCode > installed.versionCode;

    saveUpdateConfig({
      ...cfg,
      manifestUrl: overrideUrl !== undefined ? rawCandidate : cfg.manifestUrl,
      lastCheckedAt: new Date().toISOString(),
      lastKnownRemoteVersion: `${manifest.versionName} (${manifest.versionCode})`,
    });

    return {
      ok: true,
      hasUpdate,
      installed,
      manifest,
      manifestUrl: normalizedUrl,
    };
  } catch (err) {
    return {
      ok: false,
      hasUpdate: false,
      installed,
      manifestUrl: normalizedUrl,
      errorCode: 'NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export function buildUpdateManifestJson(params: {
  versionCode: number;
  versionName: string;
  downloadUrl: string;
  releaseNotes: string;
  forceUpdate: boolean;
}): string {
  const safeUrl = normalizeDirectApkUrl(params.downloadUrl) || params.downloadUrl.trim();
  const payload = {
    versionCode: Math.max(1, Math.floor(Number(params.versionCode) || 1)),
    versionName: params.versionName.trim() || '1.0.1',
    downloadUrl: safeUrl,
    releaseNotes: params.releaseNotes.trim(),
    forceUpdate: Boolean(params.forceUpdate),
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

function sanitizeApkFileName(raw: string | undefined, versionName?: string): string {
  const fallback = `brick-kiln-ledger-v${(versionName || 'update').replace(/[^a-zA-Z0-9._-]+/g, '-')}.apk`;
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/[/\\:*?"<>|\r\n]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (!cleaned) return fallback;
  return cleaned.toLowerCase().endsWith('.apk') ? cleaned : `${cleaned}.apk`;
}

export function triggerApkDownloadAndInstall(
  rawDownloadUrl: string,
  fileName: string | undefined,
  versionName: string | undefined,
  onProgress: (progress: ApkDownloadProgress) => void
): () => void {
  const safeUrl = normalizeDirectApkUrl(rawDownloadUrl);
  if (!safeUrl) {
    onProgress({
      status: 'error',
      percent: 0,
      code: 'INVALID_URL',
      message: 'Only valid https:// APK download links are allowed.',
    });
    return () => undefined;
  }

  const safeName = sanitizeApkFileName(fileName, versionName);
  const w = getUpdaterWindow();

  // Native Android APK updater bridge (downloads inside app + verifies APK + launches FileProvider installer)
  if (typeof w?.AndroidFileBridge?.downloadAndInstallApk === 'function') {
    const handleEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<ApkDownloadProgress>>).detail;
      if (!detail || typeof detail !== 'object') return;
      const pct = Number(detail.percent);
      onProgress({
        status: (detail.status as ApkDownloadProgress['status']) || 'downloading',
        percent: Number.isFinite(pct) ? Math.max(0, Math.min(100, Math.round(pct))) : 0,
        downloadedBytes:
          typeof detail.downloadedBytes === 'number' ? detail.downloadedBytes : undefined,
        totalBytes: typeof detail.totalBytes === 'number' ? detail.totalBytes : undefined,
        message: typeof detail.message === 'string' ? detail.message : undefined,
        code: typeof detail.code === 'string' ? detail.code : undefined,
      });
    };

    window.addEventListener('android-apk-download-progress', handleEvent);

    try {
      const rawRes = w.AndroidFileBridge.downloadAndInstallApk(safeUrl, safeName);
      const parsed = JSON.parse(rawRes || '{}') as {
        ok?: boolean;
        code?: string;
        error?: string;
      };
      if (parsed.code === 'INSTALL_PERMISSION_REQUIRED') {
        onProgress({
          status: 'permission_required',
          percent: 0,
          code: 'INSTALL_PERMISSION_REQUIRED',
          message: parsed.error || 'Please allow installing unknown apps for this app.',
        });
      } else if (parsed.ok === false) {
        onProgress({
          status: 'error',
          percent: 0,
          code: parsed.code || 'DOWNLOAD_ERROR',
          message: parsed.error || 'Could not start APK download.',
        });
      } else {
        onProgress({ status: 'starting', percent: 2 });
      }
    } catch (err) {
      onProgress({
        status: 'error',
        percent: 0,
        code: 'BRIDGE_ERROR',
        message: err instanceof Error ? err.message : 'Native updater error',
      });
    }

    return () => {
      window.removeEventListener('android-apk-download-progress', handleEvent);
    };
  }

  // Web / older APK fallback: trigger standard safe anchor download (no window.open)
  try {
    onProgress({ status: 'starting', percent: 10 });
    const link = document.createElement('a');
    link.href = safeUrl;
    link.download = safeName;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => {
      onProgress({
        status: 'completed',
        percent: 100,
      });
    }, 600);
  } catch (err) {
    onProgress({
      status: 'error',
      percent: 0,
      message: err instanceof Error ? err.message : 'Download failed',
    });
  }
  return () => undefined;
}
