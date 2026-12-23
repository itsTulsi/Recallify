import type { AIAnalysisResult, AIProviderType, CaptureType } from '@recallify/shared';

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
  image_hash?: string | null;
  captured_at: string;
}

export interface ReadyExtensionCapture extends QueuedExtensionCapture {
  analysis: AIAnalysisResult;
  providerUsed: AIProviderType;
  needsVisualAnalysis: boolean;
}

const DEFAULT_CONFIG: ExtensionConfig = {
  appUrl: 'http://localhost:3000',
  accessToken: '',
};

const MAX_RECENT_HASHES = 200;
let queueProcessingPromise: Promise<void> | null = null;

async function getConfig(): Promise<ExtensionConfig> {
  const stored = await chrome.storage.local.get(['recallify_config']);
  return { ...DEFAULT_CONFIG, ...(stored.recallify_config as Partial<ExtensionConfig> | undefined) };
}

async function computeSha256Hex(input: string): Promise<string> {
  const clean = input.replace(/^data:[^;]+;base64,/, '');
  const bytes = new TextEncoder().encode(clean);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function updateBadge(): Promise<void> {
  const stored = await chrome.storage.local.get(['recallify_queue']);
  const queue = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
  if (queue.length > 0) {
    await chrome.action.setBadgeBackgroundColor({ color: '#1a66ff' });
    await chrome.action.setBadgeText({ text: String(queue.length) });
  } else {
    await chrome.action.setBadgeText({ text: '' });
  }
}

async function isDuplicateScreenshot(imageHash: string): Promise<boolean> {
  const stored = await chrome.storage.local.get([
    'recallify_queue',
    'recallify_ready',
    'recallify_recent_hashes',
  ]);
  const queue = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
  const ready = (stored.recallify_ready as ReadyExtensionCapture[] | undefined) ?? [];
  const recent = (stored.recallify_recent_hashes as string[] | undefined) ?? [];

  return (
    queue.some((item) => item.image_hash === imageHash) ||
    ready.some((item) => item.image_hash === imageHash) ||
    recent.includes(imageHash)
  );
}

async function rememberImageHash(imageHash: string): Promise<void> {
  const stored = await chrome.storage.local.get(['recallify_recent_hashes']);
  const recent = (stored.recallify_recent_hashes as string[] | undefined) ?? [];
  if (recent.includes(imageHash)) return;
  const next = [...recent, imageHash].slice(-MAX_RECENT_HASHES);
  await chrome.storage.local.set({ recallify_recent_hashes: next });
}

async function notifyDashboardTabs(appUrl: string): Promise<void> {
  const base = appUrl.replace(/\/$/, '');
  const tabs = await chrome.tabs.query({ url: [`${base}/*`, 'http://localhost:3000/*'] }).catch(() => []);
  for (const tab of tabs) {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, { action: 'NOTIFY_QUEUE_READY' }).catch(() => undefined);
    }
  }
}

async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
  } catch {
    // Restricted URLs (e.g. chrome://) disallow script injection
  }
}

async function sendToTabWithInject<T = unknown>(tabId: number, message: unknown): Promise<T | null> {
  try {
    return (await chrome.tabs.sendMessage(tabId, message)) as T;
  } catch {
    await ensureContentScript(tabId);
    try {
      return (await chrome.tabs.sendMessage(tabId, message)) as T;
    } catch {
      return null;
    }
  }
}

async function showTabToast(tabId: number | undefined, text: string, isError = false): Promise<void> {
  if (!tabId) return;
  await sendToTabWithInject(tabId, { action: 'SHOW_TOAST', text, isError });
}

/**
 * Processes queued captures sequentially (one-by-one) in the background so rapid
 * back-to-back screenshots never race or overload the AI pipeline.
 */
