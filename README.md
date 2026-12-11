# Recallify — Personal Digital Memory

Recallify captures screenshots, highlights, webpages, and quick notes, studies their contents using multimodal AI (including full visual understanding + OCR for images), organizes them into notebooks automatically, and lets you recall everything via natural-language semantic search — online or offline.

## Architecture

- **`apps/web`**: Next.js App Router dashboard + API routes + IndexedDB (`Dexie`) offline store & sync engine
- **`apps/extension`**: Chrome Manifest V3 extension (highlights, `@mozilla/readability` webpage clipper, visible/region screenshot capture, quick notes)
- **`packages/ai`**: Hybrid `AIOrchestrator` (`CloudGeminiProvider` online -> `LocalOllamaProvider` offline -> `tesseract.js` safety net)
- **`packages/db`**: Typed Supabase client, notebook auto-categorization, Storage uploads, and `pgvector` hybrid search
- **`packages/shared`**: Domain types, Zod validation schemas, text chunking, and cosine similarity helpers
- **`supabase/migrations/0001_initial_schema.sql`**: PostgreSQL + `pgvector` schema, RLS policies, Storage bucket, and `match_captures` hybrid search RPC

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment (optional for Local-First mode, required for Cloud AI & Supabase Sync):**
   Copy `.env.example` to `apps/web/.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   Run `supabase/migrations/0001_initial_schema.sql` in your Supabase SQL Editor.

3. **Optional Offline Local LLM Setup (Ollama):**
   ```bash
   ollama pull qwen2.5vl:7b
   ollama pull llama3.2:latest
   ollama pull nomic-embed-text
   ```

4. **Run the Web App:**
   ```bash
   npm run dev
   ```

5. **Build & Load the Chrome Extension:**
   ```bash
   npm run build --workspace=apps/extension
   ```
   Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `apps/extension/dist`.
