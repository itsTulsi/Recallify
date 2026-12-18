import {
  app,
  BrowserWindow,
  desktopCapturer,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  screen,
  shell,
  Tray,
} from 'electron';
import { fork, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import type { AIAnalysisResult, AIProviderType } from '@recallify/shared';

type CaptureMode = 'full' | 'region' | 'freeform';

interface QueuedDesktopCapture {
  id: string;
  type: 'screenshot';
  title: string;
  source_url: string | null;
  image_base64: string;
  image_mime_type: 'image/png';
  image_hash: string;
  captured_at: string;
}

interface ReadyDesktopCapture extends QueuedDesktopCapture {
  analysis: AIAnalysisResult;
  providerUsed: AIProviderType;
  needsVisualAnalysis: boolean;
}

const SHORTCUTS = {
  full: 'CommandOrControl+Shift+S',
  region: 'CommandOrControl+Shift+A',
  freeform: 'CommandOrControl+Shift+F',
};

const MAX_RECENT_HASHES = 200;
const PREFERRED_PORT = 3415;

let mainWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let serverProcess: ChildProcess | null = null;
let serverUrl = 'http://localhost:3000';
let isQuitting = false;
let captureInProgress = false;
let queueProcessingPromise: Promise<void> | null = null;

function getDataFile(name: string): string {
  return path.join(app.getPath('userData'), name);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, value: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value), 'utf8');
}

function loadEnvFile(envPath: string): Record<string, string> {
  const vars: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return vars;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function sha256Base64(dataUrl: string): string {
  const clean = dataUrl.replace(/^data:[^;]+;base64,/, '');
  return crypto.createHash('sha256').update(clean).digest('hex');
}

function showDesktopNotification(title: string, body: string): void {
  if (!Notification.isSupported()) return;
  const iconPath = resolveAssetPath('icon.png');
  new Notification({
    title,
    body,
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
  }).show();
}

function resolveAssetPath(filename: string): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'app.asar.unpacked', 'assets', filename);
  }
  return path.resolve(__dirname, '..', 'assets', filename);
}

function resolveIconPath(filename: string): string {
  const direct = path.resolve(__dirname, '..', 'assets', filename);
  if (fs.existsSync(direct)) return direct;
  return resolveAssetPath(filename);
}

function resolveStandaloneServer(): string | null {
  const candidates = [
    path.join(process.resourcesPath, 'web-standalone', 'apps', 'web', 'server.js'),
    path.resolve(__dirname, '..', 'resources', 'web-standalone', 'apps', 'web', 'server.js'),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

function checkUrlReady(url: string, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`${url.replace(/\/$/, '')}/api/health`, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve((res.statusCode ?? 500) < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function findAvailablePort(startPort: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => {
      srv.listen(0, '127.0.0.1');
    });
    srv.listen(startPort, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : startPort;
      srv.close(() => resolve(port));
    });
    srv.on('error', (err) => reject(err));
  });
}

async function ensureServerRunning(): Promise<string> {
  if (process.env.RECALLIFY_DESKTOP_URL) {
    return process.env.RECALLIFY_DESKTOP_URL.replace(/\/$/, '');
  }

  const standaloneEntry = resolveStandaloneServer();
  if (!standaloneEntry) {
    // Dev fallback: reuse running localhost:3000 dev server if up
    if (await checkUrlReady('http://localhost:3000')) {
      return 'http://localhost:3000';
    }
    throw new Error(
      'Recallify server not found. Start "npm run dev" on localhost:3000 or run "npm run build --workspace=apps/desktop" first.'
    );
  }

  const port = await findAvailablePort(PREFERRED_PORT);
  const targetUrl = `http://127.0.0.1:${port}`;

  const userEnv = loadEnvFile(getDataFile('.env'));
  const devEnv = !app.isPackaged
    ? loadEnvFile(path.resolve(__dirname, '..', '..', 'web', '.env.local'))
    : {};

  const screenshotDir = path.join(app.getPath('userData'), 'screenshots');
  fs.mkdirSync(screenshotDir, { recursive: true });

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...devEnv,
    ...userEnv,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
    NEXT_PUBLIC_APP_URL: targetUrl,
    SCREENSHOT_STORAGE_DIR: userEnv.SCREENSHOT_STORAGE_DIR || screenshotDir,
  };

  serverProcess = fork(standaloneEntry, [], {
    cwd: path.dirname(standaloneEntry),
    env: childEnv,
    stdio: 'pipe',
  });

  serverProcess.stdout?.on('data', (chunk) => {
    console.log(`[recallify-server] ${String(chunk).trimEnd()}`);
  });
  serverProcess.stderr?.on('data', (chunk) => {
    console.error(`[recallify-server:err] ${String(chunk).trimEnd()}`);
  });

  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (await checkUrlReady(targetUrl, 1000)) {
      return targetUrl;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  throw new Error(`Embedded Recallify server did not become ready on ${targetUrl}`);
}

