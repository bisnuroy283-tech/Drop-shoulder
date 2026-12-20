import { isCapacitorNativeOrigin } from './apiBase';

export interface NativeDownloadResult {
  ok: boolean;
  method: 'android-bridge' | 'capacitor-fs' | 'browser';
  code?: string;
  location?: string;
  uri?: string;
  error?: string;
}

interface AndroidFileBridgeApi {
  saveFile?: (base64Data: string, fileName: string, mimeType: string) => string;
  shareFile?: (
    base64Data: string,
    fileName: string,
    mimeType: string,
    title: string
  ) => string;
  openFile?: (uriStr: string, mimeType: string) => string;
  hasStoragePermission?: () => boolean;
  requestStoragePermission?: () => void;
}

interface CapacitorFilesystemPlugin {
  checkPermissions?: () => Promise<{ publicStorage?: string }>;
  requestPermissions?: () => Promise<{ publicStorage?: string }>;
  writeFile?: (opts: {
    path: string;
    data: string;
    directory: string;
    recursive?: boolean;
  }) => Promise<{ uri?: string }>;
  getUri?: (opts: { path: string; directory: string }) => Promise<{ uri?: string }>;
}

interface CapacitorSharePlugin {
  share?: (opts: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<unknown>;
}

interface NativeWindow {
  AndroidFileBridge?: AndroidFileBridgeApi;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      Filesystem?: CapacitorFilesystemPlugin;
      Share?: CapacitorSharePlugin;
    };
  };
  showSaveFilePicker?: (opts: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

function getNativeWindow(): NativeWindow | null {
  if (typeof window === 'undefined') return null;
  return window as unknown as NativeWindow;
}

export function isNativeApkRuntime(): boolean {
  const w = getNativeWindow();
  if (!w) return false;
  if (w.AndroidFileBridge) return true;
  return isCapacitorNativeOrigin();
}

export function canUseNativeOpenFile(): boolean {
  const w = getNativeWindow();
  return Boolean(w?.AndroidFileBridge?.openFile);
}

export function openSavedNativeFile(uri: string, mimeType = 'application/pdf'): boolean {
  const w = getNativeWindow();
  if (!w?.AndroidFileBridge?.openFile || !uri) return false;
  try {
    const res = w.AndroidFileBridge.openFile(uri, mimeType);
    return res === 'ok';
  } catch {
    return false;
  }
}

export function requestDeviceFilePermission(): 'granted' | 'requested' | 'not-needed' {
  const w = getNativeWindow();
  if (!w) return 'not-needed';
  if (w.AndroidFileBridge) {
    try {
      if (w.AndroidFileBridge.hasStoragePermission?.()) {
        return 'granted';
      }
      w.AndroidFileBridge.requestStoragePermission?.();
      return 'requested';
    } catch {
      return 'not-needed';
    }
  }
  const fs = w.Capacitor?.Plugins?.Filesystem;
  if (fs?.requestPermissions) {
    void fs.requestPermissions().catch(() => undefined);
    return 'requested';
  }
  return 'not-needed';
}

export async function blobToPureBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function sanitizeDownloadFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[/\\:*?"<>|\r\n]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `brick-kiln-file-${Date.now()}.pdf`;
}

export async function saveBlobToDevice(
  blob: Blob,
  fileName: string,
  mimeType = 'application/pdf'
): Promise<NativeDownloadResult> {
  const safeName = sanitizeDownloadFileName(fileName);
  const w = getNativeWindow();
  if (!w || typeof document === 'undefined') {
    return { ok: false, method: 'browser', error: 'No browser environment' };
  }

  // 1. Native Android APK Bridge (saves directly to public Downloads/BrickKilnLedger/)
  if (typeof w.AndroidFileBridge?.saveFile === 'function') {
    try {
      const base64 = await blobToPureBase64(blob);
      const rawJson = w.AndroidFileBridge.saveFile(base64, safeName, mimeType);
      const parsed = JSON.parse(rawJson || '{}') as {
        ok?: boolean;
        code?: string;
        location?: string;
        uri?: string;
        error?: string;
      };
      if (parsed.ok) {
        return {
          ok: true,
          method: 'android-bridge',
          location: parsed.location || `Downloads/BrickKilnLedger/${safeName}`,
          uri: parsed.uri,
        };
      }
      if (parsed.code === 'PERMISSION_REQUIRED') {
        return {
          ok: false,
          method: 'android-bridge',
          code: 'PERMISSION_REQUIRED',
          error: parsed.error || 'Storage permission required',
        };
      }
      // Fall through to Capacitor Filesystem plugin if native bridge returned an error
    } catch {
      // Fall through to Capacitor Filesystem plugin
    }
  }

  // 2. Capacitor @capacitor/filesystem Plugin (Documents directory + permission prompt)
  const fs = w.Capacitor?.Plugins?.Filesystem;
  if (isCapacitorNativeOrigin() && typeof fs?.writeFile === 'function') {
    try {
      if (typeof fs.checkPermissions === 'function' && typeof fs.requestPermissions === 'function') {
        const perm = await fs.checkPermissions();
        if (perm?.publicStorage && perm.publicStorage !== 'granted') {
          await fs.requestPermissions();
        }
      }
      const base64 = await blobToPureBase64(blob);
      const targetPath = `BrickKilnLedger/${safeName}`;
      const writeRes = await fs.writeFile({
        path: targetPath,
        data: base64,
        directory: 'DOCUMENTS',
        recursive: true,
      });
      return {
        ok: true,
        method: 'capacitor-fs',
        location: `Documents/${targetPath}`,
        uri: writeRes?.uri,
      };
    } catch (err) {
      // Try app cache + native share sheet as backup inside APK
      try {
        const share = w.Capacitor?.Plugins?.Share;
        if (typeof fs.getUri === 'function' && typeof share?.share === 'function') {
          const base64 = await blobToPureBase64(blob);
          await fs.writeFile({
            path: safeName,
            data: base64,
            directory: 'CACHE',
            recursive: true,
          });
          const uriRes = await fs.getUri({ path: safeName, directory: 'CACHE' });
          if (uriRes?.uri) {
            await share.share({
              title: safeName,
              url: uriRes.uri,
              files: [uriRes.uri],
              dialogTitle: safeName,
            });
            return {
              ok: true,
              method: 'capacitor-fs',
              location: safeName,
              uri: uriRes.uri,
            };
          }
        }
      } catch {
        // Return original error below
      }
      return {
        ok: false,
        method: 'capacitor-fs',
        error: err instanceof Error ? err.message : 'Failed to save file on device',
      };
    }
  }

  // 3. Desktop Browser File System Access API (when not blocked by iframe/WebView)
  if (!isCapacitorNativeOrigin() && typeof w.showSaveFilePicker === 'function') {
    const ext = safeName.includes('.') ? safeName.slice(safeName.lastIndexOf('.')).toLowerCase() : '.pdf';
    const desc =
      mimeType === 'application/pdf'
        ? 'PDF Document'
        : mimeType.includes('csv')
        ? 'CSV Spreadsheet'
        : 'Backup File';
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: safeName,
        types: [{ description: desc, accept: { [mimeType]: [ext] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { ok: true, method: 'browser', location: safeName };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, method: 'browser', code: 'ABORTED' };
      }
      // Fall through to anchor download
    }
  }

  // 4. Standard Browser Anchor Download
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore
    }
  }, 4000);
  return { ok: true, method: 'browser', location: safeName };
}

