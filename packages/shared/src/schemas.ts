import { z } from 'zod';

export const CaptureTypeSchema = z.enum(['screenshot', 'highlight', 'webpage', 'note']);

export const AIProviderTypeSchema = z.enum(['cloud', 'local', 'fallback', 'none']);

export const ProcessingStatusSchema = z.enum(['pending', 'processing', 'completed', 'failed']);

export const VisualRegionSchema = z.object({
  label: z.string().min(1).max(80),
  kind: z.enum(['formula', 'error', 'diagram', 'text']).default('text'),
  box_2d: z.tuple([
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
  ]),
  explanation: z.string().min(1).max(600),
});

export const AIAnalysisResultSchema = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().min(1),
  visual_explanation: z.string().nullable().default(null),
  ocr_text: z.string().nullable().default(null),
  key_concepts: z.array(z.string().min(1).max(60)).max(12).default([]),
  suggested_notebook: z.string().min(1).max(80).default('General'),
  visual_regions: z.array(VisualRegionSchema).max(10).default([]).optional(),
});

export const CreateCaptureInputSchema = z.object({
  id: z.string().uuid().optional(),
  type: CaptureTypeSchema,
  title: z.string().max(200).optional(),
  raw_content: z.string().nullable().optional(),
  extracted_text: z.string().nullable().optional(),
  source_url: z.string().url().nullable().optional().or(z.literal('')).transform((v) => (v === '' ? null : v ?? null)),
  captured_at: z.string().datetime().optional(),
  notebook_id: z.string().uuid().nullable().optional(),
  image_base64: z.string().nullable().optional(),
  image_mime_type: z.string().nullable().optional(),
  screenshot_path: z.string().nullable().optional(),
  visual_regions: z.array(VisualRegionSchema).max(10).optional(),
});

export const UpdateCaptureInputSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  raw_content: z.string().nullable().optional(),
  extracted_text: z.string().nullable().optional(),
  visual_explanation: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  key_concepts: z.array(z.string().min(1).max(60)).optional(),
  notebook_id: z.string().uuid().nullable().optional(),
});

export const CreateNotebookInputSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(300).nullable().optional(),
  icon: z.string().max(16).optional(),
  color: z.string().max(32).optional(),
  is_ai_generated: z.boolean().optional(),
});

export const SearchQuerySchema = z.object({
  query: z.string().min(1).max(500),
  notebook_id: z.string().uuid().optional(),
  type: CaptureTypeSchema.optional(),
  concept: z.string().optional(),
  from_date: z.string().optional(),
  to_date: z.string().optional(),
  limit: z.number().int().min(1).max(50).default(20),
});
