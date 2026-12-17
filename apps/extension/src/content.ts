import { Readability } from '@mozilla/readability';

declare global {
  interface Window {
    __recallifyContentLoaded?: boolean;
  }
}

function waitForRepaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 25)));
  });
}

function showToast(message: string, isError = false) {
  const existing = document.getElementById('recallify-toast');
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.id = 'recallify-toast';
  el.textContent = message;
  Object.assign(el.style, {
    position: 'fixed',
    bottom: '20px',
    right: '20px',
    zIndex: '2147483647',
    padding: '10px 16px',
    borderRadius: '10px',
    background: isError ? '#7f1d1d' : '#0f172a',
    color: '#f8fafc',
    border: isError ? '1px solid #ef4444' : '1px solid #1a66ff',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: '13px',
    fontWeight: '500',
    boxShadow: '0 10px 25px rgba(0,0,0,0.3)',
  });
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function extractReadablePage() {
  try {
    const docClone = document.cloneNode(true) as Document;
    const article = new Readability(docClone).parse();
    return {
      title: article?.title || document.title || location.href,
      text: (article?.textContent || document.body.innerText || '').trim(),
      url: location.href,
    };
  } catch {
    return {
      title: document.title || location.href,
      text: (document.body.innerText || '').trim(),
      url: location.href,
    };
  }
}

function startRegionSelector(): Promise<{
  x: number;
  y: number;
  width: number;
  height: number;
  devicePixelRatio: number;
} | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483646',
      background: 'rgba(10, 12, 20, 0.35)',
      cursor: 'crosshair',
    });

    const box = document.createElement('div');
    Object.assign(box.style, {
      position: 'fixed',
      border: '2px solid #1a66ff',
      background: 'rgba(26, 102, 255, 0.15)',
      display: 'none',
      pointerEvents: 'none',
    });
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    let startX = 0;
    let startY = 0;
    let dragging = false;

    const cleanup = () => {
      overlay.remove();
      window.removeEventListener('keydown', onKeyDown);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cleanup();
        resolve(null);
      }
    };

    overlay.addEventListener('mousedown', (e) => {
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      box.style.left = `${startX}px`;
      box.style.top = `${startY}px`;
      box.style.width = '0px';
      box.style.height = '0px';
      box.style.display = 'block';
    });

    overlay.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
      box.style.width = `${w}px`;
      box.style.height = `${h}px`;
    });

    overlay.addEventListener('mouseup', (e) => {
      if (!dragging) return;
      dragging = false;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const width = Math.abs(e.clientX - startX);
      const height = Math.abs(e.clientY - startY);
      cleanup();
      if (width < 12 || height < 12) {
        resolve(null);
      } else {
        waitForRepaint().then(() =>
          resolve({ x, y, width, height, devicePixelRatio: window.devicePixelRatio || 1 })
        );
      }
    });

    window.addEventListener('keydown', onKeyDown);
  });
}

interface FreeformPoint {
  x: number;
  y: number;
}

