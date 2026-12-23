import { AIOrchestrator } from '@recallify/ai';
import {
  buildSearchableCaptureText,
  extractDomain,
  sortNotebooks,
  type AIAnalysisResult,
  type AIProviderType,
  type Capture,
  type CaptureType,
  type Notebook,
  type SearchFilters,
  type SearchResult,
  type VisualRegion,
} from '@recallify/shared';
import {
  ensureLocalStarterNotebooks,
  localDb,
  resolveOrCreateLocalNotebook,
  searchLocalCaptures,
  type LocalCapture,
} from './local-db';
import { loadClientAISettings } from './settings';
import { syncPendingCaptures } from './sync-engine';

export interface CreateCapturePayload {
  id?: string;
  type: CaptureType;
  title?: string;
  raw_content?: string | null;
  extracted_text?: string | null;
  source_url?: string | null;
  notebook_id?: string | null;
  image_base64?: string | null;
  image_mime_type?: string | null;
  image_hash?: string | null;
  captured_at?: string;
  visual_regions?: VisualRegion[];
}

export async function saveScannedCaptureRecord(
  payload: CreateCapturePayload,
  analysis: AIAnalysisResult,
  accessToken: string | null
): Promise<LocalCapture> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const imageHash =
    payload.image_hash ??
    (payload.image_base64 ? await computeImageSha256(payload.image_base64) : null);

  if (payload.image_base64) {
    const duplicate = await findExistingDuplicateScreenshot(imageHash, payload.image_base64);
    if (duplicate) return duplicate;
  }

  if (accessToken && isOnline) {
    try {
      const res = await fetch('/api/captures', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          ...payload,
          captured_at: new Date().toISOString(),
          visual_regions: analysis.visual_regions ?? [],
          ai_analysis: analysis,
        }),
      });
      if (res.ok) {
        const { capture } = (await res.json()) as { capture: Capture };
        const localRecord: LocalCapture = {
          ...capture,
          sync_status: 'synced',
          image_data_url: payload.image_base64 ?? null,
          image_hash: imageHash,
          visual_regions: capture.visual_regions ?? analysis.visual_regions ?? [],
        };
        await localDb.captures.put(localRecord);
        return localRecord;
      }
    } catch {
      // Fall back cleanly to local save
    }
  }

  const assignedNotebook = payload.notebook_id
    ? (await localDb.notebooks.get(payload.notebook_id)) ??
      (await resolveOrCreateLocalNotebook(analysis.suggested_notebook))
    : await resolveOrCreateLocalNotebook(analysis.suggested_notebook);

  const now = new Date().toISOString();
  const localCapture: LocalCapture = {
    id: payload.id ?? crypto.randomUUID(),
    user_id: 'local-user',
    notebook_id: assignedNotebook.id,
    notebook: assignedNotebook,
    type: payload.type,
    title: payload.title?.trim() || analysis.title,
    raw_content: payload.raw_content ?? null,
    extracted_text: analysis.ocr_text ?? payload.extracted_text ?? null,
    visual_explanation: analysis.visual_explanation,
    visual_regions: analysis.visual_regions ?? [],
    summary: analysis.summary,
    key_concepts: analysis.key_concepts ?? [],
    source_url: payload.source_url ?? null,
    source_domain: extractDomain(payload.source_url),
    screenshot_path: null,
    screenshot_url: payload.image_base64 ?? null,
    image_data_url: payload.image_base64 ?? null,
    image_hash: imageHash,
    captured_at: payload.captured_at ?? now,
    ai_provider: 'cloud',
    needs_visual_analysis: false,
    processing_status: 'completed',
    sync_status: 'local_processed',
    created_at: now,
    updated_at: now,
  };

  await localDb.captures.put(localCapture);
  return localCapture;
}

export interface PreAnalyzedExtensionCapture extends CreateCapturePayload {
  analysis: AIAnalysisResult;
  providerUsed: AIProviderType;
  needsVisualAnalysis: boolean;
}

