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

async function showTabToast(tabId: number | undefined, text: string, isError = false): Promise<void> {
  if (!tabId) return;
  await chrome.tabs.sendMessage(tabId, { action: 'SHOW_TOAST', text, isError }).catch(() => undefined);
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

async function captureActiveTabScreenshot(tab: chrome.tabs.Tab): Promise<{
  status: 'queued' | 'duplicate' | 'error';
  queueLength?: number;
}> {
  if (!tab.id) return { status: 'error' };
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

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'capture-screenshot') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      await captureActiveTabScreenshot(tab);
    }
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
    await captureActiveTabScreenshot(tab);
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
      if (!tab?.id) return sendResponse({ status: 'error' });
      const result = await captureActiveTabScreenshot(tab);
      sendResponse(result);
    });
    return true;
  }

  if (message.action === 'CAPTURE_REGION_SCREENSHOT') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return sendResponse({ status: 'error' });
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
