import Dexie, { type Table } from 'dexie';
import {
  buildSearchableCaptureText,
  cosineSimilarity,
  isTimestampInDateBounds,
  sortNotebooks,
  type Capture,
  type Flashcard,
  type Notebook,
  type SearchFilters,
  type SearchResult,
  type SyncStatus,
} from '@recallify/shared';

export interface LocalFlashcard extends Flashcard {
  sync_status: SyncStatus;
}

export interface LocalCapture extends Capture {
  sync_status: SyncStatus;
  image_data_url?: string | null;
  image_hash?: string | null;
  local_embedding?: number[] | null;
}

export interface LocalNotebook extends Notebook {
  sync_status: SyncStatus;
}

class RecallifyDexie extends Dexie {
  captures!: Table<LocalCapture, string>;
  notebooks!: Table<LocalNotebook, string>;
  flashcards!: Table<LocalFlashcard, string>;

  constructor() {
    super('recallify_local_db');
    this.version(1).stores({
      captures: 'id, user_id, notebook_id, type, captured_at, sync_status, *key_concepts',
      notebooks: 'id, user_id, name, sync_status',
    });
    this.version(2).stores({
      captures: 'id, user_id, notebook_id, type, captured_at, sync_status, image_hash, *key_concepts',
      notebooks: 'id, user_id, name, sync_status',
    });
    this.version(3).stores({
      captures: 'id, user_id, notebook_id, type, captured_at, sync_status, image_hash, *key_concepts',
      notebooks: 'id, user_id, name, sync_status',
      flashcards: 'id, user_id, capture_id, next_review_at, sync_status',
    });
  }
}

export const localDb = new RecallifyDexie();

const STARTER_NOTEBOOKS: Array<{ name: string; color: string; icon: string; description: string }> = [
  { name: 'General', color: '#6366f1', icon: 'inbox', description: 'Everyday notes and miscellaneous captures' },
  { name: 'Engineering', color: '#0ea5e9', icon: 'code', description: 'Code snippets, architecture diagrams, and dev docs' },
  { name: 'Research', color: '#10b981', icon: 'book', description: 'Articles, papers, and deep-dive insights' },
  { name: 'Design', color: '#ec4899', icon: 'palette', description: 'UI inspiration, layouts, and visual references' },
];

export async function ensureLocalStarterNotebooks(userId = 'local-user'): Promise<LocalNotebook[]> {
  const existing = (await localDb.notebooks.toArray()).filter((n) => n.user_id === userId);
  if (existing.length > 0) return sortNotebooks(existing);

  const now = new Date().toISOString();
  const seeded: LocalNotebook[] = STARTER_NOTEBOOKS.map((nb) => ({
    id: crypto.randomUUID(),
    user_id: userId,
    name: nb.name,
    description: nb.description,
    icon: nb.icon,
    color: nb.color,
    is_ai_generated: false,
    created_at: now,
    updated_at: now,
    sync_status: 'pending_upload',
  }));

  await localDb.notebooks.bulkPut(seeded);
  return sortNotebooks(seeded);
}

export async function clearCloudCachedWorkspace(): Promise<void> {
  const allCaps = await localDb.captures.toArray();
  const cloudCapIds = allCaps.filter((c) => c.user_id !== 'local-user').map((c) => c.id);
  if (cloudCapIds.length > 0) await localDb.captures.bulkDelete(cloudCapIds);

  const allNbs = await localDb.notebooks.toArray();
  const cloudNbIds = allNbs.filter((n) => n.user_id !== 'local-user').map((n) => n.id);
  if (cloudNbIds.length > 0) await localDb.notebooks.bulkDelete(cloudNbIds);

  const allCards = await localDb.flashcards.toArray();
  const cloudCardIds = allCards.filter((f) => f.user_id !== 'local-user').map((f) => f.id);
  if (cloudCardIds.length > 0) await localDb.flashcards.bulkDelete(cloudCardIds);
}

export async function resolveOrCreateLocalNotebook(
  name: string,
  userId = 'local-user'
): Promise<LocalNotebook> {
  const clean = name.trim().slice(0, 80) || 'General';
  const existing = (await localDb.notebooks.toArray()).filter((n) => n.user_id === userId);
  const found = existing.find((n) => n.name.toLowerCase() === clean.toLowerCase());
  if (found) return found;

  const palette = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const color = palette[clean.length % palette.length] ?? '#6366f1';
  const now = new Date().toISOString();

  const nb: LocalNotebook = {
    id: crypto.randomUUID(),
    user_id: userId,
    name: clean,
    description: 'Auto-created by Recallify AI',
    icon: 'sparkles',
    color,
    is_ai_generated: true,
    created_at: now,
    updated_at: now,
    sync_status: 'pending_upload',
  };
  await localDb.notebooks.put(nb);
  return nb;
}

/**
 * Performs offline-capable hybrid semantic + lexical search across IndexedDB captures.
 */
export async function searchLocalCaptures(
  query: string,
  queryEmbedding: number[] | null,
  filters?: SearchFilters
): Promise<SearchResult[]> {
  const all = await localDb.captures.toArray();
  const notebooks = await localDb.notebooks.toArray();
  const nbMap = new Map(notebooks.map((n) => [n.id, n]));

  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1);

  const results: SearchResult[] = [];

  for (const item of all) {
    if (filters?.notebook_id && item.notebook_id !== filters.notebook_id) continue;
    if (filters?.type && item.type !== filters.type) continue;
    if (filters?.concept && !item.key_concepts.includes(filters.concept)) continue;
    if (!isTimestampInDateBounds(item.captured_at, filters ?? {})) continue;

    const fullText = buildSearchableCaptureText(item).toLowerCase();
    let keywordHits = 0;
    for (const term of terms) {
      if (fullText.includes(term)) keywordHits++;
    }
    const keywordScore = terms.length > 0 ? keywordHits / terms.length : 0;

    const semanticScore =
      queryEmbedding && item.local_embedding && queryEmbedding.length === item.local_embedding.length
        ? Math.max(0, cosineSimilarity(queryEmbedding, item.local_embedding))
        : 0;

    const combined =
      semanticScore > 0 && keywordScore > 0
        ? 0.65 * semanticScore + 0.35 * keywordScore
        : Math.max(semanticScore, keywordScore);

    if (combined > 0.08) {
      const snippet =
        item.summary ||
        item.visual_explanation ||
        item.extracted_text?.slice(0, 220) ||
        item.raw_content?.slice(0, 220) ||
        '';

      results.push({
        capture: {
          ...item,
          notebook: item.notebook_id ? nbMap.get(item.notebook_id) ?? null : null,
        },
        score: combined,
        match_source: 'local',
        matched_snippet: snippet,
      });
    }
  }

  return results
    .sort((a, b) => b.score - a.score || b.capture.captured_at.localeCompare(a.capture.captured_at))
    .slice(0, filters?.limit ?? 20);
}
