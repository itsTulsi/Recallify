import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopCaptureApi {
  isDesktop: boolean;
  platform: string;
  captureScreen: (mode: 'full' | 'region' | 'freeform') => Promise<{ status: string }>;
  getShortcuts: () => Promise<{ full: string; region: string; freeform: string }>;
}

function syncClientAISettings() {
  try {
    const raw = window.localStorage.getItem('recallify_ai_settings_v1');
    if (raw) {
      ipcRenderer.send('desktop:ai-settings', JSON.parse(raw) as Record<string, unknown>);
    }
  } catch {
    // Ignore unreadable localStorage
  }
}

const api: DesktopCaptureApi = {
  isDesktop: true,
  platform: process.platform,
  captureScreen: (mode) => {
    syncClientAISettings();
    return ipcRenderer.invoke('desktop:capture', mode);
  },
  getShortcuts: () => ipcRenderer.invoke('desktop:shortcuts'),
};

contextBridge.exposeInMainWorld('recallifyDesktop', api);

window.addEventListener('DOMContentLoaded', syncClientAISettings);
window.addEventListener('storage', (e) => {
  if (e.key === 'recallify_ai_settings_v1') syncClientAISettings();
});

ipcRenderer.on(
  'desktop:queue-data',
  (_event, payload: { ready?: unknown[]; items?: unknown[] }) => {
    window.postMessage(
      {
        type: 'RECALLIFY_EXTENSION_QUEUE_DATA',
        ready: payload.ready ?? [],
        items: payload.items ?? [],
      },
      '*'
    );
  }
);

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (event.data?.type === 'RECALLIFY_PULL_EXTENSION_QUEUE') {
    syncClientAISettings();
    ipcRenderer.send('desktop:drain-queue');
  }
});
