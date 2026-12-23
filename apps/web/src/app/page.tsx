'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  dateFilterToBounds,
  isTimestampInDateBounds,
  type CaptureType,
  type DateFilterValue,
} from '@recallify/shared';
import { EMPTY_DATE_FILTER, isDateFilterActive } from '@/components/DateFilterControl';
import { MemoryDetail } from '@/components/MemoryDetail';
import { MemoryList, type ListTab } from '@/components/MemoryList';
import { WelcomeLanding } from '@/components/WelcomeLanding';
import { useWorkspace } from '@/context/WorkspaceContext';
import { TYPE_META } from '@/lib/capture-ui';
import { isCaptureQueued } from '@/lib/sync-engine';
import { Folder, Layers, Tag } from 'lucide-react';

const TYPES: CaptureType[] = ['note', 'screenshot', 'highlight', 'webpage'];

const TYPE_PLURAL: Record<CaptureType, string> = {
  note: 'Quick Notes',
  screenshot: 'Screenshots',
  highlight: 'Highlights',
  webpage: 'Webpages',
};

function parseType(value: string | null): CaptureType | 'all' {
  return TYPES.includes(value as CaptureType) ? (value as CaptureType) : 'all';
}

export default function WorkspacePage() {
  const router = useRouter();
  const params = useSearchParams();
  const {
    captures,
    notebooks,
    notebookColors,
    loading,
    accessToken,
    userEmail,
    pendingSyncCount,
    starred,
    toggleStar,
    saveCapture,
    deleteCapture,
    reanalyze,
    openComposer,
    openAuth,
    trySampleScreenshot,
    setActiveCaptureId,
  } = useWorkspace();

  const type = parseType(params.get('type'));
  const notebookId = params.get('notebook');
  const tag = params.get('tag');
  const requestedId = params.get('capture');

  const [selectedId, setSelectedId] = useState<string | null>(requestedId);
  const [mobileShowDetail, setMobileShowDetail] = useState(Boolean(requestedId));
  const [activeTab, setActiveTab] = useState<ListTab>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(EMPTY_DATE_FILTER);

  useEffect(() => {
    if (requestedId) {
      setSelectedId(requestedId);
      setMobileShowDetail(true);
    }
  }, [requestedId]);

  const filtered = useMemo(() => {
    const bounds = dateFilterToBounds(dateFilter);
    const list = captures.filter((c) => {
      if (type !== 'all' && c.type !== type) return false;
      if (notebookId && c.notebook_id !== notebookId) return false;
      if (tag && !c.key_concepts.includes(tag)) return false;
      if (activeTab === 'visual' && c.type !== 'screenshot' && !c.visual_explanation) return false;
      if (activeTab === 'queue' && !isCaptureQueued(c, Boolean(accessToken))) return false;
      if (!isTimestampInDateBounds(c.captured_at, bounds)) return false;
      return true;
    });

    return [...list].sort((a, b) =>
      sortOrder === 'newest'
        ? b.captured_at.localeCompare(a.captured_at)
        : a.captured_at.localeCompare(b.captured_at)
    );
  }, [captures, type, notebookId, tag, activeTab, sortOrder, dateFilter, accessToken]);

  const activeCapture = useMemo(
    () => captures.find((c) => c.id === selectedId) ?? filtered[0] ?? null,
    [captures, selectedId, filtered]
  );

  const activeId = activeCapture?.id ?? null;
  useEffect(() => {
    setActiveCaptureId(activeId);
    return () => setActiveCaptureId(null);
  }, [activeId, setActiveCaptureId]);

  function selectCapture(id: string) {
    setSelectedId(id);
    setMobileShowDetail(true);
    const next = new URLSearchParams(params.toString());
    next.set('capture', id);
    router.replace(`/?${next.toString()}`, { scroll: false });
  }

  async function handleDelete(id: string) {
    await deleteCapture(id);
    setSelectedId(null);
    setMobileShowDetail(false);
    const next = new URLSearchParams(params.toString());
    next.delete('capture');
    const qs = next.toString();
    router.replace(qs ? `/?${qs}` : '/', { scroll: false });
  }

  function hrefForType(key: CaptureType | 'all') {
    const next = new URLSearchParams();
    if (notebookId) next.set('notebook', notebookId);
    if (tag) next.set('tag', tag);
    if (key !== 'all') next.set('type', key);
    const qs = next.toString();
    return qs ? `/?${qs}` : '/';
  }

  const notebook = notebooks.find((n) => n.id === notebookId);
  const heading = tag
    ? `#${tag}`
    : notebookId
      ? (notebook?.name ?? 'Notebook')
      : type === 'all'
        ? 'All Memories'
        : TYPE_PLURAL[type];

  const headingIcon = tag ? (
    <Tag className="h-7 w-7" strokeWidth={1.7} />
  ) : notebookId ? (
    <Folder
      className="h-7 w-7"
      strokeWidth={1.5}
      style={{ color: notebookColors[notebookId], fill: notebookColors[notebookId] }}
    />
  ) : type === 'all' ? (
    <Layers className="h-7 w-7" strokeWidth={1.7} />
  ) : (
    (() => {
      const Icon = TYPE_META[type].icon;
      return <Icon className="h-7 w-7" />;
    })()
  );

  const typeLinks = (['all', ...TYPES] as const).map((key) => ({
    key,
    label: key === 'all' ? 'All types' : TYPE_PLURAL[key],
    href: hrefForType(key),
    active: type === key,
  }));

  const detailKey = activeCapture
    ? [
        activeCapture.id,
        activeCapture.title,
        activeCapture.summary ?? '',
        activeCapture.raw_content ?? '',
        activeCapture.visual_explanation?.length ?? 0,
        activeCapture.key_concepts.join(','),
        activeCapture.needs_visual_analysis ? 1 : 0,
      ].join('|')
    : 'empty';

  const showWelcomeLanding =
    !loading &&
    captures.length === 0 &&
    type === 'all' &&
    !notebookId &&
    !tag &&
    !requestedId &&
    !isDateFilterActive(dateFilter);

  if (showWelcomeLanding) {
    return (
      <WelcomeLanding
        userEmail={userEmail}
        onTrySample={trySampleScreenshot}
        onCaptureOwn={() => openComposer('screenshot')}
        onOpenAuth={openAuth}
      />
    );
  }

  return (
    <div className="flex h-full gap-5 px-3 pb-3 pt-5 md:px-5 md:pb-4">
      <div className={`${mobileShowDetail ? 'hidden md:flex' : 'flex'} h-full min-w-0 flex-1 md:flex-none`}>
        <MemoryList
          heading={heading}
          headingIcon={headingIcon}
          captures={filtered}
          selectedId={activeId}
          loading={loading}
          activeTab={activeTab}
          queueCount={pendingSyncCount}
          onTabChange={setActiveTab}
          sortOrder={sortOrder}
          onToggleSort={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
          dateFilter={dateFilter}
          onDateFilterChange={setDateFilter}
          typeLinks={typeLinks}
          hasFilters={type !== 'all' || Boolean(notebookId) || Boolean(tag) || isDateFilterActive(dateFilter)}
          starred={starred}
          onToggleStar={toggleStar}
          onSelect={selectCapture}
          onNew={() => openComposer(type === 'all' ? 'note' : type)}
        />
      </div>

      <div className={`${mobileShowDetail ? 'flex' : 'hidden md:flex'} h-full min-w-0 flex-1`}>
        <MemoryDetail
          key={detailKey}
          capture={activeCapture}
          notebooks={notebooks}
          notebookColors={notebookColors}
          onSave={saveCapture}
          onDelete={handleDelete}
          onReanalyze={reanalyze}
          onNew={() => openComposer('note')}
          onBack={() => setMobileShowDetail(false)}
        />
      </div>
    </div>
  );
}
