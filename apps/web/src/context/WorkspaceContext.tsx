'use client';

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type {
  AIHealthStatus,
  AIRuntimeSettings,
  AskMemorySource,
  CaptureType,
  Notebook,
  ReviewRating,
} from '@recallify/shared';
import { AuthModal, type AuthModalMode } from '@/components/AuthModal';
import { CaptureComposerModal } from '@/components/CaptureComposerModal';
import { LiveScanModal } from '@/components/LiveScanModal';
import { SearchCommandModal } from '@/components/SearchCommandModal';
import { VoiceCaptureModal } from '@/components/VoiceCaptureModal';
import {
  clearCloudCachedWorkspace,
  localDb,
  type LocalCapture,
  type LocalFlashcard,
} from '@/lib/local-db';
import { NOTEBOOK_PALETTE, notebookColor } from '@/lib/notebook-colors';
import {
  createCaptureWithAI,
  deleteCaptureRecord,
  ingestExtensionCaptures,
  loadWorkspaceData,
  reanalyzeScreenshotCapture,
  runSemanticSearch,
  saveScannedCaptureRecord,
  updateCaptureRecord,
  type CreateCapturePayload,
  type PreAnalyzedExtensionCapture,
} from '@/lib/recallify-client';
import {
  askMemoriesQuestion,
  deleteFlashcardRecord,
  generateFlashcardsForCapture,
  loadFlashcardsWorkspace,
  reviewFlashcardRecord,
} from '@/lib/study-client';
import { loadClientAISettings } from '@/lib/settings';
import { isCaptureQueued, syncPendingCaptures } from '@/lib/sync-engine';

const STAR_KEY = 'recallify:starred';
const DARK_MODE_KEY = 'recallify:dark_mode';

interface WorkspaceValue {
  captures: LocalCapture[];
  notebooks: Notebook[];
  loading: boolean;
  accessToken: string | null;
  userEmail: string | null;
  isOnline: boolean;
  syncing: boolean;
  aiHealth: AIHealthStatus | null;
  aiBadgeText: string;

  countsByType: Record<string, number>;
  countsByNotebook: Record<string, number>;
  topConcepts: string[];
  pendingSyncCount: number;
  needsVisionCount: number;
  flashcards: LocalFlashcard[];
  dueFlashcardsCount: number;
  notebookColors: Record<string, string>;

  activeCaptureId: string | null;
  setActiveCaptureId: (id: string | null) => void;

  starred: Set<string>;
  toggleStar: (id: string) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;

  refresh: () => Promise<void>;
  syncNow: () => Promise<void>;
  saveCapture: (id: string, updates: Partial<LocalCapture>) => Promise<void>;
  deleteCapture: (id: string) => Promise<void>;
  reanalyze: (capture: LocalCapture) => Promise<void>;
  createNotebook: (name: string) => Promise<void>;
  deleteNotebook: (id: string) => Promise<void>;
  shareNotebook: (notebookId: string, isPublic: boolean) => Promise<string | null>;

