import type { CaptureType } from '@recallify/shared';
import { Camera, FileText, Globe, Highlighter } from 'lucide-react';
import type { LocalCapture } from '@/lib/local-db';

export const TYPE_META: Record<
  CaptureType,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  screenshot: { label: 'Screenshot', icon: Camera },
  highlight: { label: 'Highlight', icon: Highlighter },
  webpage: { label: 'Webpage', icon: Globe },
  note: { label: 'Note', icon: FileText },
};

export function isPdfCapture(cap: Pick<LocalCapture, 'screenshot_url' | 'image_data_url' | 'screenshot_path'>): boolean {
  const src = cap.screenshot_url || cap.image_data_url || cap.screenshot_path || '';
  return src.startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(src);
}

export function capturePdfSrc(cap: LocalCapture): string | null {
  if (!isPdfCapture(cap)) return null;
  return cap.screenshot_url || cap.image_data_url || null;
}

export function captureImage(cap: LocalCapture): string | null {
  if (isPdfCapture(cap)) return null;
  return cap.screenshot_url || cap.image_data_url || null;
}

/** One-line plain-text preview of a memory. */
export function captureSnippet(cap: LocalCapture): string {
  const raw = cap.summary || cap.visual_explanation || cap.raw_content || cap.extracted_text || '';
  return raw
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/[#*$>`_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatListDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
