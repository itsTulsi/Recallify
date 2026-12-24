# Recallify — Personal Digital Memory & Visual Knowledge OS

Recallify captures **screenshots, cropped desktop regions, lecture slides, PDFs, voice notes, webpages, and quick notes**, studies their visual and mathematical contents with multimodal AI, links clickable hotspots inside images, organizes everything into color-tinted notebooks, and turns saved notes into interactive AI study cards, flashcards, and exam sheets — online or offline.

- **Live Web App (Vercel + Neon Postgres):** https://recallify-virid.vercel.app
- **Windows Desktop Releases (`v1.0.0`):** https://github.com/itsTulsi/Recallify/releases/tag/v1.0.0

---

## Visual Showcase

<table>
  <tr>
    <td width="50%">
      <strong>1. Welcome Landing &amp; One-Click Sample</strong><br />
      <img src="docs/screenshots/landing.png" alt="Recallify Welcome Landing with Try Sample Screenshot CTA" />
      <br /><sub>Instant onboarding with a one-click sample physics diagram, private guest mode, Google Sign-In, and Clear 3-step workflow.</sub>
    </td>
    <td width="50%">
      <strong>2. Workspace &amp; Clickable SVG Regions</strong><br />
      <img src="docs/screenshots/workspace.png" alt="Recallify Workspace with Clickable SVG Hotspot Popover" />
      <br /><sub>Click any detected formula or diagram region inside a screenshot to inspect its CSS-anchored explanation popover alongside KaTeX Visual Study notes.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>3. Ask Your Memories (Interactive AI Cards)</strong><br />
      <img src="docs/screenshots/ask-cards.png" alt="Ask Your Memories Generative UI Cards" />
      <br /><sub>Powered by Vercel AI SDK tool calls — answers include interactive flip flashcards, quizzes, KaTeX formula cards, and clickable source links.</sub>
    </td>
    <td width="50%">
      <strong>4. Dark Mode &amp; Masonry Gallery (<code>/gallery</code>)</strong><br />
      <img src="docs/screenshots/gallery.png" alt="Recallify Dark Mode Masonry Gallery" />
      <br /><sub>Pinterest-style Masonry wall grouped by capture date with hover previews, dark mode, and dynamic <code>oklch()</code> notebook tinting.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>5. Smarter Command Palette (<code>Ctrl+K</code>)</strong><br />
      <img src="docs/screenshots/command-palette.png" alt="Recallify cmdk Command Palette" />
      <br /><sub>Search memories, ask AI, trigger Voice Capture, create notes, switch notebooks, jump across views, or toggle dark mode from one box.</sub>
    </td>
    <td width="50%">
      <strong>6. Swipe Revision Flashcards (<code>/revise</code>)</strong><br />
      <img src="docs/screenshots/revise.png" alt="Recallify Spaced Revision Flashcards" />
      <br /><sub>Daily spaced-repetition review with Motion drag gestures (swipe right for <em>Know it</em>, left for <em>Again</em>) and 4-level recall ratings.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>7. Multi-Mode Capture Composer</strong><br />
      <img src="docs/screenshots/capture-modal.png" alt="Capture to Recallify Modal" />
      <br /><sub>Create Quick Notes, drag/paste screenshots, crop screen regions, fetch direct image URLs, extract webpages, or upload PDF lecture slides.</sub>
    </td>
    <td width="50%">
      <strong>8. Hybrid AI &amp; Sync Diagnostics (<code>/settings</code>)</strong><br />
      <img src="docs/screenshots/settings.png" alt="Recallify AI & Sync Settings and Diagnostics" />
      <br /><sub>Toggle Power-User Offline Ollama AI, configure auto-upgrade on reconnect, export Markdown, and inspect database/model diagnostics under Advanced.</sub>
    </td>
  </tr>
</table>

---

## System Architecture

