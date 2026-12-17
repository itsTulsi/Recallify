'use client';

import { useEffect, useState } from 'react';
import type { AIHealthStatus, AIRuntimeSettings } from '@recallify/shared';
import { localDb } from '@/lib/local-db';
import { exportAllCapturesAsMarkdown } from '@/lib/recallify-client';
import { DEFAULT_AI_SETTINGS, loadClientAISettings, saveClientAISettings } from '@/lib/settings';
import {
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  Save,
  XCircle,
} from 'lucide-react';

export default function SettingsPage() {
  const [settings, setSettings] = useState<AIRuntimeSettings>(DEFAULT_AI_SETTINGS);
  const [health, setHealth] = useState<AIHealthStatus | null>(null);
  const [dbStatus, setDbStatus] = useState<{ dbConfigured: boolean; dbReachable: boolean }>({
    dbConfigured: false,
    dbReachable: false,
  });
  const [testing, setTesting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    const loaded = loadClientAISettings();
    setSettings(loaded);
    runHealthCheck(loaded);
  }, []);

  async function runHealthCheck(target = settings) {
    setTesting(true);
    try {
      const res = await fetch('/api/health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ai_settings: target }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          dbConfigured: boolean;
          dbReachable: boolean;
          aiHealth: AIHealthStatus;
        };
        setHealth(data.aiHealth);
        setDbStatus({ dbConfigured: data.dbConfigured, dbReachable: data.dbReachable });
      }
    } finally {
      setTesting(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const updated = saveClientAISettings(settings);
    setSettings(updated);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 2000);
    runHealthCheck(updated);
  }

  async function handleExportMarkdown() {
    const captures = await localDb.captures.toArray();
    const md = exportAllCapturesAsMarkdown(captures);
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recallify-export-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const field =
    'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none';
  const label = 'mb-1.5 block text-sm font-medium text-ink';
  const card = 'rounded-2xl border border-line bg-white p-6 shadow-xs';

  return (
    <div className="h-full overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight">AI &amp; Sync Settings</h1>
            <p className="text-sm text-muted">Choose how Recallify analyzes captures online and offline.</p>
          </div>
          <button
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:border-accent"
          >
            <Download className="h-4 w-4" />
            Export memories (.md)
          </button>
        </div>

        {/* Live AI Diagnostics */}
        <section className={card}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">AI &amp; Offline Fallback Diagnostics</h2>
              <p className="text-sm text-muted">
                Cloud Multimodal AI handles captures online; offline captures queue automatically or run via
                Power-User Local Ollama.
              </p>
            </div>
            <button
              onClick={() => runHealthCheck()}
              disabled={testing}
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy-hi disabled:opacity-60"
            >
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Test Connections
            </button>
          </div>

          {health && (
            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <StatusItem ok={dbStatus.dbReachable} label="PostgreSQL + pgvector Connected" />
              <StatusItem ok={health.cloudConfigured} label="Cloud Gemini Key Configured" />
              <StatusItem ok={health.ollamaReachable} label="Local Ollama Daemon Reachable" />
              <StatusItem ok={health.hasOllamaVision} label="Local Vision Model (Image Study & OCR)" />
              <StatusItem ok={health.hasOllamaEmbed} label="Local Embedding Model (Offline Search)" />
              <StatusItem ok={dbStatus.dbConfigured} label="DATABASE_URL Configured" />
            </div>
          )}
        </section>

        {/* Configuration Form */}
        <form onSubmit={handleSave} className={`${card} space-y-5`}>
          <h2 className="text-lg font-bold">Model Configuration</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={label}>Gemini API Key (optional override)</label>
              <input
                type="password"
                value={settings.cloudApiKey ?? ''}
                onChange={(e) => setSettings({ ...settings, cloudApiKey: e.target.value })}
                placeholder="Uses server GEMINI_API_KEY if blank"
                className={field}
              />
            </div>

            <div>
              <label className={label}>Cloud Multimodal Model</label>
              <input
                value={settings.cloudModel ?? ''}
                onChange={(e) => setSettings({ ...settings, cloudModel: e.target.value })}
                className={field}
              />
            </div>

            <div>
              <label className={label}>Local Ollama URL</label>
              <input
                value={settings.ollamaBaseUrl}
                onChange={(e) => setSettings({ ...settings, ollamaBaseUrl: e.target.value })}
                className={field}
              />
            </div>

            <div>
              <label className={label}>Ollama Vision Model</label>
              <input
                value={settings.ollamaVisionModel}
                onChange={(e) => setSettings({ ...settings, ollamaVisionModel: e.target.value })}
                className={field}
              />
            </div>

            <div>
              <label className={label}>Ollama Text Model</label>
              <input
                value={settings.ollamaTextModel}
                onChange={(e) => setSettings({ ...settings, ollamaTextModel: e.target.value })}
                className={field}
              />
            </div>

            <div>
              <label className={label}>Ollama Embedding Model</label>
              <input
                value={settings.ollamaEmbedModel}
                onChange={(e) => setSettings({ ...settings, ollamaEmbedModel: e.target.value })}
                className={field}
              />
            </div>
          </div>

          {/* Offline Queue vs Power-User Local AI */}
          <div className="space-y-3.5 rounded-2xl border border-line bg-canvas p-4">
            <div className="text-sm font-semibold text-ink">Offline behavior</div>

            <label className="flex items-start gap-3 text-sm text-ink">
              <input
                type="checkbox"
                checked={settings.autoUpgradeOnReconnect !== false}
                onChange={(e) => setSettings({ ...settings, autoUpgradeOnReconnect: e.target.checked })}
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-accent"
              />
              <span>
                <strong>Auto-Queue &amp; Process on Reconnect (Default):</strong> Save offline captures &amp;
                screenshots immediately to the queue and automatically process them with Cloud Multimodal AI
                when back online.
              </span>
            </label>

            <label className="flex items-start gap-3 text-sm text-ink">
              <input
                type="checkbox"
                checked={Boolean(settings.enableOfflineLocalAI)}
                onChange={(e) => setSettings({ ...settings, enableOfflineLocalAI: e.target.checked })}
                className="mt-1 h-4 w-4 rounded border-slate-300 accent-accent"
              />
              <span>
                <strong>Power User — Local Offline LLM (Ollama):</strong> Run a local vision/text model (e.g.{' '}
                <code className="rounded bg-chip px-1.5 py-0.5 text-xs">qwen2.5vl:7b</code>) on your machine
                while offline instead of waiting for reconnect.
              </span>
            </label>

            <label className="flex items-center gap-3 text-sm text-ink">
              <input
                type="checkbox"
                checked={Boolean(settings.preferOffline)}
                onChange={(e) => setSettings({ ...settings, preferOffline: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-accent"
              />
              Prefer Offline Local LLM even when online (privacy mode)
            </label>
          </div>

          <div className="flex items-center justify-between pt-1">
            {savedBanner ? (
              <span className="text-sm font-semibold text-emerald-600">Settings saved locally.</span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-hi"
            >
              <Save className="h-4 w-4" />
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function StatusItem({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5">
      {ok ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
      ) : (
        <XCircle className="h-4 w-4 shrink-0 text-slate-400" />
      )}
      <span className={ok ? 'font-medium text-ink' : 'text-muted'}>{label}</span>
    </div>
  );
}
