import { AIOrchestrator } from '@recallify/ai';
import {
  buildSearchableCaptureText,
  extractDomain,
  type Capture,
  type CaptureType,
  type Notebook,
  type SearchFilters,
  type SearchResult,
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
  type: CaptureType;
  title?: string;
  raw_content?: string | null;
  extracted_text?: string | null;
  source_url?: string | null;
  notebook_id?: string | null;
  image_base64?: string | null;
  image_mime_type?: string | null;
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

        // Cache into IndexedDB for instant offline availability
        await localDb.notebooks.bulkPut(
          notebooks.map((n) => ({ ...n, sync_status: 'synced' as const }))
        );
        await localDb.captures.bulkPut(
          captures.map((c) => ({ ...c, sync_status: 'synced' as const }))
        );

        const localCaps = await localDb.captures.orderBy('captured_at').reverse().toArray();
        return { captures: localCaps, notebooks, source: 'cloud' };
      }
    } catch {
      // Fall back to local IndexedDB cache
    }
  }

  const notebooks = await ensureLocalStarterNotebooks();
  const captures = await localDb.captures.orderBy('captured_at').reverse().toArray();
  const nbMap = new Map(notebooks.map((n) => [n.id, n]));
  const enriched = captures.map((c) => ({
    ...c,
    notebook: c.notebook_id ? nbMap.get(c.notebook_id) ?? null : null,
  }));

  return { captures: enriched, notebooks, source: 'local' };
}

export async function createCaptureWithAI(
  payload: CreateCapturePayload,
  accessToken: string | null
): Promise<LocalCapture> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const aiSettings = loadClientAISettings();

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
      if (analyzeRes.ok) {
        aiResult = await analyzeRes.json();
      }
    } catch {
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
  const localCapture: LocalCapture = {
    id: crypto.randomUUID(),
    user_id: 'local-user',
    notebook_id: assignedNotebook.id,
    notebook: assignedNotebook,
    type: payload.type,
    title: payload.title?.trim() || aiResult.analysis.title,
    raw_content: payload.raw_content ?? null,
    extracted_text: aiResult.analysis.ocr_text ?? payload.extracted_text ?? null,
    visual_explanation: aiResult.analysis.visual_explanation,
    summary: aiResult.analysis.summary,
    key_concepts: aiResult.analysis.key_concepts,
    source_url: payload.source_url ?? null,
    source_domain: extractDomain(payload.source_url),
    screenshot_path: null,
    screenshot_url: payload.image_base64 ?? null,
    image_data_url: payload.image_base64 ?? null,
    captured_at: now,
    ai_provider: aiResult.providerUsed,
    needs_visual_analysis: aiResult.needsVisualAnalysis,
    processing_status: 'completed',
    local_embedding: aiResult.localEmbedding,
    sync_status: aiResult.needsVisualAnalysis ? 'needs_upgrade' : 'local_processed',
    created_at: now,
    updated_at: now,
  };

  await localDb.captures.put(localCapture);
  return localCapture;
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
  const imageBase64 = capture.image_data_url || capture.screenshot_url;
  if (!imageBase64) return capture;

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
        textContent: capture.raw_content,
        sourceUrl: capture.source_url,
        imageBase64,
        existingNotebooks: notebooks.map((n) => n.name),
        isOnline: true,
        aiSettings,
      }),
    });
    if (res.ok) aiResult = await res.json();
  }

  if (!aiResult) {
    const orchestrator = new AIOrchestrator(aiSettings);
    aiResult = await orchestrator.processCapture({
      type: capture.type,
      titleHint: capture.title,
      textContent: capture.raw_content,
      sourceUrl: capture.source_url,
      imageBase64,
      existingNotebooks: notebooks.map((n) => n.name),
      isOnline,
    });
  }

  const updated: LocalCapture = {
    ...capture,
    title: aiResult.analysis.title,
    summary: aiResult.analysis.summary,
    visual_explanation: aiResult.analysis.visual_explanation,
    extracted_text: aiResult.analysis.ocr_text ?? capture.extracted_text,
    key_concepts: aiResult.analysis.key_concepts,
    ai_provider: aiResult.providerUsed,
    needs_visual_analysis: aiResult.needsVisualAnalysis,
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
