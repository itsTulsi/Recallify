import type {
  AIAnalysisResult,
  AIHealthStatus,
  AIProviderType,
  AIRuntimeSettings,
  CaptureType,
  ExamPrepKit,
} from '@recallify/shared';
import { buildSearchableCaptureText, chunkText } from '@recallify/shared';
import { extractAndParseJsonObject } from './prompts';
import { CloudGeminiProvider } from './providers/cloud-gemini';
import { LocalOllamaProvider } from './providers/local-ollama';
import { runHeuristicFallback, type OcrRunner } from './providers/heuristic-fallback';

export interface OrchestrateInput {
  type: CaptureType;
  titleHint?: string | null;
  textContent?: string | null;
  sourceUrl?: string | null;
  imageBase64?: string | null;
  imageMimeType?: string | null;
  existingNotebooks: string[];
  isOnline?: boolean;
}

export interface OrchestrateOutput {
  analysis: AIAnalysisResult;
  providerUsed: AIProviderType;
  needsVisualAnalysis: boolean;
  embedding: number[] | null;
  localEmbedding: number[] | null;
  chunks: Array<{ chunk_index: number; content: string; embedding: number[] }>;
}

export class AIOrchestrator {
  private readonly settings: AIRuntimeSettings;
  private readonly cloud: CloudGeminiProvider | null;
  private readonly local: LocalOllamaProvider;
  private readonly ocrRunner?: OcrRunner;

  constructor(
    settings: AIRuntimeSettings,
    deps?: { fetchFn?: typeof fetch; ocrRunner?: OcrRunner }
  ) {
    this.settings = settings;
    this.cloud = settings.cloudApiKey
      ? new CloudGeminiProvider({
          apiKey: settings.cloudApiKey,
          model: settings.cloudModel,
          embeddingModel: settings.cloudEmbeddingModel,
          fetchFn: deps?.fetchFn,
        })
      : null;

    this.local = new LocalOllamaProvider({
      baseUrl: settings.ollamaBaseUrl,
      visionModel: settings.ollamaVisionModel,
      textModel: settings.ollamaTextModel,
      embedModel: settings.ollamaEmbedModel,
      fetchFn: deps?.fetchFn,
    });
    this.ocrRunner = deps?.ocrRunner;
  }

  async getHealth(isOnline = true): Promise<AIHealthStatus> {
    const ollama = await this.local.checkHealth();
    return {
      online: isOnline,
      cloudConfigured: Boolean(this.cloud),
      ollamaReachable: ollama.reachable,
      ollamaModels: ollama.models,
      hasOllamaVision: ollama.hasVision,
      hasOllamaText: ollama.hasText,
      hasOllamaEmbed: ollama.hasEmbed,
    };
  }

