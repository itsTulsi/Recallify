import { AIOrchestrator } from '@recallify/ai';
import {
  computeNextReviewSM2,
  type AskMemorySource,
  type Flashcard,
  type ReviewRating,
} from '@recallify/shared';
import { localDb, searchLocalCaptures, type LocalCapture, type LocalFlashcard } from './local-db';
import { loadClientAISettings } from './settings';

export async function askMemoriesQuestion(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  captures: LocalCapture[];
  accessToken: string | null;
}): Promise<{ answer: string; sources: AskMemorySource[]; followUps: string[] }> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const aiSettings = loadClientAISettings();

  if (params.accessToken && isOnline) {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.accessToken}`,
      },
      body: JSON.stringify({
        question: params.question,
        history: params.history,
        ai_settings: aiSettings,
      }),
    });
    const data = (await res.json()) as {
      answer?: string;
      sources?: AskMemorySource[];
      followUps?: string[];
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || 'Could not ask your memories.');
    return {
      answer: data.answer ?? '',
      sources: data.sources ?? [],
      followUps: data.followUps ?? [],
    };
  }

  // Guest or offline: search local IndexedDB captures first
  const localHits = await searchLocalCaptures(params.question, null, { limit: 6 });
  const chosenCaptures =
    localHits.length > 0
      ? localHits.map((h) => ({ capture: h.capture, score: h.score }))
      : params.captures.slice(0, 5).map((c) => ({ capture: c, score: 0.4 }));

  const localContexts = chosenCaptures.map(({ capture: c, score }) => ({
    id: c.id,
    title: c.title,
    type: c.type,
    summary: c.summary,
    visual_explanation: c.visual_explanation,
    extracted_text: c.extracted_text,
    raw_content: c.raw_content,
    key_concepts: c.key_concepts,
    captured_at: c.captured_at,
    score,
  }));

  if (isOnline) {
    const res = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: params.question,
        history: params.history,
        localContexts,
        ai_settings: aiSettings,
      }),
    });
    const data = (await res.json()) as {
      answer?: string;
      sources?: AskMemorySource[];
      followUps?: string[];
      error?: string;
    };
    if (res.status === 429) {
      throw new Error(data.error || 'Guest AI limit reached. Sign in to continue.');
    }
    if (res.ok) {
      return {
        answer: data.answer ?? '',
        sources: data.sources ?? [],
        followUps: data.followUps ?? [],
      };
    }
  }

  const orchestrator = new AIOrchestrator(aiSettings);
  const reply = await orchestrator.askMemories({
    question: params.question,
    contexts: localContexts,
    history: params.history,
    isOnline: false,
  });

  const cited = new Set(reply.citedIds);
  const sources: AskMemorySource[] = localContexts
    .filter((c) => cited.size === 0 || cited.has(c.id))
    .map((c) => ({
      id: c.id,
      title: c.title,
      type: c.type,
      snippet: (c.summary || c.visual_explanation || c.raw_content || '').slice(0, 200),
      captured_at: c.captured_at,
      score: c.score,
    }));

  return { answer: reply.answer, sources, followUps: reply.followUps };
}

export async function loadFlashcardsWorkspace(accessToken: string | null): Promise<LocalFlashcard[]> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  if (accessToken && isOnline) {
    try {
      const res = await fetch('/api/flashcards', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const { flashcards } = (await res.json()) as { flashcards: Flashcard[] };
        const existing = await localDb.flashcards.toArray();
        const staleIds = existing
          .filter((f) => f.user_id !== 'local-user' && f.sync_status === 'synced')
          .map((f) => f.id);
        if (staleIds.length > 0) await localDb.flashcards.bulkDelete(staleIds);
        await localDb.flashcards.bulkPut(
          flashcards.map((f) => ({ ...f, sync_status: 'synced' as const }))
        );
      }
    } catch {
      // Fallback to local cache
    }
  }

  const all = await localDb.flashcards.orderBy('next_review_at').toArray();
  return accessToken ? all : all.filter((f) => f.user_id === 'local-user');
}

export async function generateFlashcardsForCapture(
  capture: LocalCapture,
  accessToken: string | null,
  count = 4
): Promise<LocalFlashcard[]> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const aiSettings = loadClientAISettings();

  let created: Flashcard[] | null = null;
  if (isOnline) {
    const res = await fetch('/api/flashcards/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        capture_id: capture.id,
        title: capture.title,
        summary: capture.summary,
        visual_explanation: capture.visual_explanation,
        extracted_text: capture.extracted_text,
        raw_content: capture.raw_content,
        key_concepts: capture.key_concepts,
        count,
        ai_settings: aiSettings,
      }),
    });
    const data = (await res.json()) as { flashcards?: Flashcard[]; error?: string };
    if (res.status === 429) {
      throw new Error(data.error || 'Guest AI limit reached. Sign in to generate more flashcards.');
    }
    if (res.ok && Array.isArray(data.flashcards)) {
      created = data.flashcards;
    }
  }

  if (!created) {
    const orchestrator = new AIOrchestrator(aiSettings);
    const raw = await orchestrator.generateFlashcards({
      title: capture.title,
      summary: capture.summary,
      visual_explanation: capture.visual_explanation,
      extracted_text: capture.extracted_text,
      raw_content: capture.raw_content,
      key_concepts: capture.key_concepts,
      count,
      isOnline: false,
    });
    const now = new Date().toISOString();
    created = raw.map((g) => ({
      id: crypto.randomUUID(),
      user_id: 'local-user',
      capture_id: capture.id,
      capture_title: capture.title,
      question: g.question,
      answer: g.answer,
      hint: g.hint,
      ease_factor: 2.5,
      interval_days: 0,
      repetitions: 0,
      next_review_at: now,
      last_reviewed_at: null,
      created_at: now,
      updated_at: now,
    }));
  }

  const localRows: LocalFlashcard[] = created.map((c) => ({
    ...c,
    capture_title: c.capture_title ?? capture.title,
    sync_status: accessToken && isOnline ? 'synced' : 'local_processed',
  }));
  await localDb.flashcards.bulkPut(localRows);
  return localRows;
}

export async function reviewFlashcardRecord(
  card: LocalFlashcard,
  rating: ReviewRating,
  accessToken: string | null
): Promise<LocalFlashcard> {
  const next = computeNextReviewSM2(card, rating);
  const updated: LocalFlashcard = {
    ...card,
    ...next,
    updated_at: next.last_reviewed_at,
  };
  await localDb.flashcards.put(updated);

  if (accessToken && (typeof navigator === 'undefined' || navigator.onLine)) {
    await fetch('/api/flashcards', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ id: card.id, rating }),
    }).catch(() => undefined);
  }

  return updated;
}

export async function deleteFlashcardRecord(
  id: string,
  accessToken: string | null
): Promise<void> {
  await localDb.flashcards.delete(id);
  if (accessToken && (typeof navigator === 'undefined' || navigator.onLine)) {
    await fetch(`/api/flashcards?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }).catch(() => undefined);
  }
}
