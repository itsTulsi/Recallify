import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { computeNextReviewSM2, sortNotebooks, type Capture, type Flashcard, type Notebook, type ReviewRating, type SearchFilters, type SearchResult } from '@recallify/shared';
import { getPool, toSqlVector } from './client';
import { getScreenshotApiUrl } from './storage';

const NOTEBOOK_PALETTE = ['#1a66ff', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];

export function pickNotebookColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return NOTEBOOK_PALETTE[hash % NOTEBOOK_PALETTE.length] ?? '#1a66ff';
}

export async function listNotebooks(userId: string, pool: Pool = getPool()): Promise<Notebook[]> {
  const { rows } = await pool.query<Notebook>(
    `select id, user_id, name, description, icon, color, is_ai_generated, share_slug, is_public, shared_at, created_at, updated_at
     from public.notebooks
     where user_id = $1
     order by lower(name) asc, id asc`,
    [userId]
  );
  return sortNotebooks(rows);
}

export async function upsertNotebook(
  userId: string,
  input: {
    id?: string;
    name: string;
    description?: string | null;
    icon?: string;
    color?: string;
    is_ai_generated?: boolean;
  },
  pool: Pool = getPool()
): Promise<Notebook> {
  const cleanName = input.name.trim().slice(0, 80) || 'General';
  if (input.id) {
    const { rows } = await pool.query<Notebook>(
      `insert into public.notebooks (id, user_id, name, description, icon, color, is_ai_generated)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (id) do update set
         name = excluded.name,
         description = excluded.description,
         icon = excluded.icon,
         color = excluded.color
       returning *`,
      [
        input.id,
        userId,
        cleanName,
        input.description ?? null,
        input.icon ?? 'folder',
        input.color ?? pickNotebookColor(cleanName),
        input.is_ai_generated ?? false,
      ]
    );
    return rows[0]!;
  }

  const { rows } = await pool.query<Notebook>(
    `insert into public.notebooks (user_id, name, description, icon, color, is_ai_generated)
     values ($1, $2, $3, $4, $5, $6)
     returning *`,
    [
      userId,
      cleanName,
      input.description ?? null,
      input.icon ?? 'folder',
      input.color ?? pickNotebookColor(cleanName),
      input.is_ai_generated ?? false,
    ]
  );
  return rows[0]!;
}

export async function deleteNotebookById(
  userId: string,
  notebookId: string,
  pool: Pool = getPool()
): Promise<void> {
  await pool.query(`delete from public.notebooks where id = $1 and user_id = $2`, [
    notebookId,
    userId,
  ]);
}

export async function resolveOrCreateNotebook(
  userId: string,
  notebookName: string,
  pool: Pool = getPool()
): Promise<Notebook> {
  const cleanName = notebookName.trim().slice(0, 80) || 'General';
  const existing = await listNotebooks(userId, pool);
  const match = existing.find((n) => n.name.toLowerCase() === cleanName.toLowerCase());
  if (match) return match;

  return upsertNotebook(
    userId,
    {
      name: cleanName,
      color: pickNotebookColor(cleanName),
      icon: 'sparkles',
      is_ai_generated: true,
    },
    pool
  );
}

interface CaptureDbRow extends Capture {
  nb_id?: string | null;
  nb_user_id?: string | null;
  nb_name?: string | null;
  nb_description?: string | null;
  nb_icon?: string | null;
  nb_color?: string | null;
  nb_is_ai_generated?: boolean | null;
  nb_created_at?: string | null;
  nb_updated_at?: string | null;
}

