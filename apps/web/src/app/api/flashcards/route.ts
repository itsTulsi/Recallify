import { NextResponse } from 'next/server';
import {
  deleteFlashcardById,
  insertFlashcards,
  listFlashcards,
  reviewFlashcardById,
} from '@recallify/db';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';

const ReviewSchema = z.object({
  id: z.string().uuid(),
  rating: z.enum(['again', 'hard', 'good', 'easy']),
});

const SyncCardsSchema = z.object({
  capture_id: z.string().uuid(),
  cards: z.array(
    z.object({
      id: z.string().uuid().optional(),
      question: z.string().min(1),
      answer: z.string().min(1),
      hint: z.string().nullable().optional(),
    })
  ),
});

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const captureId = searchParams.get('capture_id') || undefined;
  const dueOnly = searchParams.get('due_only') === '1';

  const flashcards = await listFlashcards(auth.userId, { captureId, dueOnly });
  return NextResponse.json({ flashcards });
}

export async function POST(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = SyncCardsSchema.parse(body);
    const flashcards = await insertFlashcards(auth.userId, parsed.capture_id, parsed.cards);
    return NextResponse.json({ flashcards }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save flashcards';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = ReviewSchema.parse(body);
    const flashcard = await reviewFlashcardById(auth.userId, parsed.id, parsed.rating);
    if (!flashcard) {
      return NextResponse.json({ error: 'Flashcard not found' }, { status: 404 });
    }
    return NextResponse.json({ flashcard });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update review';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing flashcard id' }, { status: 400 });
  }

  await deleteFlashcardById(auth.userId, id);
  return NextResponse.json({ deleted: true });
}
