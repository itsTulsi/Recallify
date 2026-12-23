import { useEffect, useState } from 'react';

export function App() {
  const [note, setNote] = useState('');
  const [selectedPreview, setSelectedPreview] = useState('');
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
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId) return;
      chrome.tabs.sendMessage(tabId, { action: 'GET_SELECTION' }, (resp) => {
        if (!chrome.runtime.lastError && resp?.text) {
          setSelectedPreview(String(resp.text).slice(0, 120));
        }
      });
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

  function handleSaveHighlightOneClick() {
    setBusy(true);
    setStatus(null);
    chrome.runtime.sendMessage({ action: 'SAVE_HIGHLIGHT_FROM_TAB' }, (resp) => {
      setBusy(false);
      if (resp?.status === 'empty') {
        setStatus('Select text on the page first, then click Save Highlight.');
      } else if (resp?.status === 'error') {
        setStatus('Could not read highlighted text on this page.');
      } else {
        setStatus(`Highlight saved (#${resp?.queueLength ?? 1}) — analyzing in background.`);
      }
      refreshStatus();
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

  function handleScreenshot(mode: 'visible' | 'region' | 'freeform') {
    setBusy(true);
    setStatus(null);
    if (mode === 'region' || mode === 'freeform') {
      const action = mode === 'freeform' ? 'START_FREEFORM_CAPTURE' : 'START_REGION_CAPTURE';
      chrome.runtime.sendMessage({ action }, () => {
        window.close();
      });
      return;
    }

    chrome.runtime.sendMessage({ action: 'CAPTURE_VISIBLE_SCREENSHOT' }, (resp) => {
      setBusy(false);
      if (resp?.status === 'duplicate') {
        setStatus('Exact duplicate screenshot ignored.');
      } else if (resp?.status === 'error') {
        setStatus('Could not capture this browser page.');
      } else {
        setStatus(`Screenshot queued (#${resp?.queueLength ?? 1}) — AI processing one by one.`);
      }
      refreshStatus();
    });
  }

  return (
    <div style={{ width: 340, padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Recallify · 1-Click Capture</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            {queueCount > 0
              ? `Processing ${queueCount} in queue...`
              : readyCount > 0
                ? `${readyCount} ready · open dashboard`
                : 'Ctrl+Shift+S (Snap) · Alt+Shift+H (Highlight)'}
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
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setAppUrl('https://recallify-virid.vercel.app')}
              style={{ flex: 1, background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 6, padding: '5px 6px', fontSize: 11, cursor: 'pointer' }}
            >
              Cloud App
            </button>
            <button
              type="button"
              onClick={() => setAppUrl('http://localhost:3000')}
              style={{ flex: 1, background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155', borderRadius: 6, padding: '5px 6px', fontSize: 11, cursor: 'pointer' }}
            >
              Localhost:3000
            </button>
          </div>
          <label style={{ fontSize: 11, color: '#94a3b8' }}>
            Recallify Web App URL
            <input
              value={appUrl}
              onChange={(e) => setAppUrl(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', marginTop: 4, padding: 8, borderRadius: 8, border: '1px solid #334155', background: '#0f172a', color: '#fff', fontSize: 12 }}
            />
          </label>
          <label style={{ fontSize: 11, color: '#94a3b8' }}>
            Recallify Access Token (optional for Cloud Sync)
            <input
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="Leave blank for Guest Workspace"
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
            <ActionBtn
              disabled={busy}
              onClick={() => handleScreenshot('visible')}
              label="1-Click Screenshot"
              accent
            />
            <ActionBtn
              disabled={busy}
              onClick={handleSaveHighlightOneClick}
              label={selectedPreview ? 'Save Highlight ✓' : 'Save Highlight'}
              accent={Boolean(selectedPreview)}
            />
            <ActionBtn disabled={busy} onClick={() => handleScreenshot('region')} label="Crop Region" />
            <ActionBtn disabled={busy} onClick={() => handleScreenshot('freeform')} label="Freeform Crop" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleClipWebpage}
            style={{
              width: '100%',
              marginBottom: 10,
              background: '#161b2d',
              color: '#e2e8f0',
              border: '1px solid #262f49',
              borderRadius: 10,
              padding: '8px 10px',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Save Full Webpage in 1 Click
          </button>

          {selectedPreview && (
            <div style={{ marginBottom: 10, padding: '6px 9px', borderRadius: 8, background: '#172554', color: '#bfdbfe', fontSize: 11 }}>
              Selected: &ldquo;{selectedPreview}{selectedPreview.length >= 120 ? '...' : ''}&rdquo;
            </div>
          )}

          <form onSubmit={handleQuickNote} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Or type an instant quick note..."
              style={{ width: '100%', boxSizing: 'border-box', padding: 9, borderRadius: 10, border: '1px solid #262f49', background: '#131724', color: '#f8fafc', fontSize: 12, resize: 'vertical' }}
            />
            <button
              type="submit"
              disabled={busy || !note.trim()}
              style={{ background: '#1a66ff', color: '#fff', border: 'none', borderRadius: 10, padding: '8px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: busy || !note.trim() ? 0.6 : 1 }}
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

function ActionBtn({
  label,
  onClick,
  disabled,
  accent,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{
        background: accent ? '#1d4ed8' : '#161b2d',
        color: '#ffffff',
        border: accent ? '1px solid #3b82f6' : '1px solid #262f49',
        borderRadius: 10,
        padding: '9px 8px',
        fontSize: 12,
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );
}
