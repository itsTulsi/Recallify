import { useEffect, useState } from 'react';

export function App() {
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [appUrl, setAppUrl] = useState('http://localhost:3000');
  const [accessToken, setAccessToken] = useState('');
  const [queueCount, setQueueCount] = useState(0);
  const [readyCount, setReadyCount] = useState(0);

  function refreshStatus() {
    chrome.runtime.sendMessage({ action: 'GET_STATUS' }, (resp) => {
      if (resp) {
        setQueueCount(resp.queueLength ?? 0);
        setReadyCount(resp.readyLength ?? 0);
      }
    });
  }

  useEffect(() => {
    chrome.storage.local.get(['recallify_config'], (res) => {
      const cfg = res.recallify_config as { appUrl?: string; accessToken?: string } | undefined;
      if (cfg?.appUrl) setAppUrl(cfg.appUrl);
      if (cfg?.accessToken) setAccessToken(cfg.accessToken);
    });
    refreshStatus();
    const timer = setInterval(refreshStatus, 1200);
    return () => clearInterval(timer);
  }, []);

  async function saveSettings() {
    await chrome.storage.local.set({
      recallify_config: {
        appUrl: appUrl.trim() || 'http://localhost:3000',
        accessToken: accessToken.trim(),
      },
    });
    setShowSettings(false);
    setStatus('Settings saved.');
  }

  async function handleQuickNote(e: React.FormEvent) {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    setStatus(null);

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      chrome.runtime.sendMessage(
        {
          action: 'CAPTURE_FROM_POPUP',
          tabId: tab?.id,
          payload: {
            type: 'note',
            title: tab?.title || 'Quick Note',
            raw_content: note.trim(),
            source_url: tab?.url || null,
          },
        },
        (resp) => {
          setBusy(false);
          setNote('');
          setStatus(`Queued (#${resp?.queueLength ?? 1}) — processing in background!`);
          refreshStatus();
        }
      );
    });
  }

  function handleClipWebpage() {
    setBusy(true);
    setStatus(null);
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return setBusy(false);
      chrome.tabs.sendMessage(tab.id, { action: 'EXTRACT_PAGE' }, (page) => {
        chrome.runtime.sendMessage(
          {
            action: 'CAPTURE_FROM_POPUP',
            tabId: tab.id,
            payload: {
              type: 'webpage',
              title: page?.title || tab.title,
              raw_content: page?.text || '',
              source_url: page?.url || tab.url,
            },
          },
          (resp) => {
            setBusy(false);
            setStatus(`Webpage queued (#${resp?.queueLength ?? 1}) — analyzing in background.`);
            refreshStatus();
          }
        );
      });
    });
  }

  function handleSaveHighlight() {
    setBusy(true);
    setStatus(null);
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return setBusy(false);
      chrome.tabs.sendMessage(tab.id, { action: 'GET_SELECTION' }, (sel) => {
        if (!sel?.text) {
          setBusy(false);
          setStatus('Select text on the page first.');
          return;
        }
        chrome.runtime.sendMessage(
          {
            action: 'CAPTURE_FROM_POPUP',
            tabId: tab.id,
            payload: {
              type: 'highlight',
              title: sel.title,
              raw_content: sel.text,
              source_url: sel.url,
            },
          },
          (resp) => {
            setBusy(false);
            setStatus(`Highlight queued (#${resp?.queueLength ?? 1}).`);
            refreshStatus();
          }
        );
      });
    });
  }

  function handleScreenshot(region: boolean) {
    setBusy(true);
    setStatus(null);
    chrome.runtime.sendMessage(
      { action: region ? 'CAPTURE_REGION_SCREENSHOT' : 'CAPTURE_VISIBLE_SCREENSHOT' },
      (resp) => {
        setBusy(false);
        if (resp?.cancelled) {
          setStatus('Region capture cancelled.');
        } else if (resp?.status === 'duplicate') {
          setStatus('Exact duplicate screenshot ignored.');
        } else {
          setStatus(`Screenshot queued (#${resp?.queueLength ?? 1}) — AI processing one by one.`);
        }
        refreshStatus();
      }
    );
  }

  return (
    <div style={{ width: 340, padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Recallify</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            {queueCount > 0
              ? `Processing ${queueCount} in queue...`
              : readyCount > 0
                ? `${readyCount} analyzed · open dashboard`
                : 'Shortcut: Alt+Shift+S (Screenshot)'}
          </div>
        </div>
        <button
          onClick={() => setShowSettings((s) => !s)}
          style={{ background: '#1e293b', color: '#cbd5e1', border: 'none', borderRadius: 8, padding: '5px 10px', fontSize: 11, cursor: 'pointer' }}
        >
          {showSettings ? 'Back' : 'Config'}
        </button>
      </div>

      {showSettings ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: 11, color: '#94a3b8' }}>
            Recallify Web App URL
            <input
              value={appUrl}
              onChange={(e) => setAppUrl(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', marginTop: 4, padding: 8, borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#fff', fontSize: 12 }}
            />
          </label>
          <label style={{ fontSize: 11, color: '#94a3b8' }}>
            Recallify Access Token (optional for DB sync)
            <input
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="Leave blank for Local Workspace"
              style={{ width: '100%', boxSizing: 'border-box', marginTop: 4, padding: 8, borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#fff', fontSize: 12 }}
            />
          </label>
          <button
            onClick={saveSettings}
            style={{ background: '#1a66ff', color: '#fff', border: 'none', borderRadius: 8, padding: 9, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
          >
            Save Connection
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
            <ActionBtn disabled={busy} onClick={() => handleScreenshot(false)} label="Screenshot Tab" />
            <ActionBtn disabled={busy} onClick={() => handleScreenshot(true)} label="Crop Region" />
            <ActionBtn disabled={busy} onClick={handleClipWebpage} label="Clip Webpage" />
            <ActionBtn disabled={busy} onClick={handleSaveHighlight} label="Save Selection" />
          </div>

          <form onSubmit={handleQuickNote} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Write a quick note about this page..."
              style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 10, border: '1px solid #262f49', background: '#131724', color: '#f8fafc', fontSize: 12, resize: 'vertical' }}
            />
            <button
              type="submit"
              disabled={busy || !note.trim()}
              style={{ background: '#1a66ff', color: '#fff', border: 'none', borderRadius: 10, padding: '9px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: busy || !note.trim() ? 0.6 : 1 }}
            >
              {busy ? 'Queueing...' : 'Save Quick Note'}
            </button>
          </form>

          {status && (
            <div style={{ marginTop: 10, padding: '7px 10px', borderRadius: 8, background: '#1e293b', color: '#e2e8f0', fontSize: 11 }}>
              {status}
            </div>
          )}

          <div style={{ marginTop: 12, textAlign: 'center' }}>
            <a
              href={appUrl}
              target="_blank"
              rel="noreferrer"
              style={{ fontSize: 11, color: '#60a5fa', textDecoration: 'none' }}
            >
              Open Recallify Dashboard →
            </a>
          </div>
        </>
      )}
    </div>
  );
}

function ActionBtn({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        background: '#161b2d',
        color: '#e2e8f0',
        border: '1px solid #262f49',
        borderRadius: 10,
        padding: '9px 8px',
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );
}
