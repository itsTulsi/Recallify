# Recallify — Personal Digital Memory & Visual Knowledge OS

Recallify captures **screenshots, cropped desktop regions, highlights, webpages, and quick notes**, studies their contents using multimodal AI (visual understanding + verbatim OCR + LaTeX math + error diagnosis), automatically organizes them into notebooks, and lets you recall anything via natural-language semantic search — online or offline.

- **Live Web App (Vercel + Neon Postgres):** https://recallify-virid.vercel.app
- **Windows Desktop Releases (`v1.0.0`):** https://github.com/itsTulsi/Recallify/releases/tag/v1.0.0

---

## Key Capabilities

- **Multi-Surface Capture:**
  - **Web App:** Quick Notes, Screen-Region Capture (`getDisplayMedia`), Image Upload / Clipboard Paste (`Ctrl+V`), Direct Image URL fetching (PNG/JPG/WebP/GIF), Webpage URL extraction, and Text Highlights.
  - **Chrome Extension (MV3):** Instant background tab screenshots (`Ctrl+Shift+S`), Rectangular Crop (`Crop Region`), **Freeform Lasso Crop** (`Freeform Crop`), `@mozilla/readability` Webpage Clipper, right-click Highlight/Page/Screenshot context menus, sequential queue processing, and SHA-256 duplicate detection.
  - **Windows Desktop App (`apps/desktop`):** System-wide capture across *any* Windows application (IDEs, PDFs, terminals, video calls) via global hotkeys (`Ctrl+Shift+S`, `Ctrl+Shift+A`, `Ctrl+Shift+F`), freeze-frame Rectangular & Freeform snipping overlay, system tray daemon, and desktop notifications.
- **Deep Multimodal Image Understanding (Beyond OCR):**
  - Instead of raw OCR text alone, multimodal AI studies diagrams, charts, UI screens, terminal errors, and handwritten/typeset equations to produce a structured **Visual Study & Explanation** with full **KaTeX/LaTeX** rendering, alongside collapsible **Extracted OCR Text** and conditional **Troubleshooting & Fix Suggestions** whenever code/config/runtime errors appear.
- **Hybrid 3-Tier AI & Offline Queue:**
  - **Online:** Google Gemini (`gemini-3-flash-preview` + `gemini-embedding-001`, 768 dims).
  - **Offline Power-User Mode (Opt-In):** Local Ollama (`qwen2.5vl:7b` / `qwen2.5vl:3b` for vision + text).
  - **Safety Net:** `tesseract.js` OCR + heuristic tagging when offline without Ollama; queued captures automatically auto-upgrade with full multimodal analysis once back online.
- **Views & Organization:**
  - 4-pane workspace (`Sidebar`, `MemoryList`, `MemoryDetail`, `TopBar`), **Large Tiled Gallery** (`/gallery`) grouped under date headers, date-range filtering (`Today`, `Last 7 Days`, `Between Dates`), color-coded Notebooks, clickable Concept Tags, Markdown editing, and Markdown export.
- **Hybrid Semantic Search (`Ctrl+K`):**
  - Combines `pgvector` HNSW cosine similarity (including chunked long webpages via `capture_chunks`) and PostgreSQL `tsvector` full-text search via `public.match_captures`, with client-side IndexedDB fallback when offline.

---

## Monorepo Architecture

```text
Recallify/
├── apps/
│   ├── web/            # Next.js 15 App Router UI + REST API + IndexedDB (Dexie) + sync engine
│   ├── extension/      # Chrome MV3 extension (popup, content scripts, background worker queue)
│   └── desktop/        # Electron Windows app (tray, global hotkeys, freeze-frame snipping overlay)
├── packages/
│   ├── ai/             # AIOrchestrator (Gemini -> Ollama -> Tesseract), LaTeX-safe JSON parser
│   ├── db/             # PostgreSQL (pg) pool + DNS fallback, pgvector search, JWT/scrypt auth, auto-schema
│   └── shared/         # TypeScript types, Zod schemas, chunking, cosine similarity, date bounds
├── db/migrations/      # 0001_initial_schema.sql (pgcrypto, vector, HNSW/GIN indexes, match_captures)
├── .github/workflows/  # release-desktop.yml (automated Windows Setup.exe, Portable.exe & zip builds)
└── docker-compose.yml  # Local pgvector/pgvector:pg16 PostgreSQL container
```

---

## How to Use Recallify