```mermaid
flowchart TD
    subgraph Surfaces["1. Capture Surfaces"]
        S1["Web Paste/Drop (Ctrl+V), Voice & Live Scan"]
        S2["Chrome MV3 Extension (Tab, Crop, Freeform, Clip)"]
        S3["Windows Desktop App (Global Hotkeys & Overlay)"]
        S4["Phone PWA & iOS Shortcut (/share)"]
    end

    subgraph WebApp["2. Next.js 15 App Router (apps/web)"]
        UI["React UI: ViewTransition, Masonry, Dark Mode + oklch()"]
        Cmd["Smarter Ctrl+K Palette (cmdk) & Global D&D"]
        StreamAPI["Streaming AI SDK Routes (/scan-stream, /ask/chat)"]
        CoreAPI["REST APIs (/captures, /exam, /flashcards, /auth/google)"]
    end

    subgraph AI["3. 3-Tier Hybrid AI Engine (packages/ai)"]
        Gemini["Tier 1: Google Gemini 3 Flash + box_2d Regions + 768d Embeddings"]
        Ollama["Tier 2: Power-User Local Ollama (qwen2.5vl:7b Vision/Text)"]
        Tesseract["Tier 3: Offline Tesseract OCR + Auto-Upgrade Queue"]
    end

    subgraph Storage["4. Persistence, Sync & Active Study"]
        LocalDB["Browser IndexedDB (Dexie) — Guest Isolation & Offline Queue"]
        Postgres["PostgreSQL + pgvector (Neon/Docker) — HNSW & tsvector Search"]
        Study["Interactive Cards, SVG Hotspots, Swipe Revise, Exam & Shared Links"]
    end

    S1 --> UI
    S2 --> CoreAPI
    S3 --> CoreAPI
    S4 --> CoreAPI

    UI --> Cmd
    UI --> StreamAPI
    UI --> CoreAPI

    StreamAPI --> Gemini
    CoreAPI --> Gemini
    Gemini -.->|"Offline / Opt-in Fallback"| Ollama
    Ollama -.->|"No Ollama Running"| Tesseract

    UI <--> LocalDB
    LocalDB <--> Postgres
    CoreAPI <--> Postgres
    StreamAPI --> Study
    Postgres --> Study
```

---

## Key Capabilities

- **Zero-Friction & Multi-Surface Capture:**
  - **Paste or Drop Anywhere:** Press `Ctrl+V` or drag an image onto any page to capture and analyze immediately with no modal form.
  - **Live Screenshot Scan (`/api/captures/scan-stream`):** Streams detected visual regions with a Motion laser scan overlay, Gemini `box_2d` bounding boxes, title, tags, and summary live.
  - **Voice Capture:** Live Web Audio `<canvas>` waveform visualizer paired with Web Speech API continuous transcription (`Ctrl+K` → *Voice Capture* or the microphone capture option).
  - **PDF & Lecture Slide Upload, Screen Region, Image URLs & Webpages:** Extract text/diagrams from PDFs, capture screens via `getDisplayMedia`, fetch direct PNG/JPG/WebP URLs, or clip articles.
  - **Chrome Extension (MV3):** Instant tab capture (`Ctrl+Shift+S`), popup-hiding Rectangular & **Freeform Lasso Crop**, `@mozilla/readability` clipper, context menus, sequential background queue, and SHA-256 duplicate filtering.
  - **Windows Desktop App (`apps/desktop`):** System-wide capture across any Windows application via global hotkeys (`Ctrl+Shift+S`, `Ctrl+Shift+A`, `Ctrl+Shift+F`), freeze-frame overlay, tray daemon, and desktop notifications.
  - **Phone Sharing (`/share`):** Installable PWA Web Share Target for Android and custom Shortcut instructions for iOS/iPadOS.
- **Deep Multimodal Understanding & Clickable Screenshots:**
  - **Clickable SVG Hotspots:** Tap formulas, diagrams, graphs, or error blocks directly inside saved screenshots to inspect CSS-anchored popovers beside the region.
  - **Visual Study + LaTeX + Troubleshooting:** Produces structured explanations with KaTeX/LaTeX math, collapsible OCR text, and targeted **Troubleshooting & Fix Suggestions** whenever code or runtime errors appear.
