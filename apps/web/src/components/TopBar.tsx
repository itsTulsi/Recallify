'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  Bell,
  Brain,
  Camera,
  Check,
  Cloud,
  CloudOff,
  CloudUpload,
  Crop,
  Eye,
  Lasso,
  Loader2,
  LogIn,
  Menu,
  Monitor,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
  UserCheck,
  WifiOff,
} from 'lucide-react';

interface DesktopBridge {
  isDesktop: boolean;
  captureScreen: (mode: 'full' | 'region' | 'freeform') => Promise<{ status: string }>;
}

export function TopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const {
    openSearch,
    openAuth,
    userEmail,
    isOnline,
    syncing,
    pendingSyncCount,
    needsVisionCount,
    dueFlashcardsCount,
    aiBadgeText,
    darkMode,
    toggleDarkMode,
    syncNow,
  } = useWorkspace();
  const [bellOpen, setBellOpen] = useState(false);
  const [snipOpen, setSnipOpen] = useState(false);
  const [desktopBridge, setDesktopBridge] = useState<DesktopBridge | null>(null);

  useEffect(() => {
    const win = window as unknown as { recallifyDesktop?: DesktopBridge };
    if (win.recallifyDesktop?.isDesktop) {
      setDesktopBridge(win.recallifyDesktop);
    }
  }, []);

  const initial = userEmail ? userEmail[0]!.toUpperCase() : null;
  const alerts = !isOnline || pendingSyncCount > 0 || needsVisionCount > 0 || dueFlashcardsCount > 0;

  const syncTitle = !userEmail
    ? 'Guest mode: sign in to sync across devices'
    : !isOnline
      ? 'Offline: captures are queued until you reconnect'
      : pendingSyncCount > 0
        ? 'Process the queued captures'
        : 'Everything is synced';

  return (
    <header className="relative z-20 flex h-[68px] w-full min-w-0 shrink-0 items-center gap-2 border-b border-line bg-white px-3 sm:px-4 md:h-[72px] md:gap-3 md:px-6">
      <button
        type="button"
        onClick={onOpenMenu}
        title="Open navigation"
        className="shrink-0 rounded-lg p-2 text-muted hover:bg-canvas md:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Search */}
      <div className="flex min-w-0 flex-1 justify-center">
        <button
          type="button"
          onClick={openSearch}
          className="flex h-10 w-full min-w-0 max-w-[640px] items-center gap-2 rounded-2xl border border-slate-300 bg-white px-3 text-left text-sm text-muted shadow-xs transition hover:border-accent md:h-11 md:gap-3 md:px-4 md:text-[15px]"
        >
          <Search className="h-4 w-4 shrink-0 text-ink sm:h-5 sm:w-5" />
          <span className="min-w-0 flex-1 truncate">
            Search your memories, concepts, formulas or errors...
          </span>
          <kbd className="hidden shrink-0 rounded-md border border-line bg-canvas px-2 py-0.5 text-xs font-medium text-muted xl:inline-block">
            Ctrl + K
          </kbd>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:gap-2">
        {desktopBridge && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setSnipOpen((v) => !v)}
              title="Capture any Windows screen, region, or freeform shape"
              className="flex items-center gap-1.5 rounded-xl border border-line bg-canvas px-2.5 py-2 text-sm font-medium text-ink transition hover:border-accent sm:px-3"
            >
              <Camera className="h-4 w-4 text-accent" />
              <span className="hidden xl:inline">Capture Screen</span>
            </button>

            {snipOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close capture menu"
                  className="fixed inset-0 z-30 cursor-default"
                  onClick={() => setSnipOpen(false)}
                />
                <div className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-white p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setSnipOpen(false);
                      void desktopBridge.captureScreen('full');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-ink hover:bg-canvas"
                  >
                    <span className="flex items-center gap-2">
                      <Monitor className="h-4 w-4 text-accent" />
                      Full Screen
                    </span>
                    <kbd className="text-[11px] text-muted">Ctrl+Shift+S</kbd>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSnipOpen(false);
                      void desktopBridge.captureScreen('region');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-ink hover:bg-canvas"
                  >
                    <span className="flex items-center gap-2">
                      <Crop className="h-4 w-4 text-accent" />
                      Crop Region
                    </span>
                    <kbd className="text-[11px] text-muted">Ctrl+Shift+A</kbd>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSnipOpen(false);
                      void desktopBridge.captureScreen('freeform');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-ink hover:bg-canvas"
                  >
                    <span className="flex items-center gap-2">
                      <Lasso className="h-4 w-4 text-accent" />
                      Freeform Crop
                    </span>
                    <kbd className="text-[11px] text-muted">Ctrl+Shift+F</kbd>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Sync / Guest state */}
        {!userEmail ? (
          <button
            type="button"
            onClick={openAuth}
            title={syncTitle}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-canvas px-2 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-ink sm:px-2.5"
          >
            <UserCheck className="h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.7} />
            <span className="hidden whitespace-nowrap sm:inline">Guest mode: sign in to sync</span>
            <span className="whitespace-nowrap sm:hidden">Guest</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (isOnline && pendingSyncCount > 0 && !syncing) void syncNow();
            }}
            title={syncTitle}
            className="flex shrink-0 items-center gap-1.5 rounded-xl px-2 py-2 text-sm text-ink transition hover:bg-canvas"
          >
            {!isOnline ? (
              <CloudOff className="h-5 w-5 text-amber-600 sm:h-6 sm:w-6" strokeWidth={1.6} />
            ) : syncing ? (
              <Loader2 className="h-5 w-5 animate-spin text-accent sm:h-6 sm:w-6" strokeWidth={1.6} />
            ) : pendingSyncCount > 0 ? (
              <CloudUpload className="h-5 w-5 text-accent sm:h-6 sm:w-6" strokeWidth={1.6} />
            ) : (
              <span className="relative">
                <Cloud className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={1.6} />
                <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 ring-2 ring-white">
                  <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />
                </span>
              </span>
            )}
            <span className="hidden whitespace-nowrap text-xs font-medium lg:inline">
              {!isOnline
                ? 'Offline'
                : syncing
                  ? 'Syncing…'
                  : pendingSyncCount > 0
                    ? `${pendingSyncCount} queued`
                    : 'Synced'}
            </span>
          </button>
        )}

        {/* Notifications */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setBellOpen((v) => !v)}
            title="Notifications"
            aria-expanded={bellOpen}
            className="relative rounded-xl p-2 text-ink transition hover:bg-canvas"
          >
            <Bell className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={1.6} />
            {alerts && (
              <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white" />
            )}
          </button>

          {bellOpen && (
            <>
              <button
                type="button"
                aria-label="Close notifications"
                className="fixed inset-0 z-30 cursor-default"
                onClick={() => setBellOpen(false)}
              />
              <div className="absolute right-0 top-full z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
                <div className="border-b border-line px-4 py-3 text-sm font-semibold">Notifications</div>
                <ul className="divide-y divide-line text-sm">
                  {dueFlashcardsCount > 0 && (
                    <Notice
                      icon={<Brain className="h-4 w-4 text-accent" />}
                      title={`${dueFlashcardsCount} ${dueFlashcardsCount === 1 ? 'thing' : 'things'} to revise today`}
                    >
                      Daily spaced repetition keeps concepts fresh.{' '}
                      <Link
                        href="/revise"
                        onClick={() => setBellOpen(false)}
                        className="font-semibold text-accent hover:underline"
                      >
                        Start revision →
                      </Link>
                    </Notice>
                  )}
                  {!userEmail && (
                    <Notice icon={<UserCheck className="h-4 w-4 text-accent" />} title="Guest mode active">
                      Your notes stay private in this browser.{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setBellOpen(false);
                          openAuth();
                        }}
                        className="font-semibold text-accent hover:underline"
                      >
                        Sign in to sync
                      </button>
                      .
                    </Notice>
                  )}
                  {!isOnline && (
                    <Notice icon={<WifiOff className="h-4 w-4 text-amber-600" />} title="You're offline">
                      New captures are saved locally and processed when you reconnect.
                    </Notice>
                  )}
                  {pendingSyncCount > 0 && (
                    <Notice
                      icon={<CloudUpload className="h-4 w-4 text-accent" />}
                      title={`${pendingSyncCount} capture${pendingSyncCount === 1 ? '' : 's'} waiting`}
                    >
                      {isOnline ? (
                        <button
                          type="button"
                          onClick={() => {
                            setBellOpen(false);
                            void syncNow();
                          }}
                          className="mt-1.5 rounded-lg bg-navy px-3 py-1 text-xs font-semibold text-white hover:bg-navy-hi"
                        >
                          Process now
                        </button>
                      ) : (
                        'They will sync automatically.'
                      )}
                    </Notice>
                  )}
                  {needsVisionCount > 0 && (
                    <Notice
                      icon={<Eye className="h-4 w-4 text-violet-600" />}
                      title={`${needsVisionCount} image${needsVisionCount === 1 ? '' : 's'} waiting for vision analysis`}
                    >
                      Open the memory and choose Re-study Image.
                    </Notice>
                  )}
                  {!alerts && (
                    <Notice icon={<Check className="h-4 w-4 text-emerald-600" />} title="You're all caught up">
                      Nothing needs your attention.
                    </Notice>
                  )}
                  <Notice icon={<Sparkles className="h-4 w-4 text-muted" />} title="Study AI">
                    {aiBadgeText}
                  </Notice>
                </ul>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={toggleDarkMode}
          title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="shrink-0 rounded-xl p-2 text-ink transition hover:bg-canvas"
        >
          {darkMode ? <Sun className="h-5 w-5" strokeWidth={1.6} /> : <Moon className="h-5 w-5" strokeWidth={1.6} />}
        </button>

        <Link
          href="/settings"
          title="Settings"
          className="shrink-0 rounded-xl p-2 text-ink transition hover:bg-canvas"
        >
          <Settings className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={1.6} />
        </Link>

        {userEmail && initial ? (
          <button
            type="button"
            onClick={openAuth}
            title={`Signed in as ${userEmail}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-semibold text-white transition hover:bg-navy-hi sm:h-10 sm:w-10 sm:text-base"
          >
            {initial}
          </button>
        ) : (
          <button
            type="button"
            onClick={openAuth}
            title="Sign in or create an account"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-navy px-2.5 text-xs font-semibold text-white transition hover:bg-navy-hi sm:h-10 sm:px-3.5 sm:text-sm"
          >
            <LogIn className="h-4 w-4" />
            <span className="whitespace-nowrap">Sign in</span>
          </button>
        )}
      </div>
    </header>
  );
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 text-muted">
        <div className="font-semibold text-ink">{title}</div>
        <div className="text-[13px] leading-snug">{children}</div>
      </div>
    </li>
  );
}