### 1. Using the Web App (Localhost or Vercel)
1. **Capture Memory:** Click **Capture Memory** (or **`+ New`**) and choose **Quick Note**, **Screenshot / Image**, **Webpage URL**, or **Highlight**:
   - Paste an image from clipboard (`Ctrl+V`), upload a file, click **Capture Screen Region**, or paste a direct image URL (`.png`, `.jpg`, `.webp`) and click **Fetch Image** / **Fetch & Extract**.
   - Click **Save & Analyze** to generate a title, summary, visual study, OCR text, tags, and automatic notebook placement.
2. **Browse & Filter:** Filter memories in the left sidebar by type, notebook, or concept tag; switch tabs between **All**, **Visual / OCR**, and **Offline Queue**; or use the **Date** picker to filter by a specific date or date range.
3. **Large Tiled Gallery (`/gallery`):** Open the Gallery view from the navigation bar to browse all memories as large visual tiles grouped under their capture dates.
4. **Search (`Ctrl+K`):** Press `Ctrl+K` (or click the top search bar) to search across titles, summaries, visual explanations, OCR text, and webpage chunks using natural language.
5. **AI Settings (`/settings`):** Test Cloud Gemini & Local Ollama health, toggle **Power-User Offline AI**, configure **Auto-upgrade on reconnect**, or export all memories as Markdown.
6. **Account & Cloud Sync:**
   - Without a database (`DATABASE_URL` unset), Recallify runs in **Local-First Workspace Mode** inside your browser's IndexedDB.
   - When connected to PostgreSQL (Neon or Docker Postgres), click the top-right account button to **Create Account** / **Sign In** and sync memories across devices.

---

## How to Install & Connect the Chrome Extension

### 1. Build the Extension
From the repository root:
```bash
npm install
npm run build --workspace=apps/extension
```
This outputs the unpacked Chrome MV3 bundle to `apps/extension/dist/`.

### 2. Load into Google Chrome
1. Open **`chrome://extensions`** in Chrome.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select:
   ```text
   <path-to-repo>\apps\extension\dist
   ```
   *(Select the **`dist`** folder inside `apps/extension`, not `apps/extension` itself.)*
4. Pin **Recallify** from the Chrome puzzle-piece menu.
5. *(Optional)* Verify or customize keyboard shortcuts at **`chrome://extensions/shortcuts`**. Refresh any tabs that were open before loading the extension.

### 3. Connect the Extension to Recallify
1. Click the **Recallify** extension icon → **Config**.
2. Set **Recallify Web App URL** to either:
   - `http://localhost:3000` *(for local development)*, or
   - `https://recallify-virid.vercel.app` *(for cloud deployment)*.
3. **Optional — Direct Cloud Sync with Token:**
   - Sign in on Recallify Web App → click your top-right account avatar → **Copy Token** (copies your 30-day signed JWT session token).
   - Paste it into **Recallify Access Token** in the extension's **Config** and click **Save Connection**.
   - When provided, captures sync directly to your PostgreSQL account in the background even if no Recallify web tab is open. If left blank, captures stage in Chrome's extension queue and import automatically when you open the Recallify dashboard.

### 4. Extension Shortcuts & Capture Modes
- **`Ctrl+Shift+S`** — Capture full visible tab immediately & analyze in background (works across any website; consecutive captures queue sequentially and exact SHA-256 duplicates are ignored).
- **`Alt+Shift+R`** — Open the Recallify extension popup:
  - **Screenshot Tab** — Capture the visible browser tab.
  - **Crop Region** — Hides the popup and lets you drag a rectangle on the page.
  - **Freeform Crop** — Hides the popup and lets you draw any freeform shape (closing the start and end points automatically) to crop out that exact region.
  - **Clip Webpage** — Extracts readable article content via `@mozilla/readability`.
  - **Save Quick Note** — Saves a note attached to the current tab URL.
- **Right-click menu:** Save selected text highlight, clip full webpage, or capture visible screenshot on any page.

---

## Running Locally (Development Setup)

### Prerequisites
- **Node.js `>=20`** (`22.x` recommended)
- **Google Gemini API key** (for Cloud Multimodal AI + 768-dim embeddings)
- Optional: **Docker Desktop** (for local PostgreSQL + `pgvector`), or a free **Neon** database (`DATABASE_URL`)
- Optional: **Ollama** (`qwen2.5vl:7b` or `qwen2.5vl:3b`) for offline Power-User AI

