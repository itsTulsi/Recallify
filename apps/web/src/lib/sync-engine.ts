import { localDb, type LocalCapture } from './local-db';
import { loadClientAISettings } from './settings';

export interface SyncReport {
  uploaded: number;
  upgraded: number;
  failed: number;
}

/**
 * Syncs pending offline captures and notebooks to Supabase when online and authenticated,
 * and upgrades any Tesseract-only or local-only captures with Cloud Multimodal AI + canonical embeddings.
 */
export async function syncPendingCaptures(accessToken: string | null): Promise<SyncReport> {
  const report: SyncReport = { uploaded: 0, upgraded: 0, failed: 0 };
  if (!accessToken || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return report;
  }

  const aiSettings = loadClientAISettings();

  // 1. Sync pending notebooks first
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

  // 2. Sync pending captures & upgrade needs_visual_analysis items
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
