import { NextResponse } from 'next/server';
import { deleteNotebookById, listNotebooks, upsertNotebook } from '@recallify/db';
import { CreateNotebookInputSchema } from '@recallify/shared';
import { getAuthContext } from '@/lib/auth-helpers';

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const notebooks = await listNotebooks(auth.userId);
  return NextResponse.json({ notebooks });
}

export async function POST(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const input = CreateNotebookInputSchema.parse(body);

    const notebook = await upsertNotebook(auth.userId, {
      id: typeof body.id === 'string' ? body.id : undefined,
      name: input.name,
      description: input.description ?? null,
      icon: input.icon ?? 'folder',
      color: input.color,
      is_ai_generated: input.is_ai_generated ?? false,
    });

    return NextResponse.json({ notebook }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create notebook';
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
    return NextResponse.json({ error: 'Missing notebook id' }, { status: 400 });
  }

  await deleteNotebookById(auth.userId, id);
  return NextResponse.json({ deleted: true });
}