function drainQueueToRenderer(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const ready = readJsonFile<ReadyDesktopCapture[]>(getDataFile('desktop-ready.json'), []);
  const queue = readJsonFile<QueuedDesktopCapture[]>(getDataFile('desktop-queue.json'), []);

  // Only drain raw unanalyzed queue items if background processor isn't actively handling them
  const itemsToDrain = queueProcessingPromise ? [] : queue;
  if (ready.length === 0 && itemsToDrain.length === 0) return;

  writeJsonFile(getDataFile('desktop-ready.json'), []);
  if (!queueProcessingPromise) {
    writeJsonFile(getDataFile('desktop-queue.json'), []);
  }

  mainWindow.webContents.send('desktop:queue-data', {
    ready,
    items: itemsToDrain,
  });
}

function triggerBackgroundQueueProcessor(): Promise<void> {
  if (queueProcessingPromise) return queueProcessingPromise;

  queueProcessingPromise = (async () => {
    try {
      while (true) {
        const queue = readJsonFile<QueuedDesktopCapture[]>(getDataFile('desktop-queue.json'), []);
        const current = queue[0];
        if (!current) break;

        let analyzedOk = false;
        try {
          const aiSettings = readJsonFile<Record<string, unknown> | undefined>(
            getDataFile('desktop-ai-settings.json'),
            undefined
          );
          const res = await fetch(`${serverUrl}/api/captures/analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'screenshot',
              titleHint: current.title,
              sourceUrl: current.source_url,
              imageBase64: current.image_base64,
              imageMimeType: current.image_mime_type,
              existingNotebooks: ['General', 'Engineering', 'Research', 'Design', 'Productivity'],
              isOnline: true,
              ...(aiSettings ? { aiSettings } : {}),
            }),
          });

          if (res.ok) {
            const data = (await res.json()) as {
              analysis: AIAnalysisResult;
              providerUsed: AIProviderType;
              needsVisualAnalysis: boolean;
            };
            const ready = readJsonFile<ReadyDesktopCapture[]>(getDataFile('desktop-ready.json'), []);
            ready.push({
              ...current,
              analysis: data.analysis,
              providerUsed: data.providerUsed,
              needsVisualAnalysis: data.needsVisualAnalysis,
            });
            writeJsonFile(getDataFile('desktop-ready.json'), ready);
            analyzedOk = true;
            showDesktopNotification('Recallify Memory Saved', data.analysis.title || current.title);
          }
        } catch {
          // Server unreachable -> leave item queued
        }

        if (!analyzedOk) break;

        const latestQueue = readJsonFile<QueuedDesktopCapture[]>(getDataFile('desktop-queue.json'), []);
        writeJsonFile(
          getDataFile('desktop-queue.json'),
          latestQueue.filter((q) => q.id !== current.id)
        );
        drainQueueToRenderer();
      }
    } finally {
      queueProcessingPromise = null;
      drainQueueToRenderer();
    }
  })();

  return queueProcessingPromise;
}

async function enqueueDesktopScreenshot(
  dataUrl: string,
  title: string
): Promise<{ status: 'queued' | 'duplicate' }> {
  const hash = sha256Base64(dataUrl);
  const recent = readJsonFile<string[]>(getDataFile('desktop-hashes.json'), []);
  const queue = readJsonFile<QueuedDesktopCapture[]>(getDataFile('desktop-queue.json'), []);
  const ready = readJsonFile<ReadyDesktopCapture[]>(getDataFile('desktop-ready.json'), []);

  const isDup =
    recent.includes(hash) ||
    queue.some((q) => q.image_hash === hash) ||
    ready.some((r) => r.image_hash === hash);

  if (isDup) {
    showDesktopNotification('Duplicate Screenshot Ignored', 'This exact region was already captured.');
    return { status: 'duplicate' };
  }

  writeJsonFile(getDataFile('desktop-hashes.json'), [...recent, hash].slice(-MAX_RECENT_HASHES));

  const item: QueuedDesktopCapture = {
    id: crypto.randomUUID(),
    type: 'screenshot',
    title,
    source_url: null,
    image_base64: dataUrl,
    image_mime_type: 'image/png',
    image_hash: hash,
    captured_at: new Date().toISOString(),
  };

  queue.push(item);
  writeJsonFile(getDataFile('desktop-queue.json'), queue);

  showDesktopNotification(
    'Screenshot Queued',
    queue.length > 1
      ? `Queued (#${queue.length}) — analyzing with Recallify AI...`
      : 'Analyzing Windows screen capture with Recallify AI...'
  );

  void triggerBackgroundQueueProcessor();
  return { status: 'queued' };
}

function openOverlaySnipper(
  mode: 'region' | 'freeform',
  display: Electron.Display,
  imageDataUrl: string
): Promise<string | null> {
  return new Promise((resolve) => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }

    let settled = false;
    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      ipcMain.removeAllListeners('overlay:complete');
      ipcMain.removeAllListeners('overlay:cancel');
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.close();
      }
      overlayWindow = null;
      resolve(result);
    };

    ipcMain.once('overlay:complete', (_evt, dataUrl: string) => finish(dataUrl));
    ipcMain.once('overlay:cancel', () => finish(null));

    overlayWindow = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      transparent: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      fullscreenable: true,
      backgroundColor: '#0a0c14',
      webPreferences: {
        preload: path.join(__dirname, 'overlay-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.on('closed', () => finish(null));
    overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
    overlayWindow.webContents.once('did-finish-load', () => {
      overlayWindow?.webContents.send('overlay:init', {
        mode,
        imageDataUrl,
        width: display.bounds.width,
        height: display.bounds.height,
        scaleFactor: display.scaleFactor || 1,
      });
      overlayWindow?.focus();
    });
  });
}

async function performScreenCapture(
  mode: CaptureMode,
  triggeredFromUi: boolean
): Promise<{ status: 'queued' | 'duplicate' | 'cancelled' | 'busy' | 'error' }> {
  if (captureInProgress) return { status: 'busy' };
  captureInProgress = true;

  const wasVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
  const wasFocused = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused());
  const shouldHideMain = triggeredFromUi && wasVisible;

  try {
    if (shouldHideMain && mainWindow) {
      mainWindow.hide();
      // Give Windows DWM time to finish fading out the Recallify window
      await new Promise((r) => setTimeout(r, 220));
    }

    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    const thumbSize = {
      width: Math.max(1, Math.round(display.size.width * (display.scaleFactor || 1))),
      height: Math.max(1, Math.round(display.size.height * (display.scaleFactor || 1))),
    };

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: thumbSize,
    });

    const source =
      sources.find((s) => s.display_id === String(display.id)) ?? sources[0];

    if (!source) {
      showDesktopNotification('Screen Capture Failed', 'No active Windows display source was returned.');
      return { status: 'error' };
    }

    const fullDataUrl = source.thumbnail.toDataURL();
    const timestampTitle = `Windows Capture · ${new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;

    if (mode === 'full') {
      return await enqueueDesktopScreenshot(fullDataUrl, timestampTitle);
    }

    const croppedDataUrl = await openOverlaySnipper(mode, display, fullDataUrl);
    if (!croppedDataUrl) {
      return { status: 'cancelled' };
    }

    return await enqueueDesktopScreenshot(croppedDataUrl, timestampTitle);
  } catch (err) {
    console.error('[Recallify Desktop Capture Error]', err);
    showDesktopNotification('Screen Capture Error', 'Could not capture the Windows screen.');
    return { status: 'error' };
  } finally {
    if (shouldHideMain && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      if (wasFocused) mainWindow.focus();
    }
    captureInProgress = false;
  }
}

function showMainWindow(navigatePath?: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(navigatePath);
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.setAlwaysOnTop(true);
  mainWindow.show();
  mainWindow.focus();
  mainWindow.setAlwaysOnTop(false);
  if (navigatePath) {
    void mainWindow.loadURL(`${serverUrl}${navigatePath}`);
  }
}

function createMainWindow(initialPath = '/'): void {
  const iconPath = resolveIconPath('icon.ico');

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    title: 'Recallify — Personal Digital Memory',
    backgroundColor: '#F4F6FA',
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    drainQueueToRenderer();
  });

  void mainWindow.loadURL(`${serverUrl}${initialPath}`);
}

function createTray(): void {
  try {
    const iconPath = resolveIconPath('icon.png');
    tray = new Tray(fs.existsSync(iconPath) ? iconPath : resolveIconPath('icon.ico'));
    tray.setToolTip('Recallify — System-Wide AI Memory');

    const menu = Menu.buildFromTemplate([
      { label: 'Open Recallify', click: () => showMainWindow() },
      { type: 'separator' },
      {
        label: 'Capture Full Screen (Ctrl+Shift+S)',
        click: () => void performScreenCapture('full', false),
      },
      {
        label: 'Crop Region Across Windows (Ctrl+Shift+A)',
        click: () => void performScreenCapture('region', false),
      },
      {
        label: 'Freeform Crop Across Windows (Ctrl+Shift+F)',
        click: () => void performScreenCapture('freeform', false),
      },
      { type: 'separator' },
      { label: 'AI & Sync Settings', click: () => showMainWindow('/settings') },
      {
        label: 'Quit Recallify',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(menu);
    tray.on('double-click', () => showMainWindow());
  } catch (err) {
    console.warn('[Recallify Desktop] Tray unavailable:', err);
  }
}

function registerGlobalShortcuts(): void {
  const registrations: Array<[string, () => void]> = [
    [SHORTCUTS.full, () => void performScreenCapture('full', false)],
    [SHORTCUTS.region, () => void performScreenCapture('region', false)],
    [SHORTCUTS.freeform, () => void performScreenCapture('freeform', false)],
  ];

  for (const [accelerator, handler] of registrations) {
    const ok = globalShortcut.register(accelerator, handler);
    if (!ok) {
      console.warn(`[Recallify Desktop] Global shortcut busy or unavailable: ${accelerator}`);
    }
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.recallify.desktop');

    ipcMain.handle('desktop:capture', (_event, mode: CaptureMode) => {
      return performScreenCapture(mode, true);
    });
    ipcMain.handle('desktop:shortcuts', () => SHORTCUTS);
    ipcMain.on('desktop:drain-queue', () => drainQueueToRenderer());
    ipcMain.on('desktop:ai-settings', (_event, settings: Record<string, unknown>) => {
      writeJsonFile(getDataFile('desktop-ai-settings.json'), settings);
    });

    try {
      serverUrl = await ensureServerRunning();
    } catch (err) {
      console.error(err);
    }

    createTray();
    createMainWindow();
    registerGlobalShortcuts();
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (serverProcess && !serverProcess.killed) {
      serverProcess.kill();
    }
  });
}