function hydrateCaptureRow(row: CaptureDbRow): Capture {
  const notebook: Notebook | null = row.nb_id
    ? {
        id: row.nb_id,
        user_id: row.nb_user_id!,
        name: row.nb_name!,
        description: row.nb_description ?? null,
        icon: row.nb_icon ?? 'folder',
        color: row.nb_color ?? '#1a66ff',
        is_ai_generated: Boolean(row.nb_is_ai_generated),
        created_at: row.nb_created_at!,
        updated_at: row.nb_updated_at!,
      }
    : null;

  return {
    id: row.id,
    user_id: row.user_id,
    notebook_id: row.notebook_id,
    type: row.type,
    title: row.title,
    raw_content: row.raw_content,
    extracted_text: row.extracted_text,
    visual_explanation: row.visual_explanation,
    visual_regions: Array.isArray(row.visual_regions) ? row.visual_regions : [],
    summary: row.summary,
    key_concepts: row.key_concepts ?? [],
    source_url: row.source_url,
    source_domain: row.source_domain,
    screenshot_path: row.screenshot_path,
    screenshot_url: getScreenshotApiUrl(row.screenshot_path),
    captured_at: row.captured_at,
    ai_provider: row.ai_provider,
    needs_visual_analysis: row.needs_visual_analysis,
    processing_status: row.processing_status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    notebook,
  };
}

export async function listCaptures(
  userId: string,
  filters?: SearchFilters,
  pool: Pool = getPool()
): Promise<Capture[]> {
  const conditions: string[] = ['c.user_id = $1'];
  const values: unknown[] = [userId];

  if (filters?.notebook_id) {
    values.push(filters.notebook_id);
    conditions.push(`c.notebook_id = $${values.length}`);
  }
  if (filters?.type) {
    values.push(filters.type);
    conditions.push(`c.type = $${values.length}::capture_type`);
  }
  if (filters?.concept) {
    values.push(filters.concept);
    conditions.push(`$${values.length} = any(c.key_concepts)`);
  }
  if (filters?.from_date) {
    values.push(filters.from_date);
    conditions.push(`c.captured_at >= $${values.length}`);
  }
  if (filters?.to_date) {
    values.push(filters.to_date);
    conditions.push(`c.captured_at <= $${values.length}`);
  }

  values.push(filters?.limit ?? 100);
  const limitIdx = values.length;

  const { rows } = await pool.query<CaptureDbRow>(
    `select
       c.id, c.user_id, c.notebook_id, c.type, c.title, c.raw_content,
       c.extracted_text, c.visual_explanation, c.visual_regions, c.summary, c.key_concepts,
       c.source_url, c.source_domain, c.screenshot_path, c.captured_at,
       c.ai_provider, c.needs_visual_analysis, c.processing_status,
       c.created_at, c.updated_at,
       n.id as nb_id, n.user_id as nb_user_id, n.name as nb_name,
       n.description as nb_description, n.icon as nb_icon, n.color as nb_color,
       n.is_ai_generated as nb_is_ai_generated, n.created_at as nb_created_at,
       n.updated_at as nb_updated_at
     from public.captures c
     left join public.notebooks n on n.id = c.notebook_id
     where ${conditions.join(' and ')}
     order by c.captured_at desc
     limit $${limitIdx}`,
    values
  );

  return rows.map(hydrateCaptureRow);
}

export async function getCaptureById(
  userId: string,
  id: string,
  pool: Pool = getPool()
): Promise<Capture | null> {
  const { rows } = await pool.query<CaptureDbRow>(
    `select
       c.id, c.user_id, c.notebook_id, c.type, c.title, c.raw_content,
       c.extracted_text, c.visual_explanation, c.visual_regions, c.summary, c.key_concepts,
       c.source_url, c.source_domain, c.screenshot_path, c.captured_at,
       c.ai_provider, c.needs_visual_analysis, c.processing_status,
       c.created_at, c.updated_at,
       n.id as nb_id, n.user_id as nb_user_id, n.name as nb_name,
       n.description as nb_description, n.icon as nb_icon, n.color as nb_color,
       n.is_ai_generated as nb_is_ai_generated, n.created_at as nb_created_at,
       n.updated_at as nb_updated_at
     from public.captures c
     left join public.notebooks n on n.id = c.notebook_id
     where c.id = $1 and c.user_id = $2
     limit 1`,
    [id, userId]
  );

  return rows[0] ? hydrateCaptureRow(rows[0]) : null;
}

