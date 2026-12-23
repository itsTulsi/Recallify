import type { Capture, DateFilterValue, ReviewRating } from './types';

/**
 * Extracts a clean hostname (without leading www.) from a URL string.
 */
export function extractDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const hostname = new URL(url).hostname;
    return hostname.replace(/^www\./i, '');
  } catch {
    return null;
  }
}

/**
 * Builds the canonical searchable text representation of a capture
 * for embedding generation and local semantic/keyword indexing.
 */
export function buildSearchableCaptureText(
  capture: Pick<
    Capture,
    'title' | 'summary' | 'visual_explanation' | 'extracted_text' | 'raw_content' | 'key_concepts' | 'source_url'
  >
): string {
  const parts = [
    capture.title ? `Title: ${capture.title}` : '',
    capture.summary ? `Summary: ${capture.summary}` : '',
    capture.visual_explanation ? `Visual Explanation: ${capture.visual_explanation}` : '',
    capture.key_concepts?.length ? `Concepts: ${capture.key_concepts.join(', ')}` : '',
    capture.extracted_text ? `Extracted Text: ${capture.extracted_text}` : '',
    capture.raw_content ? `Content: ${capture.raw_content}` : '',
    capture.source_url ? `Source: ${capture.source_url}` : '',
  ].filter(Boolean);

  return parts.join('\n\n');
}

/**
 * Splits long text into overlapping chunks for chunk-level vector indexing.
 */
export function chunkText(text: string, maxChars = 1400, overlapChars = 200): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    let end = Math.min(start + maxChars, normalized.length);
    if (end < normalized.length) {
      const lastBreak = Math.max(
        normalized.lastIndexOf('\n\n', end),
        normalized.lastIndexOf('. ', end),
        normalized.lastIndexOf(' ', end)
      );
      if (lastBreak > start + Math.floor(maxChars * 0.5)) {
        end = lastBreak + 1;
      }
    }

    const slice = normalized.slice(start, end).trim();
    if (slice) chunks.push(slice);

    if (end >= normalized.length) break;
    start = Math.max(end - overlapChars, start + 1);
  }

  return chunks;
}

/**
 * Computes cosine similarity between two equal-length vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    magA += va * va;
    magB += vb * vb;
  }

  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Normalizes a concept/tag label for consistent matching.
 */
export function normalizeConcept(concept: string): string {
  return concept.trim().replace(/\s+/g, ' ');
}

function parseLocalDateBoundary(ymd: string, endOfDay: boolean): Date | null {
  const match = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Converts a UI DateFilterValue (particular date or between two dates) into ISO bounds.
 */
export function dateFilterToBounds(filter: DateFilterValue): {
  from_date?: string;
  to_date?: string;
} {
  if (filter.mode === 'single') {
    const start = parseLocalDateBoundary(filter.date, false);
    const end = parseLocalDateBoundary(filter.date, true);
    if (!start || !end) return {};
    return { from_date: start.toISOString(), to_date: end.toISOString() };
  }

  if (filter.mode === 'range') {
    let start = filter.fromDate ? parseLocalDateBoundary(filter.fromDate, false) : null;
    let end = filter.toDate ? parseLocalDateBoundary(filter.toDate, true) : null;
    if (start && end && start.getTime() > end.getTime()) {
      const swappedStart = parseLocalDateBoundary(filter.toDate, false);
      const swappedEnd = parseLocalDateBoundary(filter.fromDate, true);
      start = swappedStart;
      end = swappedEnd;
    }
    return {
      ...(start ? { from_date: start.toISOString() } : {}),
      ...(end ? { to_date: end.toISOString() } : {}),
    };
  }

  return {};
}

/**
 * Checks whether an ISO timestamp falls within optional ISO date bounds.
 */
export function isTimestampInDateBounds(
  timestampIso: string,
  bounds: { from_date?: string; to_date?: string }
): boolean {
  if (!bounds.from_date && !bounds.to_date) return true;
  const ts = new Date(timestampIso).getTime();
  if (Number.isNaN(ts)) return false;
  if (bounds.from_date && ts < new Date(bounds.from_date).getTime()) return false;
  if (bounds.to_date && ts > new Date(bounds.to_date).getTime()) return false;
  return true;
}

const PINNED_STARTER_ORDER: Record<string, number> = {
  general: 0,
  research: 1,
  engineering: 2,
  design: 3,
};

/**
 * Deterministically orders notebooks so UI lists never shuffle across reloads or IndexedDB/Postgres syncs.
 */
export function sortNotebooks<T extends { id: string; name: string }>(notebooks: T[]): T[] {
  return [...notebooks].sort((a, b) => {
    const aPinned = PINNED_STARTER_ORDER[a.name.trim().toLowerCase()];
    const bPinned = PINNED_STARTER_ORDER[b.name.trim().toLowerCase()];
    if (aPinned !== undefined && bPinned !== undefined && aPinned !== bPinned) {
      return aPinned - bPinned;
    }
    if (aPinned !== undefined && bPinned === undefined) return -1;
    if (aPinned === undefined && bPinned !== undefined) return 1;

    const byName = a.name.trim().localeCompare(b.name.trim(), undefined, { sensitivity: 'base' });
    if (byName !== 0) return byName;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Computes the next spaced-repetition review state (SM-2 inspired) for a flashcard.
 */
export function computeNextReviewSM2(
  card: { ease_factor: number; interval_days: number; repetitions: number },
  rating: ReviewRating,
  now: Date = new Date()
): {
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  last_reviewed_at: string;
} {
  const qualityMap: Record<ReviewRating, number> = {
    again: 1,
    hard: 3,
    good: 4,
    easy: 5,
  };
  const q = qualityMap[rating];
  let ease = Number.isFinite(card.ease_factor) ? card.ease_factor : 2.5;
  let reps = card.repetitions ?? 0;
  let interval = card.interval_days ?? 0;

  if (q < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.max(1, Math.round(interval * ease));
    reps += 1;
  }

  if (rating === 'hard' && reps > 1) {
    interval = Math.max(1, Math.round(interval * 0.8));
  } else if (rating === 'easy') {
    interval = Math.max(2, Math.round(interval * 1.3));
  }

  ease = Math.max(1.3, Number((ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))).toFixed(2)));
  const next = new Date(now.getTime() + interval * 24 * 60 * 60 * 1000);

  return {
    ease_factor: ease,
    interval_days: interval,
    repetitions: reps,
    next_review_at: next.toISOString(),
    last_reviewed_at: now.toISOString(),
  };
}