export function canShareNativeFile(blob?: Blob | null, fileName?: string): boolean {
  const w = getNativeWindow();
  if (!w) return false;
  if (typeof w.AndroidFileBridge?.shareFile === 'function') return true;
  if (
    isCapacitorNativeOrigin() &&
    typeof w.Capacitor?.Plugins?.Filesystem?.writeFile === 'function' &&
    typeof w.Capacitor?.Plugins?.Share?.share === 'function'
  ) {
    return true;
  }
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (!blob || !fileName) return true;
  try {
    if (typeof navigator.canShare === 'function') {
      const file = new File([blob], fileName, { type: blob.type || 'application/pdf' });
      return navigator.canShare({ files: [file] });
    }
    return true;
  } catch {
    return false;
  }
}

export async function shareBlobViaNative(
  blob: Blob,
  fileName: string,
  title: string,
  mimeType = 'application/pdf'
): Promise<boolean> {
  const safeName = sanitizeDownloadFileName(fileName);
  const w = getNativeWindow();
  if (!w) return false;

  // 1. Native Android Share Intent via FileProvider
  if (typeof w.AndroidFileBridge?.shareFile === 'function') {
    try {
      const base64 = await blobToPureBase64(blob);
      const res = w.AndroidFileBridge.shareFile(base64, safeName, mimeType, title || safeName);
      if (res === 'ok') return true;
    } catch {
      // Fall through
    }
  }

  // 2. Capacitor Filesystem Cache + Share Plugin
  const fs = w.Capacitor?.Plugins?.Filesystem;
  const share = w.Capacitor?.Plugins?.Share;
  if (
    isCapacitorNativeOrigin() &&
    typeof fs?.writeFile === 'function' &&
    typeof fs?.getUri === 'function' &&
    typeof share?.share === 'function'
  ) {
    try {
      const base64 = await blobToPureBase64(blob);
      await fs.writeFile({
        path: safeName,
        data: base64,
        directory: 'CACHE',
        recursive: true,
      });
      const uriRes = await fs.getUri({ path: safeName, directory: 'CACHE' });
      if (uriRes?.uri) {
        await share.share({
          title: title || safeName,
          url: uriRes.uri,
          files: [uriRes.uri],
          dialogTitle: title || safeName,
        });
        return true;
      }
    } catch {
      return false;
    }
  }

  // 3. Web Share API
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], safeName, { type: mimeType });
      await navigator.share({
        title: title || safeName,
        files: [file],
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
