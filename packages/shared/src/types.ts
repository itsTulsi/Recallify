export type CaptureType = 'screenshot' | 'highlight' | 'webpage' | 'note';

export type AIProviderType = 'cloud' | 'local' | 'fallback' | 'none';

export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type SyncStatus = 'synced' | 'pending_upload' | 'local_processed' | 'needs_upgrade';

export interface Notebook {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  is_ai_generated: boolean;
  share_slug?: string | null;
  is_public?: boolean;
  shared_at?: string | null;
  created_at: string;
  updated_at: string;
  capture_count?: number;
}

export interface VisualRegion {
  label: string;
  kind: 'formula' | 'error' | 'diagram' | 'text';
  box_2d: [number, number, number, number];
  explanation: string;
}

export interface Capture {
  id: string;
  user_id: string;
  notebook_id: string | null;
  type: CaptureType;
  title: string;
  raw_content: string | null;
  extracted_text: string | null;
  visual_explanation: string | null;
  visual_regions?: VisualRegion[];
  summary: string | null;
  key_concepts: string[];
  source_url: string | null;
  source_domain: string | null;
  screenshot_path: string | null;
  screenshot_url?: string | null;
  captured_at: string;
  ai_provider: AIProviderType;
  needs_visual_analysis: boolean;
  processing_status: ProcessingStatus;
  created_at: string;
  updated_at: string;
  notebook?: Notebook | null;
}

export interface CaptureChunk {
  id: string;
  capture_id: string;
  chunk_index: number;
  content: string;
}

export interface AIAnalysisResult {
  title: string;
  summary: string;
  visual_explanation: string | null;
  ocr_text: string | null;
  key_concepts: string[];
  suggested_notebook: string;
  visual_regions?: VisualRegion[];
}

export interface SearchFilters {
  notebook_id?: string;
  type?: CaptureType;
  concept?: string;
  from_date?: string;
  to_date?: string;
  limit?: number;
}

export interface DateFilterValue {
  mode: 'all' | 'single' | 'range';
  date: string;
  fromDate: string;
  toDate: string;
}

export interface SearchResult {
  capture: Capture;
  score: number;
  match_source: 'semantic' | 'keyword' | 'hybrid' | 'local';
  matched_snippet?: string;
}

export interface AIRuntimeSettings {
  cloudApiKey?: string;
  cloudModel?: string;
  cloudEmbeddingModel?: string;
  ollamaBaseUrl: string;
  ollamaVisionModel: string;
  ollamaTextModel: string;
  ollamaEmbedModel: string;
  enableOfflineLocalAI?: boolean;
  autoUpgradeOnReconnect?: boolean;
  preferOffline?: boolean;
}

export interface AIHealthStatus {
  online: boolean;
  cloudConfigured: boolean;
  ollamaReachable: boolean;
  ollamaModels: string[];
  hasOllamaVision: boolean;
  hasOllamaText: boolean;
  hasOllamaEmbed: boolean;
}

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface Flashcard {
  id: string;
  user_id: string;
  capture_id: string;
  capture_title?: string | null;
  question: string;
  answer: string;
  hint?: string | null;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AskMemorySource {
  id: string;
  title: string;
  type: CaptureType;
  snippet: string;
  captured_at: string;
  score: number;
}

export interface ExamPrepQuestion {
  question: string;
  answer: string;
  topic: string;
}

export interface ExamPrepKit {
  notebook_name: string;
  summary_markdown: string;
  formula_sheet_markdown: string;
  likely_questions: ExamPrepQuestion[];
}
