# Recallify — Personal Digital Memory

Recallify captures screenshots, highlights, webpages, and quick notes, studies their contents using multimodal AI (including full visual understanding + OCR for images), organizes them into notebooks automatically, and lets you recall everything via natural-language semantic search — online or offline.

## Architecture

- **`apps/web`**: Next.js App Router light-mode 4-pane workspace + REST API + IndexedDB (`Dexie`) offline store & sync engine
- **`apps/extension`**: Chrome Manifest V3 extension (highlights, `@mozilla/readability` webpage clipper, visible/region screenshot capture, quick notes)
- **`packages/ai`**: Hybrid `AIOrchestrator` (`CloudGeminiProvider` online -> `LocalOllamaProvider` offline -> `tesseract.js` safety net)
- **`packages/db`**: PostgreSQL (`pg`) repository, `pgvector` hybrid search, JWT/scrypt auth, and local disk screenshot storage
- **`packages/shared`**: Domain types, Zod validation schemas, text chunking, and cosine similarity helpers
- **`docker-compose.yml` & `db/migrations/0001_initial_schema.sql`**: Dockerized PostgreSQL 16 + `pgvector` schema and `match_captures` hybrid search function

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Start PostgreSQL + `pgvector` via Docker Compose:**
   ```bash
   docker compose up -d
   ```
   Postgres initializes automatically from `db/migrations/0001_initial_schema.sql`.

3. **Configure environment:**
   Copy `.env.example` to `apps/web/.env.local` and set `DATABASE_URL`, `AUTH_JWT_SECRET`, and `GEMINI_API_KEY`.
   *(If `DATABASE_URL` is omitted, Recallify runs in Local-First IndexedDB Workspace Mode.)*

4. **Optional Offline Local LLM Setup (Ollama):**
   ```bash
   ollama pull qwen2.5vl:7b
   ollama pull llama3.2:latest
   ollama pull nomic-embed-text
   ```

5. **Run the Web App:**
   ```bash
   npm run dev
   ```

6. **Build & Load the Chrome Extension:**
   ```bash
   npm run build --workspace=apps/extension
   ```
   Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `apps/extension/dist`.