  openComposer: (type?: CaptureType) => void;
  openVoice: () => void;
  openSearch: () => void;
  openAuth: () => void;
  openCapture: (id: string) => void;
  trySampleScreenshot: () => Promise<void>;
  instantCaptureFile: (file: File) => Promise<void>;
  askMemories: (
    question: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }>
  ) => Promise<{ answer: string; sources: AskMemorySource[]; followUps: string[] }>;
  createFlashcards: (capture: LocalCapture, count?: number) => Promise<LocalFlashcard[]>;
  reviewFlashcard: (card: LocalFlashcard, rating: ReviewRating) => Promise<void>;
  removeFlashcard: (id: string) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useWorkspace(): WorkspaceValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside <WorkspaceProvider>');
  return ctx;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [captures, setCaptures] = useState<LocalCapture[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [flashcards, setFlashcards] = useState<LocalFlashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [dbConfigured, setDbConfigured] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<AuthModalMode>('signin');
  const [authResetToken, setAuthResetToken] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [aiHealth, setAiHealth] = useState<AIHealthStatus | null>(null);
  const [clientSettings, setClientSettings] = useState<AIRuntimeSettings | null>(null);
  const [activeCaptureId, setActiveCaptureId] = useState<string | null>(null);
  const [starred, setStarred] = useState<Set<string>>(new Set());

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerType, setComposerType] = useState<CaptureType>('note');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [instantDropBanner, setInstantDropBanner] = useState<string | null>(null);
  const [liveScanPayload, setLiveScanPayload] = useState<CreateCapturePayload | null>(null);

  // Event listeners need the latest token without re-subscribing
  const tokenRef = useRef<string | null>(null);

  const applyToken = useCallback((token: string | null) => {
    tokenRef.current = token;
    setAccessToken(token);
  }, []);

  const refresh = useCallback(async (token?: string | null) => {
    const t = token === undefined ? tokenRef.current : token;
    setLoading(true);
    try {
      const [data, cards] = await Promise.all([
        loadWorkspaceData(t),
        loadFlashcardsWorkspace(t),
      ]);
      setCaptures(data.captures);
      setNotebooks(data.notebooks);
      setFlashcards(cards);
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

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      await syncPendingCaptures(tokenRef.current);
      await refresh();
    } finally {
      setSyncing(false);
    }
  }, [refresh]);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    setClientSettings(loadClientAISettings());
    try {
      const raw = window.localStorage.getItem(STAR_KEY);
      if (raw) setStarred(new Set(JSON.parse(raw) as string[]));
      const savedTheme = window.localStorage.getItem(DARK_MODE_KEY);
      const prefersDark =
        savedTheme === '1' ||
        (savedTheme === null && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      if (prefersDark) {
        setDarkMode(true);
        document.documentElement.classList.add('dark');
      }
    } catch {
      // Ignore unreadable storage
    }

    async function init() {
      let token: string | null = null;
      try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
          const data = (await res.json()) as {
            dbConfigured?: boolean;
            googleConfigured?: boolean;
            user?: { email: string } | null;
            token?: string | null;
          };
          setDbConfigured(Boolean(data.dbConfigured));
          setGoogleConfigured(Boolean(data.googleConfigured));
          token = data.token ?? null;
          applyToken(token);
          setUserEmail(data.user?.email ?? null);
        }
      } catch {
        // Offline
      }
      await Promise.all([refresh(token), refreshHealth()]);

      // Handle Google OAuth error redirects or Password Reset links
      if (typeof window !== 'undefined') {
        const sp = new URLSearchParams(window.location.search);
        const resetTok = sp.get('reset_token');
        const errParam = sp.get('auth_error');
        if (resetTok) {
          setAuthResetToken(resetTok);
          setAuthInitialMode('reset');
          setAuthOpen(true);
        } else if (errParam) {
          setAuthError(errParam);
          setAuthInitialMode('signin');
          setAuthOpen(true);
        }
      }
    }
    init();

    function handleOnline() {
      setIsOnline(true);
      refreshHealth();
      setSyncing(true);
      syncPendingCaptures(tokenRef.current)
        .then(() => refresh())
        .finally(() => setSyncing(false));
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

    function handleExtensionMessage(event: MessageEvent) {
      if (event.source !== window) return;
      if (event.data?.type === 'RECALLIFY_EXTENSION_QUEUE_DATA') {
        const ready = Array.isArray(event.data.ready)
          ? (event.data.ready as PreAnalyzedExtensionCapture[])
          : [];
        const items = Array.isArray(event.data.items)
          ? (event.data.items as CreateCapturePayload[])
          : [];
        if (ready.length === 0 && items.length === 0) return;

        ingestExtensionCaptures({ ready, items }, tokenRef.current).then((count) => {
          if (count > 0) refresh();
        });
      }
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('message', handleExtensionMessage);
    window.postMessage({ type: 'RECALLIFY_PULL_EXTENSION_QUEUE' }, '*');

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('message', handleExtensionMessage);
    };
  }, [applyToken, refresh, refreshHealth]);

  /* ---------- derived data ---------- */

  const countsByType = useMemo(() => {
    const counts: Record<string, number> = {
      all: captures.length,
      screenshot: 0,
      highlight: 0,
      webpage: 0,
      note: 0,
    };
    for (const c of captures) counts[c.type] = (counts[c.type] ?? 0) + 1;
    return counts;
  }, [captures]);

  const countsByNotebook = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of captures) {
      if (c.notebook_id) counts[c.notebook_id] = (counts[c.notebook_id] ?? 0) + 1;
    }
    return counts;
  }, [captures]);

  const topConcepts = useMemo(() => {
    const freq = new Map<string, number>();
    for (const c of captures) {
      for (const concept of c.key_concepts) freq.set(concept, (freq.get(concept) ?? 0) + 1);
    }
    return [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [captures]);

  const pendingSyncCount = useMemo(
    () => captures.filter((c) => isCaptureQueued(c, Boolean(accessToken))).length,
    [captures, accessToken]
  );

  const needsVisionCount = useMemo(
    () => captures.filter((c) => c.needs_visual_analysis).length,
    [captures]
  );

  const dueFlashcardsCount = useMemo(() => {
    const nowMs = Date.now();
    return flashcards.filter((f) => new Date(f.next_review_at).getTime() <= nowMs).length;
  }, [flashcards]);

  const notebookColors = useMemo(() => {
    const map: Record<string, string> = {};
    notebooks.forEach((nb, i) => {
      map[nb.id] = notebookColor(nb, i);
    });
    return map;
  }, [notebooks]);

  const aiBadgeText = !isOnline
    ? clientSettings?.enableOfflineLocalAI && aiHealth?.ollamaReachable
      ? 'Offline · Local Ollama'
      : 'Offline · Queued for Sync'
    : aiHealth?.cloudConfigured
      ? 'Cloud Multimodal AI'
      : clientSettings?.enableOfflineLocalAI && aiHealth?.ollamaReachable
        ? 'Local Ollama AI'
        : 'Local Workspace';

  /* ---------- actions ---------- */

  const toggleStar = useCallback((id: string) => {
    setStarred((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(STAR_KEY, JSON.stringify([...next]));
      } catch {
        // Storage unavailable; keep in memory only
      }
      return next;
    });
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
      }
      try {
        window.localStorage.setItem(DARK_MODE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage write failure
      }
      return next;
    });
  }, []);

  const activeNotebookIdFromUrl = searchParams.get('notebook');

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const activeCap = activeCaptureId ? captures.find((c) => c.id === activeCaptureId) : null;
    const tintNotebookId = activeNotebookIdFromUrl || activeCap?.notebook_id || null;
    const tintHex = tintNotebookId ? notebookColors[tintNotebookId] : null;
    document.documentElement.style.setProperty('--notebook-tint', tintHex || 'oklch(0.60 0.17 258)');
  }, [activeNotebookIdFromUrl, activeCaptureId, captures, notebookColors]);

  const openCapture = useCallback(
    (id: string) => {
      setActiveCaptureId(id);
      const nav = () => {
        startTransition(() => {
          router.push(`/?capture=${encodeURIComponent(id)}`);
        });
      };
      const doc = typeof document !== 'undefined'
        ? (document as Document & { startViewTransition?: (cb: () => void) => void })
        : null;
      if (doc?.startViewTransition) {
        doc.startViewTransition(nav);
      } else {
        nav();
      }
    },
    [router]
  );

  const handleCreateCapture = useCallback(
    async (payload: CreateCapturePayload) => {
      if (
        payload.type === 'screenshot' &&
        payload.image_base64 &&
        !payload.image_base64.startsWith('data:application/pdf')
      ) {
        setLiveScanPayload(payload);
        return;
      }
      const created = await createCaptureWithAI(payload, tokenRef.current);
      await refresh();
      openCapture(created.id);
    },
    [openCapture, refresh]
  );

  const instantCaptureFile = useCallback(
    async (file: File) => {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const isImg = file.type.startsWith('image/');
      if (!isImg && !isPdf) return;
      if (file.size > 12 * 1024 * 1024) return;

      setInstantDropBanner(`Capturing "${file.name || 'pasted image'}"…`);
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Failed to read file'));
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });
        await handleCreateCapture({
          type: isPdf ? 'note' : 'screenshot',
          title: file.name ? file.name.replace(/\.[^.]+$/, '') : undefined,
          image_base64: dataUrl,
          image_mime_type: file.type || (isPdf ? 'application/pdf' : 'image/png'),
        });
      } finally {
        setInstantDropBanner(null);
      }
    },
    [handleCreateCapture]
  );

  // Global Paste Anywhere (Ctrl+V an image on any page saves immediately with no form)
  useEffect(() => {
    function onGlobalPaste(e: ClipboardEvent) {
      if (composerOpen || voiceOpen || searchOpen || authOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void instantCaptureFile(file);
            break;
          }
        }
      }
    }
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [composerOpen, voiceOpen, searchOpen, authOpen, instantCaptureFile]);

  const trySampleScreenshot = useCallback(async () => {
    const res = await fetch('/sample-diagram.png');
    if (!res.ok) throw new Error('Could not load sample diagram.');
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Failed to read image'));
      reader.onerror = () => reject(new Error('Failed to read sample image'));
      reader.readAsDataURL(blob);
    });

    await handleCreateCapture({
      type: 'screenshot',
      title: 'Inclined Plane Free-Body Diagram',
      raw_content: 'Sample Physics Mechanics diagram with force decomposition and common exam pitfalls.',
      source_url: typeof window !== 'undefined' ? `${window.location.origin}/sample-diagram.png` : null,
      image_base64: dataUrl,
      image_mime_type: 'image/png',
    });
  }, [handleCreateCapture]);

  const createNotebook = useCallback(
    async (name: string) => {
      if (tokenRef.current && isOnline) {
        const res = await fetch('/api/notebooks', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenRef.current}`,
          },
          body: JSON.stringify({ name }),
        });
        if (res.ok) {
          await refresh();
          return;
        }
      }

      const now = new Date().toISOString();
      const existing = await localDb.notebooks.count();
      await localDb.notebooks.put({
        id: crypto.randomUUID(),
        user_id: 'local-user',
        name,
        description: null,
        icon: 'folder',
        color: NOTEBOOK_PALETTE[existing % NOTEBOOK_PALETTE.length]!,
        is_ai_generated: false,
        created_at: now,
        updated_at: now,
        sync_status: 'pending_upload',
      });
      await refresh();
    },
    [isOnline, refresh]
  );

  const deleteNotebook = useCallback(
    async (id: string) => {
      await localDb.notebooks.delete(id);
      if (tokenRef.current && isOnline) {
        await fetch(`/api/notebooks?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${tokenRef.current}` },
        }).catch(() => undefined);
      }
      await refresh();
    },
    [isOnline, refresh]
  );

  const shareNotebook = useCallback(
    async (notebookId: string, isPublic: boolean): Promise<string | null> => {
      if (!tokenRef.current) {
        setAuthOpen(true);
        return null;
      }
      const res = await fetch('/api/notebooks/share', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenRef.current}`,
        },
        body: JSON.stringify({ notebook_id: notebookId, is_public: isPublic }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { notebook: Notebook; sharePath?: string | null };
      await refresh();
      return data.sharePath ?? null;
    },
    [refresh]
  );

  const saveCapture = useCallback(
    async (id: string, updates: Partial<LocalCapture>) => {
      await updateCaptureRecord(id, updates, tokenRef.current);
      await refresh();
    },
    [refresh]
  );

  const deleteCapture = useCallback(
    async (id: string) => {
      await deleteCaptureRecord(id, tokenRef.current);
      setActiveCaptureId(null);
      setFlashcards((prev) => prev.filter((f) => f.capture_id !== id));
      await refresh();
    },
    [refresh]
  );

  const reanalyze = useCallback(
    async (capture: LocalCapture) => {
      const updated = await reanalyzeScreenshotCapture(capture, tokenRef.current);
      await refresh();
      setActiveCaptureId(updated.id);
    },
    [refresh]
  );

  const askMemories = useCallback(
    (question: string, history: Array<{ role: 'user' | 'assistant'; content: string }>) =>
      askMemoriesQuestion({
        question,
        history,
        captures,
        accessToken: tokenRef.current,
      }),
    [captures]
  );

  const createFlashcards = useCallback(
    async (capture: LocalCapture, count = 4) => {
      const created = await generateFlashcardsForCapture(capture, tokenRef.current, count);
      const updated = await loadFlashcardsWorkspace(tokenRef.current);
      setFlashcards(updated);
      return created;
    },
    []
  );

  const reviewFlashcard = useCallback(async (card: LocalFlashcard, rating: ReviewRating) => {
    const updatedCard = await reviewFlashcardRecord(card, rating, tokenRef.current);
    setFlashcards((prev) => prev.map((c) => (c.id === updatedCard.id ? updatedCard : c)));
  }, []);

  const removeFlashcard = useCallback(async (id: string) => {
    await deleteFlashcardRecord(id, tokenRef.current);
    setFlashcards((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const value: WorkspaceValue = {
    captures,
    notebooks,
    loading,
    accessToken,
    userEmail,
    isOnline,
    syncing,
    aiHealth,
    aiBadgeText,
    countsByType,
    countsByNotebook,
    topConcepts,
    pendingSyncCount,
    needsVisionCount,
    flashcards,
    dueFlashcardsCount,
    notebookColors,
    activeCaptureId,
    setActiveCaptureId,
    starred,
    toggleStar,
    darkMode,
    toggleDarkMode,
    refresh: () => refresh(),
    syncNow,
    saveCapture,
    deleteCapture,
    reanalyze,
    createNotebook,
    deleteNotebook,
    shareNotebook,
    openComposer: (type = 'note') => {
      setComposerType(type);
      setComposerOpen(true);
    },
    openVoice: () => setVoiceOpen(true),
    openSearch: () => setSearchOpen(true),
    openAuth: () => {
      setAuthInitialMode('signin');
      setAuthResetToken('');
      setAuthError(null);
      setAuthOpen(true);
    },
    openCapture,
    trySampleScreenshot,
    instantCaptureFile,
    askMemories,
    createFlashcards,
    reviewFlashcard,
    removeFlashcard,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}

      {instantDropBanner && (
        <div className="fixed bottom-5 right-5 z-50 rounded-2xl border border-accent/40 bg-navy px-4 py-3 text-sm font-semibold text-white shadow-xl">
          {instantDropBanner}
        </div>
      )}

      <LiveScanModal
        pending={liveScanPayload}
        existingNotebooks={notebooks.map((n) => n.name)}
        onCancel={() => setLiveScanPayload(null)}
        onComplete={async (payload, analysis) => {
          const saved = await saveScannedCaptureRecord(payload, analysis, tokenRef.current);
          setLiveScanPayload(null);
          await refresh();
          openCapture(saved.id);
        }}
        onFallbackAnalyze={async (payload) => {
          setLiveScanPayload(null);
          const created = await createCaptureWithAI(payload, tokenRef.current);
          await refresh();
          openCapture(created.id);
        }}
      />

      <CaptureComposerModal
        open={composerOpen}
        initialType={composerType}
        notebooks={notebooks}
        onClose={() => setComposerOpen(false)}
        onSubmit={handleCreateCapture}
      />

      <VoiceCaptureModal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        onSubmit={async ({ title, transcript }) => {
          await handleCreateCapture({
            type: 'note',
            title,
            raw_content: transcript,
          });
        }}
      />

      <SearchCommandModal
        open={searchOpen}
        notebooks={notebooks}
        onClose={() => setSearchOpen(false)}
        onSearch={(q, f) => runSemanticSearch(q, f, tokenRef.current)}
        onSelectCapture={(c) => openCapture(c.id)}
        onOpenComposer={(t) => {
          setComposerType(t ?? 'note');
          setComposerOpen(true);
        }}
        onOpenVoice={() => setVoiceOpen(true)}
        onToggleDarkMode={toggleDarkMode}
      />

      <AuthModal
        open={authOpen}
        dbConfigured={dbConfigured}
        googleConfigured={googleConfigured}
        userEmail={userEmail}
        accessToken={accessToken}
        initialMode={authInitialMode}
        initialResetToken={authResetToken}
        initialError={authError}
        onClose={() => setAuthOpen(false)}
        onAuthChanged={async (token, email) => {
          if (!token) {
            await clearCloudCachedWorkspace();
          }
          applyToken(token);
          setUserEmail(email);
          await refresh(token);
        }}
      />
    </WorkspaceContext.Provider>
  );
}