function startFreeformSelector(): Promise<{
  points: FreeformPoint[];
  bbox: { x: number; y: number; width: number; height: number };
  devicePixelRatio: number;
} | null> {
  return new Promise((resolve) => {
    const dpr = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    Object.assign(canvas.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      zIndex: '2147483646',
      cursor: 'crosshair',
      touchAction: 'none',
    });

    const hint = document.createElement('div');
    hint.textContent = 'Draw freeform shape around the area to capture · Release to crop · Esc to cancel';
    Object.assign(hint.style, {
      position: 'fixed',
      top: '16px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '2147483647',
      padding: '8px 14px',
      borderRadius: '999px',
      background: 'rgba(15, 23, 42, 0.92)',
      color: '#f8fafc',
      border: '1px solid rgba(47, 111, 235, 0.65)',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: '12px',
      fontWeight: '500',
      pointerEvents: 'none',
      boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
    });

    document.body.appendChild(canvas);
    document.body.appendChild(hint);

    const ctx = canvas.getContext('2d');
    const points: FreeformPoint[] = [];
    let drawing = false;

    const renderOverlay = () => {
      if (!ctx) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Darken backdrop outside the drawn freeform shape
      ctx.fillStyle = 'rgba(10, 12, 20, 0.42)';
      ctx.fillRect(0, 0, width, height);

      if (points.length >= 2) {
        // Punch out closed shape so selected content stays crisp & bright
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.moveTo(points[0]!.x, points[0]!.y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i]!.x, points[i]!.y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Subtle blue tint inside selection
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(points[0]!.x, points[0]!.y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i]!.x, points[i]!.y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(47, 111, 235, 0.1)';
        ctx.fill();
        ctx.restore();

        // Drawn stroke
        ctx.beginPath();
        ctx.moveTo(points[0]!.x, points[0]!.y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i]!.x, points[i]!.y);
        }
        ctx.strokeStyle = '#2F6FEB';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Dashed connector joining ending point back to starting point
        const last = points[points.length - 1]!;
        const first = points[0]!;
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(first.x, first.y);
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        // Start point dot indicator
        ctx.beginPath();
        ctx.arc(first.x, first.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#2F6FEB';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    };

    renderOverlay();

    const cleanup = () => {
      canvas.remove();
      hint.remove();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mouseup', onMouseUp);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cleanup();
        resolve(null);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      drawing = true;
      points.length = 0;
      points.push({ x: e.clientX, y: e.clientY });
      renderOverlay();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!drawing) return;
      const last = points[points.length - 1];
      if (!last || Math.hypot(e.clientX - last.x, e.clientY - last.y) >= 2) {
        points.push({ x: e.clientX, y: e.clientY });
        renderOverlay();
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (!drawing) return;
      drawing = false;
      const last = points[points.length - 1];
      if (!last || last.x !== e.clientX || last.y !== e.clientY) {
        points.push({ x: e.clientX, y: e.clientY });
      }
      cleanup();

      if (points.length < 3) {
        resolve(null);
        return;
      }

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }

      const bboxW = maxX - minX;
      const bboxH = maxY - minY;
      if (bboxW < 12 || bboxH < 12) {
        resolve(null);
        return;
      }

      waitForRepaint().then(() =>
        resolve({
          points,
          bbox: { x: minX, y: minY, width: bboxW, height: bboxH },
          devicePixelRatio: dpr,
        })
      );
    };

    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
  });
}

function drainAndPostToWebApp() {
  chrome.runtime.sendMessage({ action: 'DRAIN_ALL' }, (resp) => {
    if (!resp) return;
    const ready = Array.isArray(resp.ready) ? resp.ready : [];
    const queue = Array.isArray(resp.queue) ? resp.queue : [];
    if (ready.length === 0 && queue.length === 0) return;

    window.postMessage(
      {
        type: 'RECALLIFY_EXTENSION_QUEUE_DATA',
        ready,
        items: queue,
      },
      '*'
    );
  });
}

if (!window.__recallifyContentLoaded) {
  window.__recallifyContentLoaded = true;

  // Fallback global shortcut listener so Ctrl+Shift+S / Alt+Shift+S work reliably on any webpage
  window.addEventListener(
    'keydown',
    (e) => {
      const key = e.key.toLowerCase();
      if (key === 's' && e.shiftKey && (e.ctrlKey || e.metaKey || e.altKey)) {
        e.preventDefault();
        e.stopPropagation();
        chrome.runtime.sendMessage({ action: 'CAPTURE_VISIBLE_SCREENSHOT', source: 'keydown' });
      }
    },
    true
  );

  // Bridge queued/analyzed captures to the Recallify web app
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.data?.type === 'RECALLIFY_PULL_EXTENSION_QUEUE') {
      drainAndPostToWebApp();
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === 'EXTRACT_PAGE') {
      sendResponse(extractReadablePage());
      return false;
    }

    if (message.action === 'GET_SELECTION') {
      sendResponse({
        text: window.getSelection()?.toString().trim() || '',
        title: document.title || location.href,
        url: location.href,
      });
      return false;
    }

    if (message.action === 'SHOW_TOAST') {
      showToast(message.text, Boolean(message.isError));
      return false;
    }

    if (message.action === 'NOTIFY_QUEUE_READY') {
      drainAndPostToWebApp();
      return false;
    }

    if (message.action === 'SELECT_REGION') {
      startRegionSelector().then((rect) => sendResponse({ rect }));
      return true;
    }

    if (message.action === 'SELECT_FREEFORM') {
      startFreeformSelector().then((selection) => sendResponse({ selection }));
      return true;
    }

    return false;
  });
}
