import type { CaptureType } from '@recallify/shared';

interface ExtensionConfig {
  appUrl: string;
  accessToken: string;
}

export interface QueuedExtensionCapture {
  id: string;
  type: CaptureType;
  title?: string;
  raw_content?: string | null;
  extracted_text?: string | null;
  source_url?: string | null;
  image_base64?: string | null;
  image_mime_type?: string;
  captured_at: string;
}

const DEFAULT_CONFIG: ExtensionConfig = {
  appUrl: 'http://localhost:3000',
  accessToken: '',
};

async function getConfig(): Promise<ExtensionConfig> {
  const stored = await chrome.storage.local.get(['recallify_config']);
  return { ...DEFAULT_CONFIG, ...(stored.recallify_config as Partial<ExtensionConfig> | undefined) };
}

async function enqueueCapture(item: QueuedExtensionCapture): Promise<void> {
  const stored = await chrome.storage.local.get(['recallify_queue']);
  const queue = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
  queue.push(item);
  await chrome.storage.local.set({ recallify_queue: queue });
}

async function cropDataUrl(
  dataUrl: string,
  rect: { x: number; y: number; width: number; height: number; devicePixelRatio: number }
): Promise<string> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);

  const sx = Math.max(0, Math.round(rect.x * rect.devicePixelRatio));
  const sy = Math.max(0, Math.round(rect.y * rect.devicePixelRatio));
  const sw = Math.min(bitmap.width - sx, Math.round(rect.width * rect.devicePixelRatio));
  const sh = Math.min(bitmap.height - sy, Math.round(rect.height * rect.devicePixelRatio));

  const canvas = new OffscreenCanvas(Math.max(1, sw), Math.max(1, sh));
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  const outBlob = await canvas.convertToBlob({ type: 'image/png' });
  const buf = await outBlob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function submitCapture(
  payload: Omit<QueuedExtensionCapture, 'id' | 'captured_at'>,
  tabId?: number
): Promise<{ status: 'synced' | 'queued' }> {
  const item: QueuedExtensionCapture = {
    ...payload,
    id: crypto.randomUUID(),
    captured_at: new Date().toISOString(),
  };

  const config = await getConfig();

  if (config.accessToken) {
    try {
      const res = await fetch(`${config.appUrl.replace(/\/$/, '')}/api/captures`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.accessToken}`,
        },
        body: JSON.stringify(item),
      });

      if (res.ok) {
        if (tabId) {
          chrome.tabs.sendMessage(tabId, {
            action: 'SHOW_TOAST',
            text: 'Saved & analyzed in Recallify!',
          }).catch(() => undefined);
        }
        return { status: 'synced' };
      }
    } catch {
      // Fall through to queue
    }
  }

  await enqueueCapture(item);
  if (tabId) {
    chrome.tabs.sendMessage(tabId, {
      action: 'SHOW_TOAST',
      text: 'Saved to Recallify queue (open dashboard to sync/analyze).',
    }).catch(() => undefined);
  }
  return { status: 'queued' };
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'recallify-save-highlight',
    title: 'Save highlight to Recallify',
    contexts: ['selection'],
  });
  chrome.contextMenus.create({
    id: 'recallify-save-page',
    title: 'Save webpage to Recallify',
    contexts: ['page'],
  });
  chrome.contextMenus.create({
    id: 'recallify-save-screenshot',
    title: 'Capture visible screenshot to Recallify',
    contexts: ['page'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === 'recallify-save-highlight' && info.selectionText) {
    await submitCapture(
      {
        type: 'highlight',
        title: tab.title || undefined,
        raw_content: info.selectionText,
        source_url: info.pageUrl || tab.url || null,
      },
      tab.id
    );
    return;
  }

  if (info.menuItemId === 'recallify-save-page') {
    const page = (await chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_PAGE' }).catch(() => null)) as {
      title: string;
      text: string;
      url: string;
    } | null;

    await submitCapture(
      {
        type: 'webpage',
        title: page?.title || tab.title || undefined,
        raw_content: page?.text || null,
        source_url: page?.url || tab.url || null,
      },
      tab.id
    );
    return;
  }

  if (info.menuItemId === 'recallify-save-screenshot') {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    await submitCapture(
      {
        type: 'screenshot',
        title: tab.title || undefined,
        source_url: tab.url || null,
        image_base64: dataUrl,
        image_mime_type: 'image/png',
      },
      tab.id
    );
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'CAPTURE_FROM_POPUP') {
    submitCapture(message.payload, message.tabId).then(sendResponse);
    return true;
  }

  if (message.action === 'CAPTURE_VISIBLE_SCREENSHOT') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return sendResponse({ error: 'No active tab' });
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      const result = await submitCapture(
        {
          type: 'screenshot',
          title: tab.title || undefined,
          source_url: tab.url || null,
          image_base64: dataUrl,
          image_mime_type: 'image/png',
        },
        tab.id
      );
      sendResponse(result);
    });
    return true;
  }

  if (message.action === 'CAPTURE_REGION_SCREENSHOT') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return sendResponse({ error: 'No active tab' });
      const resp = (await chrome.tabs.sendMessage(tab.id, { action: 'SELECT_REGION' }).catch(() => null)) as {
        rect: { x: number; y: number; width: number; height: number; devicePixelRatio: number } | null;
      } | null;
      if (!resp?.rect) return sendResponse({ cancelled: true });

      const fullDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      const cropped = await cropDataUrl(fullDataUrl, resp.rect);
      const result = await submitCapture(
        {
          type: 'screenshot',
          title: tab.title || undefined,
          source_url: tab.url || null,
          image_base64: cropped,
          image_mime_type: 'image/png',
        },
        tab.id
      );
      sendResponse(result);
    });
    return true;
  }

  if (message.action === 'DRAIN_QUEUE') {
    chrome.storage.local.get(['recallify_queue'], async (stored) => {
      const items = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
      await chrome.storage.local.set({ recallify_queue: [] });
      sendResponse({ items });
    });
    return true;
  }

  return false;
});