  async processCapture(input: OrchestrateInput): Promise<OrchestrateOutput> {
    const online = input.isOnline ?? (typeof navigator !== 'undefined' ? navigator.onLine : true);
    const hasImage = Boolean(input.imageBase64);

    // 1. Online Cloud Multimodal Path
    if (online && this.cloud && !this.settings.preferOffline) {
      try {
        const analysis = await this.cloud.analyze({
          type: input.type,
          titleHint: input.titleHint,
          textContent: input.textContent,
          sourceUrl: input.sourceUrl,
          hasImage,
          imageBase64: input.imageBase64,
          imageMimeType: input.imageMimeType,
          existingNotebooks: input.existingNotebooks,
        });

        const searchable = buildSearchableCaptureText({
          title: analysis.title,
          summary: analysis.summary,
          visual_explanation: analysis.visual_explanation,
          extracted_text: analysis.ocr_text ?? input.textContent ?? null,
          raw_content: input.textContent ?? null,
          key_concepts: analysis.key_concepts,
          source_url: input.sourceUrl ?? null,
        });

        const embedding = await this.cloud.embed(searchable).catch(() => null);

        // Chunk long webpage/article text for granular semantic recall
        const chunkTexts =
          input.textContent && input.textContent.length > 1600
            ? chunkText(input.textContent).slice(0, 12)
            : [];

        const chunks: Array<{ chunk_index: number; content: string; embedding: number[] }> = [];
        for (let i = 0; i < chunkTexts.length; i++) {
          const content = chunkTexts[i]!;
          const vec = await this.cloud.embed(content).catch(() => []);
          if (vec.length > 0) {
            chunks.push({ chunk_index: i, content, embedding: vec });
          }
        }

        return {
          analysis,
          providerUsed: 'cloud',
          needsVisualAnalysis: false,
          embedding,
          localEmbedding: null,
          chunks,
        };
      } catch (err) {
        console.warn('[Recallify AI] Cloud Gemini failed, falling back:', err);
      }
    }

    // 2. Power-User Offline Local Ollama LLM Path (opt-in via enableOfflineLocalAI or preferOffline)
    const allowLocalOllama = Boolean(
      this.settings.enableOfflineLocalAI || this.settings.preferOffline
    );
    if (allowLocalOllama) {
      const ollamaHealth = await this.local.checkHealth();
      const canHandleImageLocally = !hasImage || ollamaHealth.hasVision;
      if (ollamaHealth.reachable && ollamaHealth.hasText && canHandleImageLocally) {
        try {
          const visionOverride = ollamaHealth.models.find((m) =>
            /vision|vl|llava|minicpm-v|moondream/i.test(m)
          );
          // Allow a single multimodal model (e.g. qwen2.5vl:3b) to handle text captures too
          const textOverride =
            ollamaHealth.models.find(
              (m) =>
                m === this.settings.ollamaTextModel ||
                m.startsWith(this.settings.ollamaTextModel.split(':')[0] ?? '')
            ) ||
            visionOverride ||
            ollamaHealth.models.find((m) => !/embed|nomic|minilm|mxbai|bge/i.test(m));

          const analysis = await this.local.analyze(
            {
              type: input.type,
              titleHint: input.titleHint,
              textContent: input.textContent,
              sourceUrl: input.sourceUrl,
              hasImage,
              imageBase64: input.imageBase64,
              imageMimeType: input.imageMimeType,
              existingNotebooks: input.existingNotebooks,
            },
            { vision: visionOverride, text: textOverride }
          );

          const searchable = buildSearchableCaptureText({
            title: analysis.title,
            summary: analysis.summary,
            visual_explanation: analysis.visual_explanation,
            extracted_text: analysis.ocr_text ?? input.textContent ?? null,
            raw_content: input.textContent ?? null,
            key_concepts: analysis.key_concepts,
            source_url: input.sourceUrl ?? null,
          });

          const localEmbedding = ollamaHealth.hasEmbed
            ? await this.local.embed(searchable).catch(() => null)
            : null;

          return {
            analysis,
            providerUsed: 'local',
            needsVisualAnalysis: false,
            embedding: null,
            localEmbedding,
            chunks: [],
          };
        } catch (err) {
          console.warn('[Recallify AI] Local Ollama failed, falling back:', err);
        }
      }
    }

    // 3. Degraded Heuristic + Tesseract OCR Safety Net
    const fallback = await runHeuristicFallback({
      type: input.type,
      titleHint: input.titleHint,
      textContent: input.textContent,
      sourceUrl: input.sourceUrl,
      imageBase64: input.imageBase64,
      existingNotebooks: input.existingNotebooks,
      ocrRunner: this.ocrRunner,
    });

    return {
      analysis: fallback.analysis,
      providerUsed: 'fallback',
      needsVisualAnalysis: fallback.needsVisualAnalysis,
      embedding: null,
      localEmbedding: null,
      chunks: [],
    };
  }

  async embedQuery(query: string, isOnline = true): Promise<{
    cloudEmbedding: number[] | null;
    localEmbedding: number[] | null;
  }> {
    if (isOnline && this.cloud && !this.settings.preferOffline) {
      try {
        const cloudEmbedding = await this.cloud.embed(query);
        return { cloudEmbedding, localEmbedding: null };
      } catch {
        // Fallback to local embedding
      }
    }

    if (this.settings.enableOfflineLocalAI || this.settings.preferOffline) {
      const ollamaHealth = await this.local.checkHealth();
      if (ollamaHealth.reachable && ollamaHealth.hasEmbed) {
        try {
          const localEmbedding = await this.local.embed(query);
          return { cloudEmbedding: null, localEmbedding };
        } catch {
          // Ignore
        }
      }
    }

    return { cloudEmbedding: null, localEmbedding: null };
  }

  private async runStructuredTextTask(prompt: string, isOnline = true): Promise<Record<string, unknown> | null> {
    if (isOnline && this.cloud && !this.settings.preferOffline) {
      try {
        const raw = await this.cloud.generateJsonText(prompt);
        return extractAndParseJsonObject(raw);
      } catch (err) {
        console.warn('[Recallify AI] Cloud JSON generation failed, trying local fallback:', err);
      }
    }

    if (this.settings.enableOfflineLocalAI || this.settings.preferOffline) {
      const ollamaHealth = await this.local.checkHealth();
      if (ollamaHealth.reachable && ollamaHealth.hasText) {
        try {
          const textOverride =
            ollamaHealth.models.find(
              (m) =>
                m === this.settings.ollamaTextModel ||
                m.startsWith(this.settings.ollamaTextModel.split(':')[0] ?? '')
            ) || ollamaHealth.models.find((m) => !/embed|nomic|minilm|mxbai|bge/i.test(m));
          const raw = await this.local.generateJsonText(prompt, textOverride);
          return extractAndParseJsonObject(raw);
        } catch {
          // Ignore
        }
      }
    }

    return null;
  }

