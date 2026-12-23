const SHARE_DB = 'recallify_share_handoff';
const SHARE_STORE = 'pending_shares';

function openShareDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SHARE_STORE)) {
        req.result.createObjectStore(SHARE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveSharePayload(payload) {
  const db = await openShareDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARE_STORE, 'readwrite');
    tx.objectStore(SHARE_STORE).put(payload, 'latest');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname === '/share' && event.request.method === 'POST') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = String(formData.get('title') || '');
          const text = String(formData.get('text') || '');
          const sharedUrl = String(formData.get('url') || '');
          const files = formData.getAll('files');
          const firstFile = files && files.length > 0 ? files[0] : null;

          let fileDataUrl = null;
          let fileMimeType = null;
          let fileName = null;

          if (firstFile && typeof firstFile.arrayBuffer === 'function') {
            fileMimeType = firstFile.type || 'image/png';
            fileName = firstFile.name || 'shared-capture';
            fileDataUrl = await fileToBase64(firstFile);
          }

          await saveSharePayload({
            title,
            text,
            url: sharedUrl,
            fileDataUrl,
            fileMimeType,
            fileName,
            receivedAt: Date.now(),
          });
        } catch {
          // Proceed cleanly to /share even if payload was empty
        }
        return Response.redirect('/share?shared=1', 303);
      })()
    );
  }
});
