import { NextResponse } from 'next/server';
import { listNotebooks, pickNotebookColor } from '@recallify/db';
import { CreateNotebookInputSchema } from '@recallify/shared';
import { getAuthContext } from '@/lib/auth-helpers';

export async function GET(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const notebooks = await listNotebooks(auth.supabase);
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

    const { data, error } = await auth.supabase
      .from('notebooks')
      .upsert(
        {
          ...(typeof body.id === 'string' ? { id: body.id } : {}),
          user_id: auth.userId,
          name: input.name.trim(),
          description: input.description ?? null,
          icon: input.icon ?? 'folder',
          color: input.color ?? pickNotebookColor(input.name),
          is_ai_generated: input.is_ai_generated ?? false,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (error) throw error;
    return NextResponse.json({ notebook: data }, { status: 201 });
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

  const { error } = await auth.supabase.from('notebooks').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ deleted: true });
}