  async askMemories(params: {
    question: string;
    contexts: Array<{
      id: string;
      title: string;
      type: CaptureType;
      summary?: string | null;
      visual_explanation?: string | null;
      extracted_text?: string | null;
      raw_content?: string | null;
      key_concepts?: string[];
      captured_at: string;
    }>;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    isOnline?: boolean;
  }): Promise<{ answer: string; citedIds: string[]; followUps: string[] }> {
    const online = params.isOnline ?? true;
    if (params.contexts.length === 0) {
      return {
        answer:
          "I couldn't find any saved memories matching that question yet. Try saving a note, screenshot, or PDF first, or broaden your wording.",
        citedIds: [],
        followUps: ['What have I saved recently?', 'Summarize my latest notes'],
      };
    }

    const contextBlock = params.contexts
      .slice(0, 6)
      .map((c, idx) => {
        const body = [c.summary, c.visual_explanation, c.extracted_text, c.raw_content]
          .filter(Boolean)
          .join('\n')
          .slice(0, 1800);
        return `[Source ${idx + 1}] id="${c.id}" | title="${c.title}" | type=${c.type} | date=${c.captured_at.slice(0, 10)} | tags=${(c.key_concepts ?? []).join(', ')}\n${body}`;
      })
      .join('\n\n---\n\n');

    const historyText = (params.history ?? [])
      .slice(-4)
      .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
      .join('\n');

    const prompt = `You are Recallify, answering the user's question strictly from their saved memories below.
Return ONLY valid JSON:
{
  "answer": "Clear Markdown answer with LaTeX ($...$ / $$...$$) where helpful, referencing source titles inline.",
  "cited_ids": ["list of source id strings actually used from the sources below"],
  "follow_ups": ["2 short helpful follow-up questions"]
}

Rules:
- Only state facts grounded in the provided sources. If something isn't covered, say so clearly.
- Escape every LaTeX backslash inside JSON strings (e.g., "\\\\frac").
${historyText ? `\nRecent conversation:\n${historyText}\n` : ''}
Question: ${params.question}

Saved Memories:
${contextBlock}`;

    const parsed = await this.runStructuredTextTask(prompt, online);
    if (parsed && typeof parsed.answer === 'string' && parsed.answer.trim()) {
      const validIds = new Set(params.contexts.map((c) => c.id));
      const citedIds = Array.isArray(parsed.cited_ids)
        ? parsed.cited_ids.map(String).filter((id) => validIds.has(id))
        : [];
      const followUps = Array.isArray(parsed.follow_ups)
        ? parsed.follow_ups.map((q) => String(q).trim()).filter(Boolean).slice(0, 3)
        : [];
      return {
        answer: parsed.answer.trim(),
        citedIds: citedIds.length > 0 ? citedIds : params.contexts.slice(0, 2).map((c) => c.id),
        followUps,
      };
    }

    const top = params.contexts.slice(0, 3);
    return {
      answer: [
        `Based on your saved memories (**${top.map((c) => c.title).join('**, **')}**):`,
        '',
        ...top.map(
          (c) =>
            `- **${c.title}**: ${(c.summary || c.visual_explanation || c.extracted_text || c.raw_content || '').slice(0, 260)}`
        ),
      ].join('\n'),
      citedIds: top.map((c) => c.id),
      followUps: [`Summarize ${top[0]?.title ?? 'this topic'}`, 'Turn these notes into flashcards'],
    };
  }