async function computeImageSha256(imageBase64: string): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const clean = imageBase64.replace(/^data:[^;]+;base64,/, '');
  const bytes = new TextEncoder().encode(clean);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function findExistingDuplicateScreenshot(
  imageHash: string | null,
  rawImage: string | null | undefined
): Promise<LocalCapture | null> {
  if (!imageHash && !rawImage) return null;
  if (imageHash) {
    const byHash = await localDb.captures.where('image_hash').equals(imageHash).first();
    if (byHash) return byHash;
  }
  if (rawImage) {
    const all = await localDb.captures.where('type').equals('screenshot').toArray();
    const match = all.find(
      (c) => c.image_data_url === rawImage || c.screenshot_url === rawImage
    );
    if (match) return match;
  }
  return null;
}

export async function loadWorkspaceData(accessToken: string | null): Promise<{
  captures: LocalCapture[];
  notebooks: Notebook[];
  source: 'cloud' | 'local';
}> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  if (accessToken && isOnline) {
    try {
      await syncPendingCaptures(accessToken);
      const [capRes, nbRes] = await Promise.all([
        fetch('/api/captures', { headers: { Authorization: `Bearer ${accessToken}` } }),
        fetch('/api/notebooks', { headers: { Authorization: `Bearer ${accessToken}` } }),
      ]);

      if (capRes.ok && nbRes.ok) {
        const { captures } = (await capRes.json()) as { captures: Capture[] };
        const { notebooks } = (await nbRes.json()) as { notebooks: Notebook[] };

        // Clear stale local cloud cache from other accounts before putting fresh user data
        const existingCaps = await localDb.captures.toArray();
        const staleCapIds = existingCaps
          .filter((c) => c.user_id !== 'local-user' && c.sync_status === 'synced')
          .map((c) => c.id);
        if (staleCapIds.length > 0) await localDb.captures.bulkDelete(staleCapIds);

        const existingNbs = await localDb.notebooks.toArray();
        const staleNbIds = existingNbs
          .filter((n) => n.user_id !== 'local-user' && n.sync_status === 'synced')
          .map((n) => n.id);
        if (staleNbIds.length > 0) await localDb.notebooks.bulkDelete(staleNbIds);

        const sortedNbs = sortNotebooks(notebooks);
        await localDb.notebooks.bulkPut(
          sortedNbs.map((n) => ({ ...n, sync_status: 'synced' as const }))
        );
        await localDb.captures.bulkPut(
          captures.map((c) => ({ ...c, sync_status: 'synced' as const }))
        );

        const localCaps = await localDb.captures.orderBy('captured_at').reverse().toArray();
        return { captures: localCaps, notebooks: sortedNbs, source: 'cloud' };
      }
    } catch {
      // Fall back to local IndexedDB cache
    }
  }

  const starterNbs = await ensureLocalStarterNotebooks('local-user');
  const allCaps = await localDb.captures.orderBy('captured_at').reverse().toArray();
  const captures = accessToken ? allCaps : allCaps.filter((c) => c.user_id === 'local-user');
  const allNbs = await localDb.notebooks.toArray();
  const notebooks = sortNotebooks(
    accessToken ? allNbs : allNbs.filter((n) => n.user_id === 'local-user')
  );
  const finalNbs = notebooks.length > 0 ? notebooks : starterNbs;
  const nbMap = new Map(finalNbs.map((n) => [n.id, n]));
  const enriched = captures.map((c) => ({
    ...c,
    notebook: c.notebook_id ? nbMap.get(c.notebook_id) ?? null : null,
  }));

  return { captures: enriched, notebooks: finalNbs, source: 'local' };
}

