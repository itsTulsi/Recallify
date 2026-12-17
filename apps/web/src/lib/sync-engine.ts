import type { AIAnalysisResult, AIProviderType } from '@recallify/shared';
import { localDb, resolveOrCreateLocalNotebook, type LocalCapture } from './local-db';
import { loadClientAISettings } from './settings';

export interface SyncReport {
  uploaded: number;
  upgraded: number;
  failed: number;
}

/**
 * Returns true if a capture still needs AI upgrading (offline fallback) or DB sync.
 */
export function isCaptureQueued(cap: LocalCapture, isSignedIn: boolean): boolean {
  if (isSignedIn) return cap.sync_status !== 'synced';
  return (
    cap.needs_visual_analysis ||
    cap.sync_status === 'needs_upgrade' ||
    cap.ai_provider === 'fallback' ||
    cap.ai_provider === 'none'
  );
}

/**
 * Processes queued offline captures when connectivity returns:
 * - When signed in: syncs notebooks & uploads/processes captures in PostgreSQL + pgvector.
 * - In Local Workspace Mode (no accessToken): automatically upgrades queued screenshots
 *   via Cloud Multimodal AI (`/api/captures/analyze`) so visual explanations & summaries fill in.
 */
export async function syncPendingCaptures(accessToken: string | null): Promise<SyncReport> {
  const report: SyncReport = { uploaded: 0, upgraded: 0, failed: 0 };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return report;
  }

  const aiSettings = loadClientAISettings();
  if (aiSettings.autoUpgradeOnReconnect === false && !accessToken) {
    return report;
  }

  // 1. Authenticated PostgreSQL sync path
  if (accessToken) {
    const pendingNotebooks = await localDb.notebooks
      .where('sync_status')
      .anyOf(['pending_upload', 'local_processed'])
      .toArray();

    for (const nb of pendingNotebooks) {
      try {
        const res = await fetch('/api/notebooks', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            id: nb.id,
            name: nb.name,
            description: nb.description,
            icon: nb.icon,
            color: nb.color,
            is_ai_generated: nb.is_ai_generated,
          }),
        });
        if (res.ok) {
          await localDb.notebooks.update(nb.id, { sync_status: 'synced' });
        }
      } catch {
        // Retry next sync cycle
      }
    }

    const pendingCaptures = await localDb.captures
      .where('sync_status')
      .anyOf(['pending_upload', 'local_processed', 'needs_upgrade'])
      .toArray();

    for (const cap of pendingCaptures) {
      try {
        const res = await fetch('/api/captures', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            id: cap.id,
            type: cap.type,
            title: cap.title,
            raw_content: cap.raw_content,
            extracted_text: cap.extracted_text,
            source_url: cap.source_url,
            captured_at: cap.captured_at,
            notebook_id: cap.notebook_id,
            image_base64: cap.image_data_url ?? null,
            image_mime_type: 'image/png',
            ai_settings: aiSettings,
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as { capture?: Partial<LocalCapture> };
          const wasUpgraded = cap.needs_visual_analysis && data.capture?.ai_provider === 'cloud';
          await localDb.captures.update(cap.id, {
            ...data.capture,
            sync_status: 'synced',
          });
          report.uploaded += 1;
          if (wasUpgraded) report.upgraded += 1;
        } else {
          report.failed += 1;
        }
      } catch {
        report.failed += 1;
      }
    }

    return report;
  }

  // 2. Local Workspace Mode (no DB account): auto-upgrade queued offline items with Cloud AI
  const allLocalCaptures = await localDb.captures.toArray();
  const queuedForUpgrade = allLocalCaptures.filter((cap) => isCaptureQueued(cap, false));

  if (queuedForUpgrade.length === 0) return report;

  const existingNotebooks = await localDb.notebooks.toArray();

  for (const cap of queuedForUpgrade) {
    try {
      const res = await fetch('/api/captures/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: cap.type,
          titleHint: cap.title,
          textContent: cap.raw_content ?? cap.extracted_text,
          sourceUrl: cap.source_url,
          imageBase64: cap.image_data_url ?? cap.screenshot_url ?? null,
          imageMimeType: 'image/png',
          existingNotebooks: existingNotebooks.map((n) => n.name),
          isOnline: true,
          aiSettings,
        }),
      });

      if (!res.ok) {
        report.failed += 1;
        continue;
      }

      const analyzed = (await res.json()) as {
        analysis: AIAnalysisResult;
        providerUsed: AIProviderType;
        needsVisualAnalysis: boolean;
      };

      if (analyzed.providerUsed !== 'fallback' && !analyzed.needsVisualAnalysis) {
        const nb = await resolveOrCreateLocalNotebook(analyzed.analysis.suggested_notebook);
        await localDb.captures.update(cap.id, {
          title: analyzed.analysis.title,
          summary: analyzed.analysis.summary,
          visual_explanation: analyzed.analysis.visual_explanation,
          extracted_text: analyzed.analysis.ocr_text ?? cap.extracted_text,
          key_concepts: analyzed.analysis.key_concepts,
          notebook_id: cap.notebook_id ?? nb.id,
          ai_provider: analyzed.providerUsed,
          needs_visual_analysis: false,
          sync_status: 'local_processed',
          updated_at: new Date().toISOString(),
        });
        report.upgraded += 1;
      } else {
        report.failed += 1;
      }
    } catch {
      report.failed += 1;
    }
  }

  return report;
}