### Setup Steps
1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment (`apps/web/.env.local`):**
   Copy `.env.example` to `apps/web/.env.local`:
   ```env
   DATABASE_URL=postgresql://recallify:recallify_dev@localhost:5432/recallify
   AUTH_JWT_SECRET=change-this-to-a-strong-random-secret
   SCREENSHOT_STORAGE_DIR=./.data/screenshots

   GEMINI_API_KEY=your-gemini-api-key
   GEMINI_MODEL=gemini-3-flash-preview
   GEMINI_EMBEDDING_MODEL=gemini-embedding-001

   NEXT_PUBLIC_OLLAMA_BASE_URL=http://localhost:11434
   NEXT_PUBLIC_OLLAMA_VISION_MODEL=qwen2.5vl:7b
   NEXT_PUBLIC_OLLAMA_TEXT_MODEL=qwen2.5vl:7b
   NEXT_PUBLIC_OLLAMA_EMBED_MODEL=all-minilm
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ```
   - To use your **Neon** database locally, paste your Neon `DATABASE_URL` instead of `localhost:5432` (Recallify automatically initializes `db/migrations/0001_initial_schema.sql` and includes a public DNS fallback if local Wi-Fi DNS fails).
   - To run purely in **Local-First IndexedDB Mode**, omit `DATABASE_URL`.

3. **Optional — Start Local PostgreSQL + `pgvector` (Docker):**
   ```bash
   docker compose up -d
   ```

4. **Optional — Offline Local AI (Ollama):**
   ```bash
   ollama pull qwen2.5vl:7b
   ```

5. **Run the Web App:**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000.

---

## Windows Desktop App (`apps/desktop`)

The Electron desktop app embeds the Next.js server and adds system-wide screen capture across all Windows applications:
- **`Ctrl+Shift+S`** — Capture Full Screen (active display under cursor)
- **`Ctrl+Shift+A`** — Rectangular Crop Across Windows (freeze-frame overlay)
- **`Ctrl+Shift+F`** — Freeform Crop Across Windows (freeze-frame overlay)
- **System Tray:** Minimizes to tray cleanly; **Capture Screen** menu is also available inside the app header.

### Run or Build Desktop App
```bash
# Run directly via Electron (recommended on Windows 11 with Smart App Control)
npm start --workspace=apps/desktop

# Build standalone Next.js + Electron package directory
npm run pack:dir --workspace=apps/desktop

# Build Windows Setup.exe, Portable.exe & zip
npm run dist:win --workspace=apps/desktop
```