export async function createCaptureWithAI(
  payload: CreateCapturePayload,
  accessToken: string | null
): Promise<LocalCapture> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const aiSettings = loadClientAISettings();

  const imageHash =
    payload.image_hash ??
    (payload.image_base64 ? await computeImageSha256(payload.image_base64) : null);

  if (payload.image_base64) {
    const duplicate = await findExistingDuplicateScreenshot(imageHash, payload.image_base64);
    if (duplicate) {
      return duplicate;
    }
  }

  if (accessToken && isOnline) {
    try {
      const res = await fetch('/api/captures', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          ...payload,
          captured_at: new Date().toISOString(),
          ai_settings: aiSettings,
        }),
      });
      if (res.ok) {
        const { capture } = (await res.json()) as { capture: Capture };
        const localRecord: LocalCapture = {
          ...capture,
          sync_status: 'synced',
          image_data_url: payload.image_base64 ?? null,
          image_hash: imageHash,
        };
        await localDb.captures.put(localRecord);
        return localRecord;
      }
    } catch {
      // Fall through to offline/local pipeline
    }
  }

  // Offline or Local-first workspace pipeline
  const notebooks = await ensureLocalStarterNotebooks();
  let aiResult;

  // Try server analyze endpoint if reachable (gives access to server env GEMINI_API_KEY)
  if (isOnline) {
    try {
      const analyzeRes = await fetch('/api/captures/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: payload.type,
          titleHint: payload.title,
          textContent: payload.raw_content ?? payload.extracted_text,
          sourceUrl: payload.source_url,
          imageBase64: payload.image_base64,
          imageMimeType: payload.image_mime_type,
          existingNotebooks: notebooks.map((n) => n.name),
          isOnline: true,
          aiSettings,
        }),
      });
      if (analyzeRes.status === 429) {
        const errData = (await analyzeRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errData.error || 'Guest AI limit reached. Sign in to continue with higher limits.'
        );
      }
      if (analyzeRes.ok) {
        aiResult = await analyzeRes.json();
      }
    } catch (err) {
      if (err instanceof Error && /limit|quota/i.test(err.message)) throw err;
      // Fall back to direct in-browser AIOrchestrator (Ollama + Tesseract)
    }
  }

  if (!aiResult) {
    const orchestrator = new AIOrchestrator(aiSettings);
    aiResult = await orchestrator.processCapture({
      type: payload.type,
      titleHint: payload.title,
      textContent: payload.raw_content ?? payload.extracted_text,
      sourceUrl: payload.source_url,
      imageBase64: payload.image_base64,
      imageMimeType: payload.image_mime_type,
      existingNotebooks: notebooks.map((n) => n.name),
      isOnline,
    });
  }

  let assignedNotebook = payload.notebook_id
    ? notebooks.find((n) => n.id === payload.notebook_id) ?? null
    : null;

  if (!assignedNotebook) {
    assignedNotebook = await resolveOrCreateLocalNotebook(aiResult.analysis.suggested_notebook);
  }

  const now = new Date().toISOString();
  const needsUpgrade =
    aiResult.needsVisualAnalysis ||
    aiResult.providerUsed === 'fallback' ||
    aiResult.providerUsed === 'none';

  const localCapture: LocalCapture = {
    id: payload.id ?? crypto.randomUUID(),
    user_id: 'local-user',
    notebook_id: assignedNotebook.id,
    notebook: assignedNotebook,
    type: payload.type,
    title: payload.title?.trim() || aiResult.analysis.title,
    raw_content: payload.raw_content ?? null,
    extracted_text: aiResult.analysis.ocr_text ?? payload.extracted_text ?? null,
    visual_explanation: aiResult.analysis.visual_explanation,
    visual_regions: aiResult.analysis.visual_regions ?? [],
    summary: aiResult.analysis.summary,
    key_concepts: aiResult.analysis.key_concepts,
    source_url: payload.source_url ?? null,
    source_domain: extractDomain(payload.source_url),
    screenshot_path: null,
    screenshot_url: payload.image_base64 ?? null,
    image_data_url: payload.image_base64 ?? null,
    image_hash: imageHash,
    captured_at: payload.captured_at ?? now,
    ai_provider: aiResult.providerUsed,
    needs_visual_analysis: aiResult.needsVisualAnalysis,
    processing_status: 'completed',
    local_embedding: aiResult.localEmbedding,
    sync_status: needsUpgrade ? 'needs_upgrade' : 'local_processed',
    created_at: now,
    updated_at: now,
  };

  await localDb.captures.put(localCapture);
  return localCapture;
}