- **Interactive AI Study Tools:**
  - **Ask Your Memories (`/ask`):** Conversational AI RAG powered by Vercel AI SDK v6 tool calls that responds with interactive **Flip Flashcards**, **Multiple-Choice Quizzes**, **KaTeX Formula Cards**, and clickable **Source Cards**.
  - **Swipe Revision (`/revise`):** Generates spaced-repetition decks from screenshots and notes, with Motion horizontal swipe gestures (right = *Know it*, left = *Again*) and `Again` / `Hard` / `Good` / `Easy` scheduling.
  - **Exam Mode (`/exam`):** Pick any notebook to generate a focused summary, LaTeX formula sheet, and likely exam questions.
  - **Shareable Notebooks (`/shared/[slug]`):** Publish a read-only public link for any notebook to share notes and study materials with classmates.
- **Modern Adaptive UI & Navigation:**
  - **Card-to-Detail View Transitions:** Clicking thumbnails in the **Masonry Gallery (`/gallery`)** smoothly expands them into the full memory detail view.
  - **Dark Mode & Dynamic Notebook Tinting:** Toggle light/dark themes cleanly while each active notebook tints page surfaces using CSS `oklch()` and `color-mix()`.
  - **Smarter `Ctrl+K` Command Palette (`cmdk`):** Unified launcher to search memories, send prompts straight to *Ask Memories*, create notes/voice captures, switch notebooks, navigate pages, or toggle themes.
- **Hybrid 3-Tier AI, Guest Privacy & Cloud Sync:**
  - **Online:** Google Gemini (`gemini-3-flash-preview` + `gemini-embedding-001`, 768 dims) with IP/device rate-limiting for unauthenticated guests.
  - **Offline Power-User Mode (Opt-In):** Local Ollama (`qwen2.5vl:7b` / `qwen2.5vl:3b`) + `tesseract.js` fallback queue with auto-upgrade on reconnect.
  - **Auth & Privacy:** Browser-isolated guest workspaces in IndexedDB; optional cloud sync via Email/Password (`scrypt` + HS256 JWT), Google OAuth, and forgot-password flows backed by PostgreSQL + `pgvector`.

---

## Monorepo Architecture

```text
Recallify/
├── apps/
│   ├── web/
│   │   ├── src/app/
│   │   │   ├── page.tsx                 # Main workspace + empty-state Welcome Landing
│   │   │   ├── gallery/page.tsx         # Date-grouped Masonry Gallery + AI hover previews
│   │   │   ├── ask/page.tsx             # Ask Your Memories (Vercel AI SDK Interactive Cards)
│   │   │   ├── revise/page.tsx          # Flashcards + Motion swipe revision deck
│   │   │   ├── exam/page.tsx            # Exam Mode (summary, formula sheet, questions)
│   │   │   ├── share/page.tsx           # Mobile PWA Share Target & iOS Shortcut guide
│   │   │   ├── shared/[slug]/page.tsx   # Public read-only shared notebook view
│   │   │   ├── settings/page.tsx        # AI Settings, Export & Advanced Diagnostics
│   │   │   └── api/                     # REST & AI streaming routes (/ask/chat, /captures/scan-stream, /auth/google, etc.)
│   │   └── src/components/              # GenerativeStudyCards, LiveScanModal, VoiceCaptureModal, SearchCommandModal, MemoryDetail, etc.
│   ├── extension/                       # Chrome MV3 extension (popup, content scripts, background worker queue)
│   └── desktop/                         # Electron Windows app (tray, global hotkeys, freeze-frame snipping overlay)
├── packages/
│   ├── ai/                              # AIOrchestrator (Gemini -> Ollama -> Tesseract), prompts (visual_regions), LaTeX-safe JSON parser
│   ├── db/                              # PostgreSQL pool + DNS fallback, pgvector hybrid search, JWT/Google auth, schema auto-init
│   └── shared/                          # TypeScript contracts (VisualRegion, StudyCards), Zod schemas, chunking, date helpers
├── db/migrations/                       # 0001_initial_schema.sql (pgcrypto, vector, HNSW/GIN indexes, match_captures)
├── docs/screenshots/                    # Curated showcase screenshots embedded in this README
├── .github/workflows/                   # release-desktop.yml (automated Windows Setup.exe, Portable.exe & zip builds)
└── docker-compose.yml                   # Local pgvector/pgvector:pg16 PostgreSQL container
```

