'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Upload, X } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { instantCaptureFile } = useWorkspace();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  if (pathname?.startsWith('/shared/')) {
    return <div className="min-h-dvh bg-canvas text-ink">{children}</div>;
  }

  return (
    <div
      className="relative flex h-dvh overflow-hidden bg-canvas text-ink"
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDraggingFile(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDraggingFile(false);
      }}
      onDrop={(e) => {
        const files = e.dataTransfer?.files;
        if (!files || files.length === 0) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setDraggingFile(false);
        const first = files[0];
        if (first) void instantCaptureFile(first);
      }}
    >
      {draggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-navy/80 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-sky-300 bg-navy/95 px-10 py-8 text-white shadow-2xl">
            <Upload className="h-10 w-10 text-sky-300" />
            <div className="text-lg font-bold">Drop screenshot or PDF anywhere</div>
            <div className="text-xs text-slate-300">Saves &amp; analyzes automatically with no form</div>
          </div>
        </div>
      )}

      <div className="hidden h-full md:flex">
        <Sidebar />
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="absolute inset-0 bg-slate-950/60" onClick={() => setDrawerOpen(false)} />
          <div className="relative flex h-full">
            <Sidebar onNavigate={() => setDrawerOpen(false)} />
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              title="Close navigation"
              className="ml-2 mt-4 flex h-9 w-9 items-center justify-center rounded-lg bg-white text-ink shadow"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenMenu={() => setDrawerOpen(true)} />
        <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