export async function upsertCapture(
  row: {
    id: string;
    user_id: string;
    notebook_id: string | null;
    type: Capture['type'];
    title: string;
    raw_content: string | null;
    extracted_text: string | null;
    visual_explanation: string | null;
    visual_regions?: Capture['visual_regions'];
    summary: string | null;
    key_concepts: string[];
    source_url: string | null;
    source_domain: string | null;
    screenshot_path: string | null;
    captured_at: string;
    ai_provider: Capture['ai_provider'];
    needs_visual_analysis: boolean;
    processing_status: Capture['processing_status'];
    embedding: number[] | null;
  },
  pool: Pool = getPool()
): Promise<Capture> {
  const vec = toSqlVector(row.embedding);

  await pool.query(
    `insert into public.captures (
       id, user_id, notebook_id, type, title, raw_content, extracted_text,
       visual_explanation, visual_regions, summary, key_concepts, source_url, source_domain,
       screenshot_path, captured_at, ai_provider, needs_visual_analysis,
       processing_status, embedding
     ) values (
       $1, $2, $3, $4::capture_type, $5, $6, $7,
       $8, $9::jsonb, $10, $11, $12, $13,
       $14, $15, $16::ai_provider_type, $17,
       $18::processing_status, $19::vector
     )
     on conflict (id) do update set
       notebook_id = excluded.notebook_id,
       title = excluded.title,
       raw_content = excluded.raw_content,
       extracted_text = excluded.extracted_text,
       visual_explanation = excluded.visual_explanation,
       visual_regions = excluded.visual_regions,
       summary = excluded.summary,
       key_concepts = excluded.key_concepts,
       source_url = excluded.source_url,
       source_domain = excluded.source_domain,
       screenshot_path = coalesce(excluded.screenshot_path, public.captures.screenshot_path),
       ai_provider = excluded.ai_provider,
       needs_visual_analysis = excluded.needs_visual_analysis,
       processing_status = excluded.processing_status,
       embedding = coalesce(excluded.embedding, public.captures.embedding)`,
    [
      row.id,
      row.user_id,
      row.notebook_id,
      row.type,
      row.title,
      row.raw_content,
      row.extracted_text,
      row.visual_explanation,
      JSON.stringify(row.visual_regions ?? []),
      row.summary,
      row.key_concepts,
      row.source_url,
      row.source_domain,
      row.screenshot_path,
      row.captured_at,
      row.ai_provider,
      row.needs_visual_analysis,
      row.processing_status,
      vec,
    ]
  );

  const saved = await getCaptureById(row.user_id, row.id, pool);
  if (!saved) throw new Error('Failed to load saved capture.');
  return saved;
}

export async function updateCaptureById(
  userId: string,
  id: string,
  updates: {
    title?: string;
    raw_content?: string | null;
    extracted_text?: string | null;
    visual_explanation?: string | null;
    summary?: string | null;
    key_concepts?: string[];
    notebook_id?: string | null;
  },
  pool: Pool = getPool()
): Promise<Capture | null> {
  const fields: string[] = [];
  const values: unknown[] = [];

  const entries = Object.entries(updates).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return getCaptureById(userId, id, pool);

  for (const [key, val] of entries) {
    values.push(val);
    fields.push(`${key} = $${values.length}`);
  }

  values.push(id, userId);
  await pool.query(
    `update public.captures
     set ${fields.join(', ')}
     where id = $${values.length - 1} and user_id = $${values.length}`,
    values
  );

  return getCaptureById(userId, id, pool);
}

export async function deleteCaptureById(
  userId: string,
  id: string,
  pool: Pool = getPool()
): Promise<void> {
  await pool.query(`delete from public.captures where id = $1 and user_id = $2`, [id, userId]);
}

