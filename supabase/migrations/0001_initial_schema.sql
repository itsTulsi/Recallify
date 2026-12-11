-- Recallify Initial Database Schema
-- Requires PostgreSQL 15+ with pgvector extension (standard on Supabase)

create extension if not exists pgcrypto;
create extension if not exists vector;

-- Enums
do $$ begin
  create type capture_type as enum ('screenshot', 'highlight', 'webpage', 'note');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type ai_provider_type as enum ('cloud', 'local', 'fallback', 'none');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type processing_status as enum ('pending', 'processing', 'completed', 'failed');
exception
  when duplicate_object then null;
end $$;

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Notebooks table
create table if not exists public.notebooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  icon text not null default 'folder',
  color text not null default '#6366f1',
  is_ai_generated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_notebooks_user_name_unique
  on public.notebooks (user_id, lower(name));

create trigger trg_notebooks_updated_at
  before update on public.notebooks
  for each row execute function public.set_updated_at();

-- Captures table
create table if not exists public.captures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notebook_id uuid references public.notebooks(id) on delete set null,
  type capture_type not null,
  title text not null default 'Untitled Capture',
  raw_content text,
  extracted_text text,
  visual_explanation text,
  summary text,
  key_concepts text[] not null default '{}',
  source_url text,
  source_domain text,
  screenshot_path text,
  captured_at timestamptz not null default now(),
  ai_provider ai_provider_type not null default 'none',
  needs_visual_analysis boolean not null default false,
  processing_status processing_status not null default 'pending',
  embedding vector(768),
  search_tsv tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_captures_user_captured_at
  on public.captures (user_id, captured_at desc);

create index if not exists idx_captures_notebook_id
  on public.captures (notebook_id);

create index if not exists idx_captures_type
  on public.captures (user_id, type);

create index if not exists idx_captures_key_concepts
  on public.captures using gin (key_concepts);

create index if not exists idx_captures_search_tsv
  on public.captures using gin (search_tsv);

create index if not exists idx_captures_embedding_hnsw
  on public.captures using hnsw (embedding vector_cosine_ops);

create or replace function public.captures_update_search_tsv()
returns trigger
language plpgsql
as $$
begin
  new.search_tsv :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(array_to_string(new.key_concepts, ' '), '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.summary, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.visual_explanation, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.extracted_text, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(new.raw_content, '')), 'D');
  return new;
end;
$$;

create trigger trg_captures_search_tsv
  before insert or update on public.captures
  for each row execute function public.captures_update_search_tsv();

create trigger trg_captures_updated_at
  before update on public.captures
  for each row execute function public.set_updated_at();

-- Chunk-level embeddings for long webpages/documents
create table if not exists public.capture_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  capture_id uuid not null references public.captures(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  embedding vector(768) not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_capture_chunks_capture_id
  on public.capture_chunks (capture_id, chunk_index);

create index if not exists idx_capture_chunks_embedding_hnsw
  on public.capture_chunks using hnsw (embedding vector_cosine_ops);

-- Row-Level Security
alter table public.notebooks enable row level security;
alter table public.captures enable row level security;
alter table public.capture_chunks enable row level security;

create policy "notebooks_owner_all"
  on public.notebooks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "captures_owner_all"
  on public.captures for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "capture_chunks_owner_all"
  on public.capture_chunks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Storage bucket for screenshots
insert into storage.buckets (id, name, public)
values ('screenshots', 'screenshots', false)
on conflict (id) do nothing;

create policy "screenshots_owner_select"
  on storage.objects for select
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "screenshots_owner_insert"
  on storage.objects for insert
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "screenshots_owner_delete"
  on storage.objects for delete
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- Hybrid semantic + keyword search RPC
create or replace function public.match_captures(
  query_text text,
  query_embedding vector(768) default null,
  match_count int default 20,
  filter_notebook_id uuid default null,
  filter_type capture_type default null,
  filter_concept text default null,
  filter_from timestamptz default null,
  filter_to timestamptz default null
)
returns table (
  id uuid,
  user_id uuid,
  notebook_id uuid,
  type capture_type,
  title text,
  raw_content text,
  extracted_text text,
  visual_explanation text,
  summary text,
  key_concepts text[],
  source_url text,
  source_domain text,
  screenshot_path text,
  captured_at timestamptz,
  ai_provider ai_provider_type,
  needs_visual_analysis boolean,
  processing_status processing_status,
  created_at timestamptz,
  updated_at timestamptz,
  score double precision,
  match_source text,
  matched_snippet text
)
language sql
stable
as $$
  with ts_query as (
    select nullif(trim(query_text), '') as raw_q,
           case
             when nullif(trim(query_text), '') is null then null
             else websearch_to_tsquery('english', query_text)
           end as tsq
  ),
  chunk_scores as (
    select
      cc.capture_id,
      max(1 - (cc.embedding <=> query_embedding)) as best_chunk_sim,
      (array_agg(cc.content order by (cc.embedding <=> query_embedding) asc))[1] as best_chunk_text
    from public.capture_chunks cc
    where query_embedding is not null
      and cc.user_id = auth.uid()
    group by cc.capture_id
  ),
  scored as (
    select
      c.*,
      case
        when query_embedding is null then 0::double precision
        else greatest(
          coalesce(1 - (c.embedding <=> query_embedding), 0::double precision),
          coalesce(cs.best_chunk_sim, 0::double precision)
        )
      end as semantic_score,
      case
        when tq.tsq is null then 0::double precision
        else least(1.0::double precision, coalesce(ts_rank_cd(c.search_tsv, tq.tsq), 0::double precision))
      end as keyword_score,
      coalesce(cs.best_chunk_text, c.summary, left(coalesce(c.visual_explanation, c.extracted_text, c.raw_content, ''), 240)) as snippet
    from public.captures c
    cross join ts_query tq
    left join chunk_scores cs on cs.capture_id = c.id
    where c.user_id = auth.uid()
      and (filter_notebook_id is null or c.notebook_id = filter_notebook_id)
      and (filter_type is null or c.type = filter_type)
      and (filter_concept is null or filter_concept = any(c.key_concepts))
      and (filter_from is null or c.captured_at >= filter_from)
      and (filter_to is null or c.captured_at <= filter_to)
  )
  select
    s.id,
    s.user_id,
    s.notebook_id,
    s.type,
    s.title,
    s.raw_content,
    s.extracted_text,
    s.visual_explanation,
    s.summary,
    s.key_concepts,
    s.source_url,
    s.source_domain,
    s.screenshot_path,
    s.captured_at,
    s.ai_provider,
    s.needs_visual_analysis,
    s.processing_status,
    s.created_at,
    s.updated_at,
    case
      when query_embedding is not null and s.keyword_score > 0 then (0.72 * s.semantic_score + 0.28 * s.keyword_score)
      when query_embedding is not null then s.semantic_score
      else s.keyword_score
    end as score,
    case
      when s.semantic_score > 0.2 and s.keyword_score > 0 then 'hybrid'
      when query_embedding is not null and s.semantic_score > 0 then 'semantic'
      else 'keyword'
    end as match_source,
    s.snippet as matched_snippet
  from scored s
  where (query_embedding is not null and s.semantic_score > 0.18)
     or s.keyword_score > 0
  order by score desc, s.captured_at desc
  limit greatest(1, least(match_count, 50));
$$;
