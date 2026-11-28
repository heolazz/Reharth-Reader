import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

const OTA_RELEASE_API =
  'https://api.github.com/repos/heolazz/Reharth-Reader/releases/tags/ota-latest';

export interface OtaUpdateInfo {
  bundleId: string;
  version: string;
}

export interface OtaCheckResult {
  status: 'web' | 'up-to-date' | 'update-ready' | 'error';
  currentVersion: string;
  remoteVersion?: string;
  bundleId?: string;
  error?: string;
}

let otaListenerRegistered = false;
let checkInFlight: Promise<OtaCheckResult> | null = null;

/**
 * Checks GitHub Release `ota-latest` for a newer web bundle and downloads it.
 */
export async function checkOtaUpdate(
  onUpdateReady?: (info: OtaUpdateInfo) => void
): Promise<OtaCheckResult> {
  if (!Capacitor.isNativePlatform()) {
    return { status: 'web', currentVersion: 'web' };
  }

  if (checkInFlight) return checkInFlight;

  checkInFlight = (async (): Promise<OtaCheckResult> => {
    const current = await CapacitorUpdater.current();
    const builtinVersion = import.meta.env.VITE_OTA_VERSION || 'builtin';
    const activeVersion =
      current.bundle.version === 'builtin'
        ? builtinVersion
        : current.bundle.version;

    try {
      const res = await fetch(`${OTA_RELEASE_API}?t=${Date.now()}`, {
        headers: { Accept: 'application/vnd.github+json' },
      });

      if (!res.ok) {
        return {
          status: 'error',
          currentVersion: activeVersion,
          error: `HTTP ${res.status}`,
        };
      }

      const release = await res.json();
      const rawBody: string = release?.body?.trim() || '';
      let remoteVersion: string | undefined = rawBody || undefined;
      let checksum: string | undefined;

      if (rawBody.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawBody);
          remoteVersion = parsed.version;
          checksum = parsed.checksum;
        } catch {
          // Keep rawBody fallback
        }
      }

      const zipAsset = Array.isArray(release?.assets)
        ? release.assets.find((a: any) => a?.name === 'dist.zip')
        : null;
      const downloadUrl: string | undefined = zipAsset?.browser_download_url;
      if (!checksum && typeof zipAsset?.digest === 'string') {
        checksum = zipAsset.digest.replace(/^sha256:/i, '');
      }

      if (!remoteVersion || !downloadUrl || !checksum) {
        return {
          status: 'error',
          currentVersion: activeVersion,
          error: 'Release asset or checksum missing',
        };
      }

      if (remoteVersion === activeVersion) {
        return {
          status: 'up-to-date',
          currentVersion: activeVersion,
          remoteVersion,
        };
      }

      const bundle = await CapacitorUpdater.download({
        url: downloadUrl,
        version: remoteVersion,
        checksum,
      });

      await CapacitorUpdater.next({ id: bundle.id });
      const info = { bundleId: bundle.id, version: remoteVersion };
      onUpdateReady?.(info);

      return {
        status: 'update-ready',
        currentVersion: activeVersion,
        remoteVersion,
        bundleId: bundle.id,
      };
    } catch (err: any) {
      return {
        status: 'error',
        currentVersion: activeVersion,
        error: err?.message || 'Network error',
      };
    } finally {
      checkInFlight = null;
    }
  })();

  return checkInFlight;
}

/**
 * Initializes OTA updater on startup and re-checks when app returns to foreground.
 */
export async function initOtaUpdater(
  onUpdateReady?: (info: OtaUpdateInfo) => void
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await CapacitorUpdater.notifyAppReady();
  } catch (err) {
    console.warn('notifyAppReady failed:', err);
  }

  if (!otaListenerRegistered) {
    otaListenerRegistered = true;
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void checkOtaUpdate(onUpdateReady);
      }
    });
  }

  await checkOtaUpdate(onUpdateReady);
}

/**
 * Immediately activates the downloaded OTA bundle and reloads the WebView.
 */
export async function applyOtaUpdate(bundleId: string): Promise<void> {
  await CapacitorUpdater.set({ id: bundleId });
}
