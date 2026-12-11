'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createBrowserSupabaseClient, isSupabaseConfigured } from '@recallify/db';
import type { AIHealthStatus, CaptureType, Notebook } from '@recallify/shared';
import { AuthModal } from '@/components/AuthModal';
import { CaptureCard } from '@/components/CaptureCard';
import { CaptureComposerModal } from '@/components/CaptureComposerModal';
import { CaptureDetailModal } from '@/components/CaptureDetailModal';
import { SearchCommandModal } from '@/components/SearchCommandModal';
import { Sidebar } from '@/components/Sidebar';
import { localDb, type LocalCapture } from '@/lib/local-db';
import {
  createCaptureWithAI,
  deleteCaptureRecord,
  loadWorkspaceData,
  reanalyzeScreenshotCapture,
  runSemanticSearch,
  updateCaptureRecord,
  type CreateCapturePayload,
} from '@/lib/recallify-client';
import { loadClientAISettings } from '@/lib/settings';
import { syncPendingCaptures } from '@/lib/sync-engine';
import { FilterX, RefreshCw, Search, Sparkles } from 'lucide-react';

export default function DashboardPage() {
  const [captures, setCaptures] = useState<LocalCapture[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [selectedType, setSelectedType] = useState<CaptureType | 'all'>('all');
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [selectedConcept, setSelectedConcept] = useState<string | null>(null);
  const [activeCapture, setActiveCapture] = useState<LocalCapture | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [aiHealth, setAiHealth] = useState<AIHealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const refreshData = useCallback(async (token: string | null) => {
    setLoading(true);
    try {
      const data = await loadWorkspaceData(token);
      setCaptures(data.captures);
      setNotebooks(data.notebooks);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ai_settings: loadClientAISettings() }),
      });
      if (res.ok) {
        const data = (await res.json()) as { aiHealth: AIHealthStatus };
        setAiHealth(data.aiHealth);
      }
    } catch {
      // Offline
    }
  }, []);

  // Init session, online listeners, and Cmd/Ctrl+K shortcut
  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    async function init() {
      let token: string | null = null;
      if (isSupabaseConfigured()) {
        const supabase = createBrowserSupabaseClient();
        const { data } = await supabase.auth.getSession();
        token = data.session?.access_token ?? null;
        setAccessToken(token);
        setUserEmail(data.session?.user?.email ?? null);
      }
      await Promise.all([refreshData(token), refreshHealth()]);
    }
    init();

    function handleOnline() {
      setIsOnline(true);
      refreshHealth();
      if (accessToken) {
        setSyncing(true);
        syncPendingCaptures(accessToken)
          .then(() => refreshData(accessToken))
          .finally(() => setSyncing(false));
      }
    }

    function handleOffline() {
      setIsOnline(false);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('keydown', handleKeyDown);

    // Pull any offline/queued captures from the Chrome Extension bridge
    function handleExtensionMessage(event: MessageEvent) {
      if (event.source !== window) return;
      if (event.data?.type === 'RECALLIFY_EXTENSION_QUEUE_DATA' && Array.isArray(event.data.items)) {
        const items = event.data.items as Array<CreateCapturePayload>;
        if (items.length === 0) return;
        Promise.all(items.map((item) => createCaptureWithAI(item, accessToken))).then(() =>
          refreshData(accessToken)
        );
      }
    }
    window.addEventListener('message', handleExtensionMessage);
    window.postMessage({ type: 'RECALLIFY_PULL_EXTENSION_QUEUE' }, '*');

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('message', handleExtensionMessage);
    };
  }, [accessToken, refreshData, refreshHealth]);

  const filteredCaptures = useMemo(() => {
    return captures.filter((c) => {
      if (selectedType !== 'all' && c.type !== selectedType) return false;
      if (selectedNotebookId && c.notebook_id !== selectedNotebookId) return false;
      if (selectedConcept && !c.key_concepts.includes(selectedConcept)) return false;
      return true;
    });
  }, [captures, selectedType, selectedNotebookId, selectedConcept]);

  const countsByType = useMemo(() => {
    const counts: Record<string, number> = {
      all: captures.length,
      screenshot: 0,
      highlight: 0,
      webpage: 0,
      note: 0,
    };
    for (const c of captures) {
      counts[c.type] = (counts[c.type] ?? 0) + 1;
    }
    return counts;
  }, [captures]);

  const countsByNotebook = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of captures) {
      if (c.notebook_id) counts[c.notebook_id] = (counts[c.notebook_id] ?? 0) + 1;
    }
    return counts;
  }, [captures]);

  const pendingSyncCount = useMemo(
    () => captures.filter((c) => c.sync_status !== 'synced').length,
    [captures]
  );

  async function handleCreateCapture(payload: CreateCapturePayload) {
    await createCaptureWithAI(payload, accessToken);
    await refreshData(accessToken);
  }

  async function handleCreateNotebook(name: string) {
    if (accessToken && isOnline) {
      const res = await fetch('/api/notebooks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ name }),
      });
      if (res.ok) {
        await refreshData(accessToken);
        return;
      }
    }

    const now = new Date().toISOString();
    await localDb.notebooks.put({
      id: crypto.randomUUID(),
      user_id: 'local-user',
      name,
      description: null,
      icon: 'folder',
      color: '#6366f1',
      is_ai_generated: false,
      created_at: now,
      updated_at: now,
      sync_status: 'pending_upload',
    });
    await refreshData(accessToken);
  }

  async function handleDeleteNotebook(id: string) {
    await localDb.notebooks.delete(id);
    if (accessToken && isOnline) {
      await fetch(`/api/notebooks?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => undefined);
    }
    if (selectedNotebookId === id) setSelectedNotebookId(null);
    await refreshData(accessToken);
  }

  async function handleSaveCapture(id: string, updates: Partial<LocalCapture>) {
    await updateCaptureRecord(id, updates, accessToken);
    await refreshData(accessToken);
  }

  async function handleDeleteCapture(id: string) {
    await deleteCaptureRecord(id, accessToken);
    setActiveCapture(null);
    await refreshData(accessToken);
  }

  async function handleReanalyzeImage(capture: LocalCapture) {
    const updated = await reanalyzeScreenshotCapture(capture, accessToken);
    setActiveCapture(updated);
    await refreshData(accessToken);
  }

  const activeHeading = selectedNotebookId
    ? notebooks.find((n) => n.id === selectedNotebookId)?.name ?? 'Notebook'
    : selectedType === 'all'
      ? 'All Memories'
      : `${selectedType.charAt(0).toUpperCase() + selectedType.slice(1)}s`;

  return (
    <div className="flex h-screen overflow-hidden bg-[#0b0d14] text-slate-100">
      <Sidebar
        notebooks={notebooks}
        selectedType={selectedType}
        selectedNotebookId={selectedNotebookId}
        countsByType={countsByType}
        countsByNotebook={countsByNotebook}
        isOnline={isOnline}
        aiHealth={aiHealth}
        pendingSyncCount={pendingSyncCount}
        userEmail={userEmail}
        onSelectType={setSelectedType}
        onSelectNotebook={setSelectedNotebookId}
        onCreateNotebook={handleCreateNotebook}
        onDeleteNotebook={handleDeleteNotebook}
        onOpenComposer={() => setComposerOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <main className="flex flex-1 flex-col overflow-hidden">
        {/* Top Search & Context Header */}
        <header className="flex items-center justify-between gap-4 border-b border-[#1e2438] bg-[#0e111b]/90 px-6 py-3.5 backdrop-blur">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-white">{activeHeading}</h2>
            {selectedConcept && (
              <button
                onClick={() => setSelectedConcept(null)}
                className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-xs text-indigo-300 hover:bg-indigo-500/30"
              >
                #{selectedConcept}
                <FilterX className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setSearchOpen(true)}
              className="flex w-72 items-center justify-between rounded-xl border border-[#252d44] bg-[#141929] px-3.5 py-2 text-xs text-slate-400 transition hover:border-indigo-500/50 hover:text-slate-200"
            >
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5 text-indigo-400" />
                Semantic search...
              </span>
              <kbd className="rounded bg-[#1d243a] px-1.5 py-0.5 text-[10px] text-slate-400">
                Ctrl+K
              </kbd>
            </button>

            {accessToken && isOnline && pendingSyncCount > 0 && (
              <button
                onClick={() => {
                  setSyncing(true);
                  syncPendingCaptures(accessToken)
                    .then(() => refreshData(accessToken))
                    .finally(() => setSyncing(false));
                }}
                className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
            )}
          </div>
        </header>

        {/* Content Grid */}
        <section className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-52 animate-pulse rounded-2xl border border-[#20273c] bg-[#131724]" />
              ))}
            </div>
          ) : filteredCaptures.length === 0 ? (
            <div className="mx-auto mt-16 max-w-md rounded-2xl border border-[#22293f] bg-[#121624] p-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600/20 text-indigo-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="mb-1.5 text-base font-semibold text-white">Your Digital Memory is Empty</h3>
              <p className="mb-5 text-xs leading-relaxed text-slate-400">
                Capture a quick note, paste a screenshot for AI visual study & OCR, or clip a webpage.
                Recallify automatically summarizes, extracts concepts, and organizes everything into notebooks.
              </p>
              <button
                onClick={() => setComposerOpen(true)}
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
              >
                Create First Capture
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredCaptures.map((capture) => (
                <CaptureCard
                  key={capture.id}
                  capture={capture}
                  onOpen={(c) => setActiveCapture(c)}
                  onSelectConcept={(concept) => setSelectedConcept(concept)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <CaptureComposerModal
        open={composerOpen}
        notebooks={notebooks}
        onClose={() => setComposerOpen(false)}
        onSubmit={handleCreateCapture}
      />

      <CaptureDetailModal
        key={activeCapture?.id ?? 'none'}
        capture={activeCapture}
        notebooks={notebooks}
        onClose={() => setActiveCapture(null)}
        onSave={handleSaveCapture}
        onDelete={handleDeleteCapture}
        onReanalyzeImage={handleReanalyzeImage}
      />

      <SearchCommandModal
        open={searchOpen}
        notebooks={notebooks}
        onClose={() => setSearchOpen(false)}
        onSearch={(q, f) => runSemanticSearch(q, f, accessToken)}
        onSelectCapture={(c) => setActiveCapture(c)}
      />

      <AuthModal
        open={authOpen}
        userEmail={userEmail}
        onClose={() => setAuthOpen(false)}
        onAuthChanged={(token, email) => {
          setAccessToken(token);
          setUserEmail(email);
          refreshData(token);
        }}
      />
    </div>
  );
}
