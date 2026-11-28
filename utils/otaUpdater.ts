import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

const OTA_VERSION_URL =
  'https://github.com/heolazz/Reharth-Reader/releases/download/ota-latest/version.json';

interface RemoteOtaManifest {
  version: string;
  url: string;
}

/**
 * Checks for self-hosted OTA web bundle updates on native platforms.
 * Fails silently when offline so the app continues using the local bundle.
 */
export async function initOtaUpdater(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await CapacitorUpdater.notifyAppReady();

    const response = await CapacitorHttp.get({
      url: `${OTA_VERSION_URL}?t=${Date.now()}`,
      connectTimeout: 5000,
      readTimeout: 5000,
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
  } catch {
    // Offline or no OTA release yet; keep running local bundle silently.
  }
}