---

## How to Use Recallify

### 1. Using the Web App (Localhost or Vercel)
1. **Quick Start (`0` Memories):** New visitors see an onboarding landing page — click **Try with a sample screenshot** to populate an annotated Physics diagram with clickable hotspots, LaTeX study notes, and sample tags immediately.
2. **Capture Any Way You Like:**
   - Press **`Ctrl+V`** or drop an image anywhere on the app to save immediately.
   - Open **Capture Memory** (`+ New`) for Quick Notes, Screen-Region Capture, Direct Image URLs, Webpage Extraction, **Voice Capture** (live waveform), **Live Scan**, or PDF uploads.
3. **Inspect Clickable Regions:** On analyzed screenshots, click any highlighted diagram or formula box to open its CSS-anchored explanation beside the image.
4. **Study & Recall:**
   - Open **Ask Memories (`/ask`)** or ask directly from **`Ctrl+K`** to generate flip flashcards, quizzes, and formula cards grounded in your notes.
   - Visit **Revise Today (`/revise`)** to swipe through due cards, or open **Exam Mode (`/exam`)** to generate a full notebook cheat sheet before a test.
5. **Account & Cloud Sync:**
   - **Guest Mode** works offline-first inside your browser's isolated IndexedDB.
   - Click **Sign in** (Email/Password or **Continue with Google**) in the top-right header to sync captures, notebooks, and flashcards across devices via Neon / PostgreSQL.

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
1. Open **`chrome://extensions`** in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select:
   ```text
   <path-to-repo>\apps\extension\dist
   ```
3. Pin **Recallify** from the Chrome toolbar puzzle-piece menu and verify shortcuts at **`chrome://extensions/shortcuts`**.

### 3. Connect & Capture
1. Click the **Recallify** extension icon → **Config** and set **Recallify Web App URL** to `http://localhost:3000` or `https://recallify-virid.vercel.app`.
2. *(Optional Direct Sync)* Sign in on the Web App → click your top-right avatar → **Copy Token** → paste into **Recallify Access Token**.
3. Shortcuts:
   - **`Ctrl+Shift+S`** — Capture full visible tab immediately & queue in background (with SHA-256 deduplication).
   - **`Alt+Shift+R`** — Open extension popup (**Screenshot Tab**, **Crop Region**, **Freeform Crop**, **Clip Webpage**, **Save Quick Note**).

---

## Running Locally (Development Setup)