export async function saveCaptureChunks(
  userId: string,
  captureId: string,
  chunks: Array<{ chunk_index: number; content: string; embedding: number[] }>,
  pool: Pool = getPool()
): Promise<void> {
  await pool.query(`delete from public.capture_chunks where capture_id = $1 and user_id = $2`, [
    captureId,
    userId,
  ]);
  if (chunks.length === 0) return;

  for (const chunk of chunks) {
    const vec = toSqlVector(chunk.embedding);
    if (!vec) continue;
    await pool.query(
      `insert into public.capture_chunks (user_id, capture_id, chunk_index, content, embedding)
       values ($1, $2, $3, $4, $5::vector)`,
      [userId, captureId, chunk.chunk_index, chunk.content, vec]
    );
  }
}

export async function hybridSearchCaptures(
  userId: string,
  params: {
    queryText: string;
    queryEmbedding: number[] | null;
    filters?: SearchFilters;
  },
  pool: Pool = getPool()
): Promise<SearchResult[]> {
  const vec = toSqlVector(params.queryEmbedding);

  const { rows } = await pool.query<
    Capture & {
      score: number;
      match_source: 'semantic' | 'keyword' | 'hybrid';
      matched_snippet?: string;
    }
  >(
    `select * from public.match_captures(
       $1::uuid,
       $2::text,
       $3::vector,
       $4::int,
       $5::uuid,
       $6::capture_type,
       $7::text,
       $8::timestamptz,
       $9::timestamptz
     )`,
    [
      userId,
      params.queryText,
      vec,
      params.filters?.limit ?? 20,
      params.filters?.notebook_id ?? null,
      params.filters?.type ?? null,
      params.filters?.concept ?? null,
      params.filters?.from_date ?? null,
      params.filters?.to_date ?? null,
    ]
  );

  return rows.map((row) => ({
    capture: {
      ...row,
      screenshot_url: getScreenshotApiUrl(row.screenshot_path),
    },
    score: row.score,
    match_source: row.match_source,
    matched_snippet: row.matched_snippet,
  }));
}

export async function listFlashcards(
  userId: string,
  options?: { captureId?: string; dueOnly?: boolean },
  pool: Pool = getPool()
): Promise<Flashcard[]> {
  const conds = ['f.user_id = $1'];
  const vals: unknown[] = [userId];
  if (options?.captureId) {
    vals.push(options.captureId);
    conds.push(`f.capture_id = $${vals.length}`);
  }
  if (options?.dueOnly) {
    conds.push('f.next_review_at <= now()');
  }

  const { rows } = await pool.query<Flashcard>(
    `select f.*, c.title as capture_title
     from public.flashcards f
     left join public.captures c on c.id = f.capture_id
     where ${conds.join(' and ')}
     order by f.next_review_at asc, f.created_at asc`,
    vals
  );
  return rows;
}

export async function insertFlashcards(
  userId: string,
  captureId: string,
  cards: Array<{ id?: string; question: string; answer: string; hint?: string | null }>,
  pool: Pool = getPool()
): Promise<Flashcard[]> {
  const inserted: Flashcard[] = [];
  for (const card of cards) {
    const id = card.id ?? crypto.randomUUID();
    const { rows } = await pool.query<Flashcard>(
      `insert into public.flashcards (id, user_id, capture_id, question, answer, hint)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (id) do update set
         question = excluded.question,
         answer = excluded.answer,
         hint = excluded.hint
       returning *`,
      [id, userId, captureId, card.question, card.answer, card.hint ?? null]
    );
    if (rows[0]) inserted.push(rows[0]);
  }
  return inserted;
}

export async function reviewFlashcardById(
  userId: string,
  cardId: string,
  rating: ReviewRating,
  pool: Pool = getPool()
): Promise<Flashcard | null> {
  const existing = await pool.query<Flashcard>(
    `select * from public.flashcards where id = $1 and user_id = $2 limit 1`,
    [cardId, userId]
  );
  const current = existing.rows[0];
  if (!current) return null;

  const next = computeNextReviewSM2(current, rating);
  const { rows } = await pool.query<Flashcard>(
    `update public.flashcards
     set ease_factor = $1,
         interval_days = $2,
         repetitions = $3,
         next_review_at = $4,
         last_reviewed_at = $5
     where id = $6 and user_id = $7
     returning *`,
    [
      next.ease_factor,
      next.interval_days,
      next.repetitions,
      next.next_review_at,
      next.last_reviewed_at,
      cardId,
      userId,
    ]
  );
  return rows[0] ?? null;
}