  async generateFlashcards(params: {
    title: string;
    summary?: string | null;
    visual_explanation?: string | null;
    extracted_text?: string | null;
    raw_content?: string | null;
    key_concepts?: string[];
    count?: number;
    isOnline?: boolean;
  }): Promise<Array<{ question: string; answer: string; hint: string | null }>> {
    const count = Math.min(8, Math.max(2, params.count ?? 4));
    const sourceText = [
      `Title: ${params.title}`,
      params.summary ? `Summary:\n${params.summary}` : '',
      params.visual_explanation ? `Visual Explanation:\n${params.visual_explanation}` : '',
      params.extracted_text ? `Extracted Text:\n${params.extracted_text}` : '',
      params.raw_content ? `Notes:\n${params.raw_content}` : '',
      params.key_concepts?.length ? `Key concepts: ${params.key_concepts.join(', ')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 9000);

    const prompt = `Create ${count} high-yield active-recall study flashcards from the note/screenshot analysis below.
Return ONLY valid JSON:
{
  "cards": [
    {
      "question": "Crisp question or formula prompt (supports LaTeX $...$)",
      "answer": "Clear, accurate answer (supports Markdown + LaTeX $...$)",
      "hint": "Optional brief recall clue (or null)"
    }
  ]
}
Escape every LaTeX backslash inside JSON strings (e.g. "\\\\frac").

Study Material:
${sourceText}`;

    const parsed = await this.runStructuredTextTask(prompt, params.isOnline ?? true);
    if (parsed && Array.isArray(parsed.cards)) {
      const cleaned = parsed.cards
        .map((c) => c as Record<string, unknown>)
        .filter((c) => typeof c.question === 'string' && typeof c.answer === 'string')
        .map((c) => ({
          question: String(c.question).trim(),
          answer: String(c.answer).trim(),
          hint: typeof c.hint === 'string' && c.hint.trim() ? c.hint.trim() : null,
        }))
        .filter((c) => c.question.length > 3 && c.answer.length > 0)
        .slice(0, count);

      if (cleaned.length > 0) return cleaned;
    }

    const fallbackSummary = (params.summary || params.visual_explanation || params.raw_content || '').trim();
    const cards: Array<{ question: string; answer: string; hint: string | null }> = [
      {
        question: `What is the main takeaway from "${params.title}"?`,
        answer: fallbackSummary.slice(0, 320) || params.title,
        hint: params.key_concepts?.[0] ? `Think about: ${params.key_concepts[0]}` : null,
      },
    ];
    if (params.key_concepts && params.key_concepts.length > 0) {
      cards.push({
        question: `List the key concepts connected to "${params.title}".`,
        answer: params.key_concepts.join(', '),
        hint: `${params.key_concepts.length} concepts`,
      });
    }
    return cards;
  }

  async generateExamKit(params: {
    notebookName: string;
    captures: Array<{
      title: string;
      summary?: string | null;
      visual_explanation?: string | null;
      extracted_text?: string | null;
      raw_content?: string | null;
      key_concepts?: string[];
    }>;
    isOnline?: boolean;
  }): Promise<ExamPrepKit> {
    const material = params.captures
      .slice(0, 18)
      .map((c, i) => {
        const body = [c.summary, c.visual_explanation, c.extracted_text, c.raw_content]
          .filter(Boolean)
          .join('\n')
          .slice(0, 1500);
        return `## Note ${i + 1}: ${c.title}\nConcepts: ${(c.key_concepts ?? []).join(', ')}\n${body}`;
      })
      .join('\n\n')
      .slice(0, 16000);

    const prompt = `You are creating an Exam Prep Kit for the student's notebook "${params.notebookName}".
Return ONLY valid JSON:
{
  "summary_markdown": "Structured high-yield exam revision summary in Markdown covering key themes and common mistakes",
  "formula_sheet_markdown": "Clean Markdown + LaTeX ($...$ / $$...$$) formula/rule/syntax cheat sheet extracted from these notes (or key definitions if non-math)",
  "likely_questions": [
    {
      "topic": "Short topic label",
      "question": "Likely exam question",
      "answer": "Concise model answer with steps/formulas"
    }
  ]
}
Include 5 to 8 likely_questions. Escape every LaTeX backslash inside JSON strings.

Notebook Contents:
${material}`;

    const parsed = await this.runStructuredTextTask(prompt, params.isOnline ?? true);
    if (parsed && typeof parsed.summary_markdown === 'string') {
      const questions = Array.isArray(parsed.likely_questions)
        ? parsed.likely_questions
            .map((q) => q as Record<string, unknown>)
            .filter((q) => typeof q.question === 'string' && typeof q.answer === 'string')
            .map((q) => ({
              topic: typeof q.topic === 'string' && q.topic.trim() ? q.topic.trim() : params.notebookName,
              question: String(q.question).trim(),
              answer: String(q.answer).trim(),
            }))
        : [];

      return {
        notebook_name: params.notebookName,
        summary_markdown: String(parsed.summary_markdown),
        formula_sheet_markdown:
          typeof parsed.formula_sheet_markdown === 'string' && parsed.formula_sheet_markdown.trim()
            ? parsed.formula_sheet_markdown
            : 'No mathematical formulas detected — review the high-yield definitions above.',
        likely_questions: questions,
      };
    }

    return {
      notebook_name: params.notebookName,
      summary_markdown: params.captures
        .slice(0, 8)
        .map((c) => `### ${c.title}\n${c.summary || c.visual_explanation || c.raw_content || ''}`)
        .join('\n\n'),
      formula_sheet_markdown:
        'Connect online AI in Settings to synthesize a unified LaTeX formula & definition sheet.',
      likely_questions: params.captures.slice(0, 4).map((c) => ({
        topic: c.key_concepts?.[0] || params.notebookName,
        question: `Explain the core principle behind "${c.title}".`,
        answer: c.summary || c.visual_explanation || c.raw_content || c.title,
      })),
    };
  }
}
