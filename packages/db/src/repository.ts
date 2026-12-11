import type { SupabaseClient } from '@supabase/supabase-js';
import type { Capture, Notebook, SearchFilters, SearchResult } from '@recallify/shared';

const NOTEBOOK_PALETTE = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];

export function pickNotebookColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return NOTEBOOK_PALETTE[hash % NOTEBOOK_PALETTE.length] ?? '#6366f1';
}

export async function listNotebooks(supabase: SupabaseClient): Promise<Notebook[]> {
  const { data, error } = await supabase
    .from('notebooks')
    .select('*')
    .order('name', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Notebook[];
}

export async function resolveOrCreateNotebook(
  supabase: SupabaseClient,
  userId: string,
  notebookName: string
): Promise<Notebook> {
  const cleanName = notebookName.trim().slice(0, 80) || 'General';
  const existing = await listNotebooks(supabase);
  const match = existing.find((n) => n.name.toLowerCase() === cleanName.toLowerCase());
  if (match) return match;

  const { data, error } = await supabase
    .from('notebooks')
    .insert({
      user_id: userId,
      name: cleanName,
      color: pickNotebookColor(cleanName),
      icon: 'sparkles',
      is_ai_generated: true,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as Notebook;
}

export async function listCaptures(
  supabase: SupabaseClient,
  filters?: SearchFilters
): Promise<Capture[]> {
  let query = supabase
    .from('captures')
    .select('*, notebook:notebooks(*)')
    .order('captured_at', { ascending: false })
    .limit(filters?.limit ?? 50);

  if (filters?.notebook_id) query = query.eq('notebook_id', filters.notebook_id);
  if (filters?.type) query = query.eq('type', filters.type);
  if (filters?.concept) query = query.contains('key_concepts', [filters.concept]);
  if (filters?.from_date) query = query.gte('captured_at', filters.from_date);
  if (filters?.to_date) query = query.lte('captured_at', filters.to_date);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Capture[];
}

export async function getCaptureById(
  supabase: SupabaseClient,
  id: string
): Promise<Capture | null> {
  const { data, error } = await supabase
    .from('captures')
    .select('*, notebook:notebooks(*)')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return (data as Capture | null) ?? null;
}

export async function saveCaptureChunks(
  supabase: SupabaseClient,
  userId: string,
  captureId: string,
  chunks: Array<{ chunk_index: number; content: string; embedding: number[] }>
): Promise<void> {
  await supabase.from('capture_chunks').delete().eq('capture_id', captureId);
  if (chunks.length === 0) return;

  const rows = chunks.map((chunk) => ({
    user_id: userId,
    capture_id: captureId,
    chunk_index: chunk.chunk_index,
    content: chunk.content,
    embedding: chunk.embedding,
  }));

  const { error } = await supabase.from('capture_chunks').insert(rows);
  if (error) throw error;
}

export async function hybridSearchCaptures(
  supabase: SupabaseClient,
  params: {
    queryText: string;
    queryEmbedding: number[] | null;
    filters?: SearchFilters;
  }
): Promise<SearchResult[]> {
  const { data, error } = await supabase.rpc('match_captures', {
    query_text: params.queryText,
    query_embedding: params.queryEmbedding,
    match_count: params.filters?.limit ?? 20,
    filter_notebook_id: params.filters?.notebook_id ?? null,
    filter_type: params.filters?.type ?? null,
    filter_concept: params.filters?.concept ?? null,
    filter_from: params.filters?.from_date ?? null,
    filter_to: params.filters?.to_date ?? null,
  });

  if (error) throw error;

  type RpcRow = Capture & {
    score: number;
    match_source: 'semantic' | 'keyword' | 'hybrid';
    matched_snippet?: string;
  };

  return ((data ?? []) as RpcRow[]).map((row) => ({
    capture: row,
    score: row.score,
    match_source: row.match_source,
    matched_snippet: row.matched_snippet,
  }));
}

export async function uploadScreenshot(
  supabase: SupabaseClient,
  userId: string,
  captureId: string,
  bytes: Uint8Array,
  mimeType = 'image/png'
): Promise<string> {
  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
  const path = `${userId}/${captureId}.${ext}`;
  const { error } = await supabase.storage
    .from('screenshots')
    .upload(path, bytes, { contentType: mimeType, upsert: true });

  if (error) throw error;
  return path;
}

export async function getScreenshotSignedUrl(
  supabase: SupabaseClient,
  path: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from('screenshots')
    .createSignedUrl(path, expiresInSeconds);

  if (error) return null;
  return data.signedUrl;
}