export async function deleteFlashcardById(
  userId: string,
  cardId: string,
  pool: Pool = getPool()
): Promise<void> {
  await pool.query(`delete from public.flashcards where id = $1 and user_id = $2`, [cardId, userId]);
}

export async function toggleNotebookShare(
  userId: string,
  notebookId: string,
  isPublic: boolean,
  pool: Pool = getPool()
): Promise<Notebook | null> {
  const existing = await pool.query<Notebook>(
    `select * from public.notebooks where id = $1 and user_id = $2 limit 1`,
    [notebookId, userId]
  );
  const nb = existing.rows[0];
  if (!nb) return null;

  const slug = nb.share_slug || randomBytes(6).toString('base64url');
  const { rows } = await pool.query<Notebook>(
    `update public.notebooks
     set is_public = $1,
         share_slug = $2,
         shared_at = case when $1 then coalesce(shared_at, now()) else shared_at end
     where id = $3 and user_id = $4
     returning *`,
    [isPublic, slug, notebookId, userId]
  );
  return rows[0] ?? null;
}

export async function getSharedNotebookBySlug(
  slug: string,
  pool: Pool = getPool()
): Promise<{
  notebook: Pick<Notebook, 'id' | 'name' | 'description' | 'color' | 'share_slug' | 'shared_at'> & {
    owner_name: string | null;
  };
  captures: Array<
    Pick<
      Capture,
      | 'id'
      | 'type'
      | 'title'
      | 'summary'
      | 'visual_explanation'
      | 'raw_content'
      | 'extracted_text'
      | 'key_concepts'
      | 'source_url'
      | 'source_domain'
      | 'screenshot_url'
      | 'captured_at'
    >
  >;
} | null> {
  const nbRes = await pool.query<{
    id: string;
    name: string;
    description: string | null;
    color: string;
    share_slug: string | null;
    shared_at: string | null;
    owner_name: string | null;
  }>(
    `select n.id, n.name, n.description, n.color, n.share_slug, n.shared_at, u.name as owner_name
     from public.notebooks n
     join public.users u on u.id = n.user_id
     where n.share_slug = $1 and n.is_public = true
     limit 1`,
    [slug]
  );
  const nb = nbRes.rows[0];
  if (!nb) return null;

  const capRes = await pool.query<Capture>(
    `select id, type, title, summary, visual_explanation, raw_content, extracted_text, key_concepts,
            source_url, source_domain, screenshot_path, captured_at
     from public.captures
     where notebook_id = $1
     order by captured_at desc
     limit 100`,
    [nb.id]
  );

  return {
    notebook: nb,
    captures: capRes.rows.map((c) => ({
      id: c.id,
      type: c.type,
      title: c.title,
      summary: c.summary,
      visual_explanation: c.visual_explanation,
      raw_content: c.raw_content,
      extracted_text: c.extracted_text,
      key_concepts: c.key_concepts ?? [],
      source_url: c.source_url,
      source_domain: c.source_domain,
      screenshot_url: c.screenshot_path
        ? `${getScreenshotApiUrl(c.screenshot_path)}?share=${encodeURIComponent(slug)}`
        : null,
      captured_at: c.captured_at,
    })),
  };
}

export async function isScreenshotInPublicShare(
  slug: string,
  relativePath: string,
  pool: Pool = getPool()
): Promise<boolean> {
  const cleaned = relativePath.replace(/^\/+/, '');
  const { rows } = await pool.query<{ ok: number }>(
    `select 1 as ok
     from public.captures c
     join public.notebooks n on n.id = c.notebook_id
     where n.share_slug = $1
       and n.is_public = true
       and c.screenshot_path = $2
     limit 1`,
    [slug, cleaned]
  );
  return rows.length > 0;
}