/**
 * Ingests pre-analyzed captures and any still-queued captures from the Chrome extension
 * sequentially, deduplicating exact screenshot matches.
 */
export async function ingestExtensionCaptures(
  payload: {
    ready?: PreAnalyzedExtensionCapture[];
    items?: CreateCapturePayload[];
  },
  accessToken: string | null
): Promise<number> {
  let ingested = 0;
  await ensureLocalStarterNotebooks();

  for (const item of payload.ready ?? []) {
    const existingById = item.id ? await localDb.captures.get(item.id) : null;
    if (existingById) continue;

    const imageHash =
      item.image_hash ??
      (item.image_base64 ? await computeImageSha256(item.image_base64) : null);

    if (item.image_base64) {
      const dup = await findExistingDuplicateScreenshot(imageHash, item.image_base64);
      if (dup) continue;
    }

    const assignedNotebook = await resolveOrCreateLocalNotebook(
      item.analysis.suggested_notebook
    );
    const now = item.captured_at ?? new Date().toISOString();
    const needsUpgrade =
      item.needsVisualAnalysis ||
      item.providerUsed === 'fallback' ||
      item.providerUsed === 'none';

    const record: LocalCapture = {
      id: item.id ?? crypto.randomUUID(),
      user_id: 'local-user',
      notebook_id: assignedNotebook.id,
      notebook: assignedNotebook,
      type: item.type,
      title: item.analysis.title || item.title?.trim() || 'Captured Memory',
      raw_content: item.raw_content ?? null,
      extracted_text: item.analysis.ocr_text ?? item.extracted_text ?? null,
      visual_explanation: item.analysis.visual_explanation,
      summary: item.analysis.summary,
      key_concepts: item.analysis.key_concepts,
      source_url: item.source_url ?? null,
      source_domain: extractDomain(item.source_url),
      screenshot_path: null,
      screenshot_url: item.image_base64 ?? null,
      image_data_url: item.image_base64 ?? null,
      image_hash: imageHash,
      captured_at: now,
      ai_provider: item.providerUsed,
      needs_visual_analysis: item.needsVisualAnalysis,
      processing_status: 'completed',
      sync_status: needsUpgrade ? 'needs_upgrade' : 'local_processed',
      created_at: now,
      updated_at: now,
    };

    await localDb.captures.put(record);
    ingested += 1;
  }

  // Process any unanalyzed items sequentially one-by-one
  for (const rawItem of payload.items ?? []) {
    await createCaptureWithAI(rawItem, accessToken);
    ingested += 1;
  }

  return ingested;
}

export async function updateCaptureRecord(
  id: string,
  updates: Partial<Capture>,
  accessToken: string | null
): Promise<void> {
  const now = new Date().toISOString();
  await localDb.captures.update(id, { ...updates, updated_at: now });

  if (accessToken && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      await fetch(`/api/captures/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(updates),
      });
    } catch {
      await localDb.captures.update(id, { sync_status: 'pending_upload' });
    }
  }
}

export async function deleteCaptureRecord(
  id: string,
  accessToken: string | null
): Promise<void> {
  await localDb.captures.delete(id);
  const orphanCards = await localDb.flashcards.where('capture_id').equals(id).primaryKeys();
  if (orphanCards.length > 0) {
    await localDb.flashcards.bulkDelete(orphanCards);
  }
  if (accessToken && (typeof navigator === 'undefined' || navigator.onLine)) {
    await fetch(`/api/captures/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }).catch(() => undefined);
  }
}

