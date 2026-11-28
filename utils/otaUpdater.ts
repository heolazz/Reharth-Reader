import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

const OTA_VERSION_URL =
  'https://github.com/heolazz/Reharth-Reader/releases/download/ota-latest/version.json';

interface RemoteOtaManifest {
  version: string;
  url: string;
}

export interface OtaUpdateInfo {
  bundleId: string;
  version: string;
}

/**
 * Checks for self-hosted OTA web bundle updates on native platforms.
 * Stages the update for next launch and notifies the UI so the user can apply immediately.
 */
export async function initOtaUpdater(
  onUpdateReady?: (info: OtaUpdateInfo) => void
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await CapacitorUpdater.notifyAppReady();

    const response = await CapacitorHttp.get({
      url: `${OTA_VERSION_URL}?t=${Date.now()}`,
      connectTimeout: 15000,
      readTimeout: 15000,
    });

    if (response.status !== 200 || !response.data) return;

    const manifest: RemoteOtaManifest =
      typeof response.data === 'string'
        ? JSON.parse(response.data)
        : response.data;

    if (!manifest?.version || !manifest?.url) return;

    const current = await CapacitorUpdater.current();
    const builtinVersion = import.meta.env.VITE_OTA_VERSION || '';
    const activeVersion =
      current.bundle.version === 'builtin'
        ? builtinVersion
        : current.bundle.version;

    if (manifest.version === activeVersion) return;

    const bundle = await CapacitorUpdater.download({
      url: manifest.url,
      version: manifest.version,
    });

    await CapacitorUpdater.next({ id: bundle.id });
    onUpdateReady?.({ bundleId: bundle.id, version: manifest.version });
  } catch (err) {
    console.warn('OTA update check skipped:', err);
  }
}

/**
 * Immediately activates the downloaded OTA bundle and reloads the WebView.
 */
export async function applyOtaUpdate(bundleId: string): Promise<void> {
  await CapacitorUpdater.set({ id: bundleId });
}
