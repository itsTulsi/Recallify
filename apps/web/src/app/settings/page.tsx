'use client';

import { useEffect, useState } from 'react';
import type { AIHealthStatus, AIRuntimeSettings } from '@recallify/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { localDb } from '@/lib/local-db';
import { exportAllCapturesAsMarkdown } from '@/lib/recallify-client';
import { DEFAULT_AI_SETTINGS, loadClientAISettings, saveClientAISettings } from '@/lib/settings';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  Loader2,
  LogIn,
  RefreshCw,
  Save,
  Shield,
  Sliders,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';

export default function SettingsPage() {
  const { userEmail, openAuth } = useWorkspace();
  const [settings, setSettings] = useState<AIRuntimeSettings>(DEFAULT_AI_SETTINGS);
  const [health, setHealth] = useState<AIHealthStatus | null>(null);
  const [dbStatus, setDbStatus] = useState<{ dbConfigured: boolean; dbReachable: boolean }>({
    dbConfigured: false,
    dbReachable: false,
  });
  const [testing, setTesting] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    const loaded = loadClientAISettings();
    setSettings(loaded);
    runHealthCheck(loaded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            <h1 className="text-[22px] font-bold tracking-tight">Settings &amp; Preferences</h1>
            <p className="text-sm text-muted">
              Manage your account, backup exports, and study behavior.
            </p>
          </div>
          <button
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:border-accent"
          >
            <Download className="h-4 w-4" />
            Export memories (.md)
          </button>
        </div>

        {/* Account & Sync */}
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-chip text-accent">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-ink">Account &amp; Cross-Device Sync</h2>
                <p className="mt-0.5 text-sm text-muted">
                  {userEmail
                    ? `Signed in as ${userEmail}. Your captures sync automatically across devices.`
                    : 'Guest mode: your notes stay private in this browser. Sign in to sync across devices and unlock higher AI limits.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openAuth}
              className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy-hi"
            >
              <LogIn className="h-4 w-4" />
              {userEmail ? 'Manage Account' : 'Sign in'}
            </button>
          </div>
        </section>

        {/* Everyday Capture Preferences */}
        <form onSubmit={handleSave} className="space-y-6">
          <section className={`${card} space-y-4`}>
            <div className="flex items-center gap-2.5">
              <Sliders className="h-5 w-5 text-accent" />
              <h2 className="text-base font-bold text-ink">Capture &amp; Offline Study Preferences</h2>
            </div>

            <div className="space-y-3 rounded-2xl border border-line bg-canvas p-4">
              <label className="flex items-start gap-3 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={settings.autoUpgradeOnReconnect !== false}
                  onChange={(e) =>
                    setSettings({ ...settings, autoUpgradeOnReconnect: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-slate-300 accent-accent"
                />
                <span>
                  <strong>Auto-Queue &amp; Study on Reconnect (Recommended):</strong> Save screenshots and
                  notes instantly even when offline, and automatically generate full AI study notes once back
                  online.
                </span>
              </label>

              <div className="flex items-center justify-between pt-2">
                {savedBanner ? (
                  <span className="text-sm font-semibold text-emerald-600">Preferences saved.</span>
                ) : (
                  <span className="text-xs text-muted">
                    {health?.cloudConfigured
                      ? 'Cloud AI Study is active and ready.'
                      : 'Runs in private local mode until Cloud AI is configured.'}
                  </span>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy-hi"
                >
                  <Save className="h-4 w-4" />
                  Save Preferences
                </button>
              </div>
            </div>
          </section>

          {/* Collapsible Advanced & Developer Section */}
          <section className={card}>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="flex w-full items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-2.5">
                <Wrench className="h-5 w-5 text-muted" />
                <div>
                  <h2 className="text-base font-bold text-ink">Advanced &amp; Developer Settings</h2>
                  <p className="text-xs text-muted">
                    Optional custom Gemini keys, local Ollama offline models, and server connection diagnostics.
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-muted transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
              />
            </button>

            {showAdvanced && (
              <div className="mt-6 space-y-6 border-t border-line pt-6">
                {/* Live AI & DB Diagnostics */}
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-accent" />
                      <h3 className="text-sm font-bold text-ink">System &amp; Local Ollama Diagnostics</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => runHealthCheck()}
                      disabled={testing}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent disabled:opacity-60"
                    >
                      {testing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      Test Connections
                    </button>
                  </div>

                  {health && (
                    <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                      <StatusItem ok={dbStatus.dbReachable} label="Cloud Database Reachable" />
                      <StatusItem ok={health.cloudConfigured} label="Cloud Gemini Key Configured" />
                      <StatusItem ok={health.ollamaReachable} label="Local Ollama Daemon Reachable" />
                      <StatusItem ok={health.hasOllamaVision} label="Local Vision Model (Image Study & OCR)" />
                      <StatusItem ok={health.hasOllamaEmbed} label="Local Embedding Model (Offline Search)" />
                      <StatusItem ok={dbStatus.dbConfigured} label="Cloud Sync Configured" />
                    </div>
                  )}
                </div>

                {/* Power-user model fields */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className={label}>Personal Gemini API Key (optional override)</label>
                    <input
                      type="password"
                      value={settings.cloudApiKey ?? ''}
                      onChange={(e) => setSettings({ ...settings, cloudApiKey: e.target.value })}
                      placeholder="Leave blank to use default AI"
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

                <div className="space-y-3 rounded-2xl border border-line bg-canvas p-4">
                  <label className="flex items-start gap-3 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.enableOfflineLocalAI)}
                      onChange={(e) =>
                        setSettings({ ...settings, enableOfflineLocalAI: e.target.checked })
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300 accent-accent"
                    />
                    <span>
                      <strong>Power User — Local Offline LLM (Ollama):</strong> Run a local vision/text
                      model (e.g. <code className="rounded bg-chip px-1.5 py-0.5 text-xs">qwen2.5vl:7b</code>)
                      on your own computer while offline.
                    </span>
                  </label>

                  <label className="flex items-center gap-3 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.preferOffline)}
                      onChange={(e) => setSettings({ ...settings, preferOffline: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 accent-accent"
                    />
                    Prefer Local Offline LLM even when online (privacy mode)
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-navy px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-hi"
                  >
                    <Save className="h-4 w-4" />
                    Save Advanced Settings
                  </button>
                </div>
              </div>
            )}
          </section>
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