export async function reanalyzeScreenshotCapture(
  capture: LocalCapture,
  accessToken: string | null
): Promise<LocalCapture> {
  const imageBase64 = capture.image_data_url || capture.screenshot_url || null;
  if (!imageBase64 && !capture.raw_content && !capture.extracted_text) return capture;

  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const aiSettings = loadClientAISettings();
  const notebooks = await localDb.notebooks.toArray();

  let aiResult;
  if (isOnline) {
    const res = await fetch('/api/captures/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: capture.type,
        titleHint: capture.title,
        textContent: capture.raw_content ?? capture.extracted_text,
        sourceUrl: capture.source_url,
        imageBase64,
        existingNotebooks: notebooks.map((n) => n.name),
        isOnline: true,
        aiSettings,
      }),
    });
    if (res.status === 429) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        errData.error || 'Guest AI limit reached. Sign in to continue with higher limits.'
      );
    }
    if (res.ok) aiResult = await res.json();
  }

  if (!aiResult) {
    const orchestrator = new AIOrchestrator(aiSettings);
    aiResult = await orchestrator.processCapture({
      type: capture.type,
      titleHint: capture.title,
      textContent: capture.raw_content ?? capture.extracted_text,
      sourceUrl: capture.source_url,
      imageBase64,
      existingNotebooks: notebooks.map((n) => n.name),
      isOnline,
    });
  }

  const needsUpgrade =
    aiResult.needsVisualAnalysis ||
    aiResult.providerUsed === 'fallback' ||
    aiResult.providerUsed === 'none';

  const updated: LocalCapture = {
    ...capture,
    title: aiResult.analysis.title,
    summary: aiResult.analysis.summary,
    visual_explanation: aiResult.analysis.visual_explanation,
    visual_regions: aiResult.analysis.visual_regions ?? [],
    extracted_text: aiResult.analysis.ocr_text ?? capture.extracted_text,
    key_concepts: aiResult.analysis.key_concepts,
    ai_provider: aiResult.providerUsed,
    needs_visual_analysis: aiResult.needsVisualAnalysis,
    sync_status: accessToken && isOnline ? 'synced' : needsUpgrade ? 'needs_upgrade' : 'local_processed',
    updated_at: new Date().toISOString(),
  };

  await localDb.captures.put(updated);
  if (accessToken && isOnline) {
    await updateCaptureRecord(
      capture.id,
      {
        title: updated.title,
        summary: updated.summary,
        visual_explanation: updated.visual_explanation,
        extracted_text: updated.extracted_text,
        key_concepts: updated.key_concepts,
      },
      accessToken
    );
  }
  return updated;
}

export async function runSemanticSearch(
  query: string,
  filters: SearchFilters,
  accessToken: string | null
): Promise<SearchResult[]> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const aiSettings = loadClientAISettings();

  if (accessToken && isOnline) {
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          query,
          ...filters,
          ai_settings: aiSettings,
        }),
      });
      if (res.ok) {
        const { results } = (await res.json()) as { results: SearchResult[] };
        return results;
      }
    } catch {
      // Fall back to local search
    }
  }

  const orchestrator = new AIOrchestrator(aiSettings);
  const { localEmbedding } = await orchestrator.embedQuery(query, isOnline);
  return searchLocalCaptures(query, localEmbedding, filters);
}

export function exportAllCapturesAsMarkdown(captures: Capture[]): string {
  return captures
    .map((c) => {
      const lines = [
        `# ${c.title}`,
        `- **Type:** ${c.type}`,
        `- **Notebook:** ${c.notebook?.name ?? 'Uncategorized'}`,
        `- **Captured:** ${c.captured_at}`,
        c.source_url ? `- **Source:** ${c.source_url}` : '',
        c.key_concepts.length ? `- **Concepts:** ${c.key_concepts.join(', ')}` : '',
        '',
        c.summary ? `## Summary\n${c.summary}\n` : '',
        c.visual_explanation ? `## Visual Explanation\n${c.visual_explanation}\n` : '',
        c.extracted_text ? `## Extracted Text (OCR)\n${c.extracted_text}\n` : '',
        c.raw_content ? `## Original Content\n${c.raw_content}\n` : '',
        `<!-- Searchable index: ${buildSearchableCaptureText(c).slice(0, 120)} -->`,
      ].filter(Boolean);
      return lines.join('\n');
    })
    .join('\n\n---\n\n');
}
