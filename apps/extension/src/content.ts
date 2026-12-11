import { Readability } from '@mozilla/readability';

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
    background: isError ? '#7f1d1d' : '#1e1b4b',
    color: '#f8fafc',
    border: isError ? '1px solid #ef4444' : '1px solid #6366f1',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: '13px',
    fontWeight: '500',
    boxShadow: '0 10px 25px rgba(0,0,0,0.35)',
  });
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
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
      border: '2px solid #818cf8',
      background: 'rgba(99, 102, 241, 0.15)',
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
        resolve({ x, y, width, height, devicePixelRatio: window.devicePixelRatio || 1 });
      }
    });

    window.addEventListener('keydown', onKeyDown);
  });
}

// Bridge queued local captures to the Recallify web app when visiting localhost/app
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (event.data?.type === 'RECALLIFY_PULL_EXTENSION_QUEUE') {
    chrome.runtime.sendMessage({ action: 'DRAIN_QUEUE' }, (resp) => {
      window.postMessage(
        { type: 'RECALLIFY_EXTENSION_QUEUE_DATA', items: resp?.items ?? [] },
        '*'
      );
    });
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

  if (message.action === 'SELECT_REGION') {
    startRegionSelector().then((rect) => sendResponse({ rect }));
    return true;
  }

  return false;
});
