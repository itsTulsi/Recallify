'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { AIHealthStatus, AIRuntimeSettings } from '@recallify/shared';
import { localDb } from '@/lib/local-db';
import { exportAllCapturesAsMarkdown } from '@/lib/recallify-client';
import { DEFAULT_AI_SETTINGS, loadClientAISettings, saveClientAISettings } from '@/lib/settings';
import {
  ArrowLeft,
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
        const data = (await res.json()) as { aiHealth: AIHealthStatus };
        setHealth(data.aiHealth);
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

  return (
    <div className="min-h-screen bg-[#0b0d14] px-6 py-8 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-[#252d44] bg-[#131724] px-3.5 py-2 text-xs text-slate-300 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>

          <button
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-2 rounded-xl border border-[#252d44] bg-[#131724] px-3.5 py-2 text-xs text-slate-300 hover:border-indigo-500/50 hover:text-white"
          >
            <Download className="h-4 w-4 text-indigo-400" />
            Export Memories (.md)
          </button>
        </div>

        {/* Live AI Diagnostics */}
        <section className="rounded-2xl border border-[#22293f] bg-[#131724] p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-semibold text-white">AI & Offline Fallback Diagnostics</h1>
              <p className="text-xs text-slate-400">
                Recallify uses Cloud Multimodal AI when online and automatically falls back to Local Ollama Vision + Text offline.
              </p>
            </div>
            <button
              onClick={() => runHealthCheck()}
              disabled={testing}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600/20 px-3 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-600/30"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Test Connections
            </button>
          </div>

          {health && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <StatusItem ok={health.cloudConfigured} label="Cloud Gemini Key Configured" />
              <StatusItem ok={health.ollamaReachable} label="Local Ollama Daemon Reachable" />
              <StatusItem ok={health.hasOllamaVision} label="Local Vision Model (Image Study & OCR)" />
              <StatusItem ok={health.hasOllamaEmbed} label="Local Embedding Model (Offline Search)" />
            </div>
          )}
        </section>

        {/* Configuration Form */}
        <form onSubmit={handleSave} className="space-y-5 rounded-2xl border border-[#22293f] bg-[#131724] p-6">
          <h2 className="text-base font-semibold text-white">Model Configuration</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Gemini API Key (optional override)</label>
              <input
                type="password"
                value={settings.cloudApiKey ?? ''}
                onChange={(e) => setSettings({ ...settings, cloudApiKey: e.target.value })}
                placeholder="Uses server GEMINI_API_KEY if blank"
                className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Cloud Multimodal Model</label>
              <input
                value={settings.cloudModel ?? ''}
                onChange={(e) => setSettings({ ...settings, cloudModel: e.target.value })}
                className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Local Ollama URL</label>
              <input
                value={settings.ollamaBaseUrl}
                onChange={(e) => setSettings({ ...settings, ollamaBaseUrl: e.target.value })}
                className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Ollama Vision Model</label>
              <input
                value={settings.ollamaVisionModel}
                onChange={(e) => setSettings({ ...settings, ollamaVisionModel: e.target.value })}
                className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Ollama Text Model</label>
              <input
                value={settings.ollamaTextModel}
                onChange={(e) => setSettings({ ...settings, ollamaTextModel: e.target.value })}
                className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">Ollama Embedding Model</label>
              <input
                value={settings.ollamaEmbedModel}
                onChange={(e) => setSettings({ ...settings, ollamaEmbedModel: e.target.value })}
                className="w-full rounded-xl border border-[#262f49] bg-[#0d101b] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(settings.preferOffline)}
              onChange={(e) => setSettings({ ...settings, preferOffline: e.target.checked })}
              className="rounded border-[#262f49] bg-[#0d101b]"
            />
            Prefer Offline Local LLM even when online (privacy mode)
          </label>

          <div className="flex items-center justify-between pt-2">
            {savedBanner ? (
              <span className="text-xs text-emerald-400">Settings saved locally.</span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Save className="h-3.5 w-3.5" />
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
    <div className="flex items-center gap-2 rounded-xl border border-[#232b42] bg-[#0e121e] px-3 py-2.5">
      {ok ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
      ) : (
        <XCircle className="h-4 w-4 shrink-0 text-slate-500" />
      )}
      <span className={ok ? 'text-slate-200' : 'text-slate-500'}>{label}</span>
    </div>
  );
}