function triggerQueueProcessor(): Promise<void> {
  if (queueProcessingPromise) return queueProcessingPromise;

  queueProcessingPromise = (async () => {
    try {
      while (true) {
        const stored = await chrome.storage.local.get(['recallify_queue']);
        const queue = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
        const current = queue[0];
        if (!current) break;

        const config = await getConfig();
        const baseUrl = config.appUrl.replace(/\/$/, '');
        let processed = false;

        // 1. Authenticated PostgreSQL mode: analyze & store directly on server
        if (config.accessToken) {
          try {
            const res = await fetch(`${baseUrl}/api/captures`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${config.accessToken}`,
              },
              body: JSON.stringify(current),
            });
            if (res.ok) {
              processed = true;
            }
          } catch {
            // Stop loop and retry later when server/network is reachable
          }
        } else {
          // 2. Local Workspace mode: run AI analysis in background and stage ready result
          try {
            const res = await fetch(`${baseUrl}/api/captures/analyze`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: current.type,
                titleHint: current.title,
                textContent: current.raw_content ?? current.extracted_text,
                sourceUrl: current.source_url,
                imageBase64: current.image_base64,
                imageMimeType: current.image_mime_type || 'image/png',
                existingNotebooks: ['General', 'Engineering', 'Research', 'Design'],
                isOnline: true,
              }),
            });

            if (res.ok) {
              const analyzed = (await res.json()) as {
                analysis: AIAnalysisResult;
                providerUsed: AIProviderType;
                needsVisualAnalysis: boolean;
              };
              const readyStored = await chrome.storage.local.get(['recallify_ready']);
              const readyList = (readyStored.recallify_ready as ReadyExtensionCapture[] | undefined) ?? [];
              readyList.push({
                ...current,
                analysis: analyzed.analysis,
                providerUsed: analyzed.providerUsed,
                needsVisualAnalysis: analyzed.needsVisualAnalysis,
              });
              await chrome.storage.local.set({ recallify_ready: readyList });
              processed = true;
            }
          } catch {
            // Server unreachable / offline -> keep in queue for retry
          }
        }

        if (!processed) {
          break;
        }

        // Pop processed head safely (preserving any items appended while processing)
        const latestStored = await chrome.storage.local.get(['recallify_queue']);
        const latestQueue = (latestStored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
        const remaining = latestQueue.filter((item) => item.id !== current.id);
        await chrome.storage.local.set({ recallify_queue: remaining });
        await updateBadge();

        if (!config.accessToken) {
          await notifyDashboardTabs(config.appUrl);
        }
      }
    } finally {
      queueProcessingPromise = null;
      await updateBadge();
    }
  })();

  return queueProcessingPromise;
}

async function decodeImageBitmap(dataUrl: string): Promise<ImageBitmap> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return createImageBitmap(blob);
}

async function canvasToPngDataUrl(canvas: OffscreenCanvas): Promise<string> {
  const outBlob = await canvas.convertToBlob({ type: 'image/png' });
  const bytes = new Uint8Array(await outBlob.arrayBuffer());
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function cropDataUrl(
  dataUrl: string,
  rect: { x: number; y: number; width: number; height: number; devicePixelRatio: number }
): Promise<string> {
  const bitmap = await decodeImageBitmap(dataUrl);
  const sx = Math.max(0, Math.round(rect.x * rect.devicePixelRatio));
  const sy = Math.max(0, Math.round(rect.y * rect.devicePixelRatio));
  const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(rect.width * rect.devicePixelRatio)));
  const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(rect.height * rect.devicePixelRatio)));

  const canvas = new OffscreenCanvas(sw, sh);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvasToPngDataUrl(canvas);
}

async function cropFreeformDataUrl(
  dataUrl: string,
  selection: {
    points: Array<{ x: number; y: number }>;
    bbox: { x: number; y: number; width: number; height: number };
    devicePixelRatio: number;
  }
): Promise<string> {
  const bitmap = await decodeImageBitmap(dataUrl);
  const dpr = selection.devicePixelRatio || 1;
  const sx = Math.max(0, Math.round(selection.bbox.x * dpr));
  const sy = Math.max(0, Math.round(selection.bbox.y * dpr));
  const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(selection.bbox.width * dpr)));
  const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(selection.bbox.height * dpr)));

  const canvas = new OffscreenCanvas(sw, sh);
  const ctx = canvas.getContext('2d');
  if (!ctx || selection.points.length < 3) return dataUrl;

  ctx.save();
  ctx.beginPath();
  selection.points.forEach((pt, idx) => {
    const px = pt.x * dpr - sx;
    const py = pt.y * dpr - sy;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  // Explicitly join ending point back to starting point
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  ctx.restore();

  return canvasToPngDataUrl(canvas);
}

async function submitCapture(
  payload: Omit<QueuedExtensionCapture, 'id' | 'captured_at' | 'image_hash'>,
  tabId?: number
): Promise<{ status: 'queued' | 'duplicate'; queueLength: number }> {
  let imageHash: string | null = null;
  if (payload.image_base64) {
    imageHash = await computeSha256Hex(payload.image_base64);
    if (await isDuplicateScreenshot(imageHash)) {
      const stored = await chrome.storage.local.get(['recallify_queue']);
      const q = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
      await showTabToast(tabId, 'Duplicate screenshot ignored — already captured.');
      return { status: 'duplicate', queueLength: q.length };
    }
    await rememberImageHash(imageHash);
  }

  const item: QueuedExtensionCapture = {
    ...payload,
    id: crypto.randomUUID(),
    image_hash: imageHash,
    captured_at: new Date().toISOString(),
  };

  const stored = await chrome.storage.local.get(['recallify_queue']);
  const queue = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
  queue.push(item);
  await chrome.storage.local.set({ recallify_queue: queue });
  await updateBadge();

  await showTabToast(
    tabId,
    queue.length > 1
      ? `Queued (#${queue.length}) — processing screenshots one by one with AI...`
      : 'Screenshot queued — analyzing with Recallify AI in background...'
  );

  // Kick off sequential background worker without blocking capture response
  void triggerQueueProcessor();

  return { status: 'queued', queueLength: queue.length };
}

const lastShortcutByTab = new Map<number, { source: 'command' | 'keydown'; at: number }>();

async function captureActiveTabScreenshot(
  tab: chrome.tabs.Tab,
  shortcutSource?: 'command' | 'keydown'
): Promise<{
  status: 'queued' | 'duplicate' | 'error';
  queueLength?: number;
}> {
  if (!tab.id) return { status: 'error' };

  if (shortcutSource) {
    const prev = lastShortcutByTab.get(tab.id);
    const now = Date.now();
    // Deduplicate only when both Chrome command and content keydown fire for one keypress
    if (prev && prev.source !== shortcutSource && now - prev.at < 500) {
      return { status: 'duplicate' };
    }
    lastShortcutByTab.set(tab.id, { source: shortcutSource, at: now });
  }

  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    return submitCapture(
      {
        type: 'screenshot',
        title: tab.title || undefined,
        source_url: tab.url || null,
        image_base64: dataUrl,
        image_mime_type: 'image/png',
      },
      tab.id
    );
  } catch {
    await showTabToast(tab.id, 'Cannot capture screenshot on this restricted browser page.', true);
    return { status: 'error' };
  }
}

async function runRegionCapture(tab: chrome.tabs.Tab): Promise<{
  status?: 'queued' | 'duplicate' | 'error';
  queueLength?: number;
  cancelled?: boolean;
}> {
  if (!tab.id) return { status: 'error' };
  const resp = await sendToTabWithInject<{
    rect: { x: number; y: number; width: number; height: number; devicePixelRatio: number } | null;
  }>(tab.id, { action: 'SELECT_REGION' });
  if (!resp?.rect) return { cancelled: true };

  try {
    const fullDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    const cropped = await cropDataUrl(fullDataUrl, resp.rect);
    return submitCapture(
      {
        type: 'screenshot',
        title: tab.title || undefined,
        source_url: tab.url || null,
        image_base64: cropped,
        image_mime_type: 'image/png',
      },
      tab.id
    );
  } catch {
    await showTabToast(tab.id, 'Failed to capture cropped region.', true);
    return { status: 'error' };
  }
}

async function runFreeformCapture(tab: chrome.tabs.Tab): Promise<{
  status?: 'queued' | 'duplicate' | 'error';
  queueLength?: number;
  cancelled?: boolean;
}> {
  if (!tab.id) return { status: 'error' };
  const resp = await sendToTabWithInject<{
    selection: {
      points: Array<{ x: number; y: number }>;
      bbox: { x: number; y: number; width: number; height: number };
      devicePixelRatio: number;
    } | null;
  }>(tab.id, { action: 'SELECT_FREEFORM' });
  if (!resp?.selection) return { cancelled: true };

  try {
    const fullDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    const cropped = await cropFreeformDataUrl(fullDataUrl, resp.selection);
    return submitCapture(
      {
        type: 'screenshot',
        title: tab.title || undefined,
        source_url: tab.url || null,
        image_base64: cropped,
        image_mime_type: 'image/png',
      },
      tab.id
    );
  } catch {
    await showTabToast(tab.id, 'Failed to capture freeform region.', true);
    return { status: 'error' };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'recallify-save-highlight',
      title: 'Save highlight to Recallify',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'recallify-save-screenshot',
      title: 'Capture visible screenshot to Recallify',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'recallify-crop-region',
      title: 'Crop region to Recallify',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'recallify-save-page',
      title: 'Save webpage to Recallify',
      contexts: ['page'],
    });
  });
  chrome.alarms.create('recallify_queue_retry', { periodInMinutes: 1 });
  void updateBadge();
});

chrome.runtime.onStartup.addListener(() => {
  void updateBadge();
  void triggerQueueProcessor();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'recallify_queue_retry') {
    void triggerQueueProcessor();
  }
});

async function saveSelectedHighlightFromTab(tab: chrome.tabs.Tab): Promise<{
  status: 'queued' | 'empty' | 'error';
  queueLength?: number;
}> {
  if (!tab.id) return { status: 'error' };
  const selection = await sendToTabWithInject<{ text?: string; title?: string; url?: string }>(
    tab.id,
    { action: 'GET_SELECTION' }
  );
  const text = selection?.text?.trim() || '';
  if (!text) {
    await showTabToast(tab.id, 'Highlight some text on the page first.', true);
    return { status: 'empty' };
  }
  const result = await submitCapture(
    {
      type: 'highlight',
      title: selection?.title || tab.title || undefined,
      raw_content: text,
      source_url: selection?.url || tab.url || null,
    },
    tab.id
  );
  return { status: result.status === 'duplicate' ? 'queued' : result.status, queueLength: result.queueLength };
}

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) return;
  if (command === 'capture-screenshot') {
    await captureActiveTabScreenshot(tab, 'command');
  } else if (command === 'save-highlight') {
    await saveSelectedHighlightFromTab(tab);
  }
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
    const page = await sendToTabWithInject<{
      title: string;
      text: string;
      url: string;
    }>(tab.id, { action: 'EXTRACT_PAGE' });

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
    await captureActiveTabScreenshot(tab);
    return;
  }

  if (info.menuItemId === 'recallify-crop-region') {
    await runRegionCapture(tab);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'SAVE_HIGHLIGHT_FROM_TAB') {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(async ([tab]) => {
      if (!tab) return sendResponse({ status: 'error' });
      sendResponse(await saveSelectedHighlightFromTab(tab));
    });
    return true;
  }
  if (message.action === 'CAPTURE_FROM_POPUP') {
    submitCapture(message.payload, message.tabId).then(sendResponse);
    return true;
  }

  if (message.action === 'CAPTURE_VISIBLE_SCREENSHOT') {
    (async () => {
      const tab = sender.tab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
      if (!tab?.id) return sendResponse({ status: 'error' });
      const result = await captureActiveTabScreenshot(
        tab,
        message.source === 'keydown' ? 'keydown' : undefined
      );
      sendResponse(result);
    })();
    return true;
  }

  if (message.action === 'START_REGION_CAPTURE' || message.action === 'START_FREEFORM_CAPTURE') {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([tab]) => {
      sendResponse({ started: Boolean(tab?.id) });
      if (tab?.id) {
        if (message.action === 'START_FREEFORM_CAPTURE') {
          void runFreeformCapture(tab);
        } else {
          void runRegionCapture(tab);
        }
      }
    });
    return true;
  }

  if (message.action === 'CAPTURE_REGION_SCREENSHOT') {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(async ([tab]) => {
      if (!tab?.id) return sendResponse({ status: 'error' });
      sendResponse(await runRegionCapture(tab));
    });
    return true;
  }

  if (message.action === 'GET_STATUS') {
    chrome.storage.local.get(['recallify_queue', 'recallify_ready'], (stored) => {
      const q = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
      const r = (stored.recallify_ready as ReadyExtensionCapture[] | undefined) ?? [];
      sendResponse({ queueLength: q.length, readyLength: r.length });
    });
    return true;
  }

  if (message.action === 'DRAIN_ALL') {
    chrome.storage.local.get(['recallify_queue', 'recallify_ready'], async (stored) => {
      const ready = (stored.recallify_ready as ReadyExtensionCapture[] | undefined) ?? [];
      const queue = (stored.recallify_queue as QueuedExtensionCapture[] | undefined) ?? [];
      // Only drain unanalyzed queue items if processor is not actively running
      const itemsToDrain = queueProcessingPromise ? [] : queue;
      await chrome.storage.local.set({
        recallify_ready: [],
        ...(queueProcessingPromise ? {} : { recallify_queue: [] }),
      });
      await updateBadge();
      sendResponse({ ready, queue: itemsToDrain });
    });
    return true;
  }

  return false;
});
