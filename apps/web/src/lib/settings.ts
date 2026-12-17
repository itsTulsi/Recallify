import type { AIRuntimeSettings } from '@recallify/shared';

const STORAGE_KEY = 'recallify_ai_settings_v1';

export const DEFAULT_AI_SETTINGS: AIRuntimeSettings = {
  cloudApiKey: '',
  cloudModel: 'gemini-3-flash-preview',
  cloudEmbeddingModel: 'gemini-embedding-001',
  ollamaBaseUrl: process.env.NEXT_PUBLIC_OLLAMA_BASE_URL || 'http://localhost:11434',
  ollamaVisionModel: process.env.NEXT_PUBLIC_OLLAMA_VISION_MODEL || 'qwen2.5vl:3b',
  ollamaTextModel: process.env.NEXT_PUBLIC_OLLAMA_TEXT_MODEL || 'qwen2.5vl:3b',
  ollamaEmbedModel: process.env.NEXT_PUBLIC_OLLAMA_EMBED_MODEL || 'all-minilm',
  enableOfflineLocalAI: false,
  autoUpgradeOnReconnect: true,
  preferOffline: false,
};

export function loadClientAISettings(): AIRuntimeSettings {
  if (typeof window === 'undefined') return DEFAULT_AI_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    return { ...DEFAULT_AI_SETTINGS, ...(JSON.parse(raw) as Partial<AIRuntimeSettings>) };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveClientAISettings(settings: Partial<AIRuntimeSettings>): AIRuntimeSettings {
  const merged = { ...loadClientAISettings(), ...settings };
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  }
  return merged;
}

export function getServerAISettings(clientOverrides?: Partial<AIRuntimeSettings>): AIRuntimeSettings {
  return {
    cloudApiKey: clientOverrides?.cloudApiKey || process.env.GEMINI_API_KEY || '',
    cloudModel: clientOverrides?.cloudModel || process.env.GEMINI_MODEL || 'gemini-3-flash-preview',
    cloudEmbeddingModel:
      clientOverrides?.cloudEmbeddingModel || process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
    ollamaBaseUrl:
      clientOverrides?.ollamaBaseUrl || process.env.NEXT_PUBLIC_OLLAMA_BASE_URL || 'http://localhost:11434',
    ollamaVisionModel:
      clientOverrides?.ollamaVisionModel || process.env.NEXT_PUBLIC_OLLAMA_VISION_MODEL || 'qwen2.5vl:3b',
    ollamaTextModel:
      clientOverrides?.ollamaTextModel || process.env.NEXT_PUBLIC_OLLAMA_TEXT_MODEL || 'qwen2.5vl:3b',
    ollamaEmbedModel:
      clientOverrides?.ollamaEmbedModel || process.env.NEXT_PUBLIC_OLLAMA_EMBED_MODEL || 'all-minilm',
    enableOfflineLocalAI: clientOverrides?.enableOfflineLocalAI ?? false,
    autoUpgradeOnReconnect: clientOverrides?.autoUpgradeOnReconnect ?? true,
    preferOffline: clientOverrides?.preferOffline ?? false,
  };
}