> [!NOTE]
> Prebuilt `v1.0.0` executables (`Recallify-1.0.0-x64-Setup.exe`, `Recallify-1.0.0-x64-Portable.exe`, `Recallify-1.0.0-win.zip`) are published on [GitHub Releases](https://github.com/itsTulsi/Recallify/releases/tag/v1.0.0). Because release binaries are currently unsigned, Windows 11 PCs with **Smart App Control** enabled may block unsigned `.exe` downloads; on your local dev machine, run `npm start --workspace=apps/desktop` (or create a Windows `.lnk` shortcut pointing to `node_modules\electron\dist\electron.exe` with working directory `apps/desktop`).

---

## Deploying to Vercel

1. Import this repository in Vercel with **Root Directory** set to `apps/web` (`apps/web/vercel.json` sets a `60s` API function timeout).
2. Add environment variables in Vercel Project Settings:
   - `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_EMBEDDING_MODEL`
   - `AUTH_JWT_SECRET`
   - `ELECTRON_SKIP_BINARY_DOWNLOAD=1` *(prevents downloading Electron binaries during monorepo `npm install`)*
3. Provision a free **Neon** PostgreSQL integration under **Storage** (`DATABASE_URL` is injected automatically, and Recallify's `ensureDatabaseSchema()` enables `pgvector` and creates all tables/indexes/functions on first request).

---

## Verification Scripts

```bash
npm run typecheck                        # Type-check all 6 workspaces
npm test                                 # Run Vitest suites (shared, ai, db)
npm run build --workspace=apps/web       # Production Next.js build
npm run build --workspace=apps/extension # Chrome MV3 Vite bundle
```

---

## Development Roadmap

### Visual Showcase (v1.0.0)

<table>
  <tr>
    <td width="50%">
      <strong>Workspace &amp; Visual Study Pane</strong><br />
      <img src="docs/screenshots/workspace.png" alt="Recallify Workspace with Visual Study &amp; Explanation" />
      <br /><sub>Side-by-side diagram inspection, AI Visual Study &amp; Explanation, tags, notebook routing, and offline queue indicator.</sub>
    </td>
    <td width="50%">
      <strong>Multi-Mode Capture Composer</strong><br />
      <img src="docs/screenshots/capture-modal.png" alt="Capture to Recallify Modal" />
      <br /><sub>Capture Quick Notes, Drag/Paste Screenshots, Screen Regions, Image URLs, Webpages, and Highlights with auto-categorization.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Date-Grouped Tiled Gallery (<code>/gallery</code>)</strong><br />
      <img src="docs/screenshots/gallery.png" alt="Recallify Large Tiled Gallery sorted by Date" />
      <br /><sub>Large visual tiles grouped automatically under date headers with type, notebook, and date-range filters.</sub>
    </td>
    <td width="50%">
      <strong>Hybrid AI &amp; Sync Diagnostics (<code>/settings</code>)</strong><br />
      <img src="docs/screenshots/settings.png" alt="Recallify AI &amp; Sync Settings and Diagnostics" />
      <br /><sub>Live connection tests for PostgreSQL + pgvector, Gemini Cloud Multimodal AI, and Power-User Local Ollama models.</sub>
    </td>
  </tr>
</table>

### Completed
- [x] **Core Monorepo & Shared Contracts (`packages/shared`):** Domain types, Zod validation schemas, text chunking, cosine similarity, and date-range filter helpers.
- [x] **Database & Auth (`packages/db`, `db/migrations`):** PostgreSQL 16 + `pgvector` schema, `HNSW` + `GIN` indexes, `match_captures` hybrid search function, `scrypt` + HS256 JWT auth, DNS-resilient remote `pg` sockets, and automatic idempotent schema initialization (`ensureDatabaseSchema`).
- [x] **Hybrid AI & Visual Study (`packages/ai`):** Cloud Gemini multimodal + 768-dim embeddings, opt-in Power-User Ollama (`qwen2.5vl:7b`) fallback, `tesseract.js` OCR fallback, LaTeX-safe JSON recovery, and conditional error troubleshooting suggestions.
- [x] **Web Workspace & Redesign (`apps/web`):** Navy + Light workspace UI, `CaptureComposerModal` (Quick Notes, Screenshots, Screen-Region Crop, Direct Image URL fetching, Webpage URLs, Highlights), Large Tiled Gallery (`/gallery`), Date Range Filter, AI Diagnostics (`/settings`), and Markdown export.
- [x] **Offline Queue & Sync Engine:** Client-side IndexedDB (`Dexie`) persistence, offline capture queue, automatic reconnection sync, and visual-analysis upgrades.
- [x] **Chrome MV3 Extension (`apps/extension`):** `Ctrl+Shift+S` instant background screenshots across websites, popup auto-hide on crop, Rectangular Crop, Freeform Lasso Crop, `@mozilla/readability` clipper, sequential background queue, and SHA-256 duplicate filtering.
- [x] **Windows Desktop App (`apps/desktop` `v1.0.0`):** System-wide hotkeys (`Ctrl+Shift+S/A/F`), freeze-frame multi-display rectangular & freeform overlay, tray background worker, and automated GitHub Actions `.exe` releases.
- [x] **Cloud Hosting:** Production deployment on Vercel paired with Neon Serverless Postgres (`pgvector`).

### Upcoming Roadmap
- [ ] **Persistent Cloud Media Storage (Vercel Blob / S3):** Move synced screenshot binary storage off ephemeral serverless `/tmp` onto durable object storage so full-resolution images persist across devices and cold starts in Postgres sync mode.
- [ ] **Windows Authenticode Code Signing:** Add trusted signing credentials (`CSC_LINK`) to `.github/workflows/release-desktop.yml` so `Setup.exe` and `Portable.exe` run smoothly on Windows 11 PCs with Smart App Control enabled.
- [ ] **Cloud-Backed Sync for Desktop & Offline Queue Reconciliation:** Streamline Desktop tray captures to authenticate and sync seamlessly even when offline captures happen before signing in.
- [ ] **End-to-End Test Suite (Playwright):** Automated browser tests covering auth, capture flows, LaTeX rendering, hybrid search, and offline-to-online sync.
- [ ] **Knowledge Graph & Flashcards / Spaced Recall:** Surface concept backlinks across captures and active-recall review prompts generated from saved notes and screenshots.
- [ ] **Cross-Platform Desktop Packaging:** Add macOS (`.dmg`) and Linux (`.AppImage`) targets to the Electron release pipeline alongside Windows.