### Prerequisites
- **Node.js `>=20`** (`22.x` recommended)
- **Google Gemini API key** (for Cloud Multimodal AI + 768-dim embeddings)
- Optional: **Docker Desktop** or **Neon** PostgreSQL (`DATABASE_URL`)
- Optional: **Google OAuth Credentials** (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
- Optional: **Ollama** (`ollama pull qwen2.5vl:7b`) for offline Power-User AI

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

   # Optional Google OAuth Sign-In
   GOOGLE_CLIENT_ID=your-google-client-id
   GOOGLE_CLIENT_SECRET=your-google-client-secret

   # Optional Power-User Offline AI (Ollama)
   NEXT_PUBLIC_OLLAMA_BASE_URL=http://localhost:11434
   NEXT_PUBLIC_OLLAMA_VISION_MODEL=qwen2.5vl:7b
   NEXT_PUBLIC_OLLAMA_TEXT_MODEL=qwen2.5vl:7b
   NEXT_PUBLIC_OLLAMA_EMBED_MODEL=all-minilm

   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ```
   *(Omit `DATABASE_URL` to run purely in browser Local-First IndexedDB Mode.)*

3. **Optional — Start Local PostgreSQL + `pgvector` (Docker):**
   ```bash
   docker compose up -d
   ```
4. **Run the Web App:**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000.

---

## Windows Desktop App (`apps/desktop`)

The Electron desktop app embeds the Recallify server and adds system-wide screen capture across all Windows applications:
- **`Ctrl+Shift+S`** — Capture Full Screen (active display under cursor)
- **`Ctrl+Shift+A`** — Rectangular Crop Across Windows (freeze-frame overlay)
- **`Ctrl+Shift+F`** — Freeform Crop Across Windows (freeze-frame overlay)

```bash
npm start --workspace=apps/desktop     # Run locally via Electron
npm run dist:win --workspace=apps/desktop # Build Setup.exe, Portable.exe & zip
```

> [!NOTE]
> Prebuilt `v1.0.0` executables are available on [GitHub Releases](https://github.com/itsTulsi/Recallify/releases/tag/v1.0.0). Because release binaries are unsigned, Windows 11 PCs with Smart App Control may block downloaded `.exe` files; run `npm start --workspace=apps/desktop` locally to bypass Smart App Control cleanly.

---

## Deploying to Vercel

1. Import the repository in Vercel with **Root Directory** set to `apps/web` (`apps/web/vercel.json` sets a `60s` API function timeout).
2. Set `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_EMBEDDING_MODEL`, `AUTH_JWT_SECRET`, `NEXT_PUBLIC_APP_URL`, `ELECTRON_SKIP_BINARY_DOWNLOAD=1`, and optionally `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
3. Attach a **Neon** PostgreSQL integration under **Storage** (`DATABASE_URL` is injected automatically and schema/extensions initialize idempotently on first request).

---

## Verification Scripts

```bash
npm run typecheck                        # Type-check all 6 workspaces
npm test                                 # Run Vitest unit & integration suites
npm run build --workspace=apps/web       # Production Next.js build
npm run build --workspace=apps/extension # Chrome MV3 Vite bundle
```

---

## Development Roadmap

### Completed
- [x] **Core Monorepo & Shared Contracts (`packages/shared`):** Types (`VisualRegion`, study cards), Zod schemas, chunking, cosine similarity, and date helpers.
- [x] **Database & Auth (`packages/db`, `db/migrations`):** PostgreSQL + `pgvector` HNSW/GIN hybrid search (`match_captures`), `scrypt` + JWT auth, Google OAuth, password reset routes, guest privacy isolation, and rate limiting.
- [x] **Hybrid AI, Live Scan & Clickable Hotspots (`packages/ai`):** Gemini streaming analysis (`/api/captures/scan-stream`), `box_2d` visual regions + CSS Anchor Positioning popovers, Power-User Ollama fallback, Tesseract queue, LaTeX-safe parser, and conditional troubleshooting suggestions.
- [x] **Interactive Study Suite (`apps/web`):** *Ask Your Memories* (`/ask`) generative UI flip/quiz/formula/source cards via Vercel AI SDK v6, *Revise Today* (`/revise`) spaced-repetition swipe deck, *Exam Mode* (`/exam`), and public shareable notebooks (`/shared/[slug]`).
- [x] **Modern UX & Capture Enhancements (`apps/web`):** Welcome Landing + sample screenshot demo, global `Ctrl+V` paste & drop, smarter `cmdk` `Ctrl+K` palette, live waveform **Voice Capture**, Dark Mode + CSS `oklch()` notebook tinting, `<ViewTransition>` animations, and Pinterest-style **Masonry Gallery (`/gallery`)**.
- [x] **Chrome MV3 Extension & Windows Desktop (`v1.0.0`) & Phone PWA (`/share`):** Cross-platform capture from browsers, Windows apps, Android Web Share, and iOS Shortcuts.

### Upcoming Roadmap
- [ ] **Persistent Cloud Media Storage (Vercel Blob / S3):** Move synced screenshot binaries off ephemeral serverless storage onto durable object storage across cold starts.
- [ ] **Windows Authenticode Code Signing:** Add trusted signing credentials (`CSC_LINK`) to `.github/workflows/release-desktop.yml` for Windows 11 Smart App Control compatibility.
- [ ] **Automated Playwright E2E CI Pipeline:** Wire headless Playwright regression tests for Live Scan, SVG hotspots, generative AI cards, and offline-to-online sync in GitHub Actions.
- [ ] **Cross-Platform Desktop Packaging:** Add macOS (`.dmg`) and Linux (`.AppImage`) targets alongside Windows.
