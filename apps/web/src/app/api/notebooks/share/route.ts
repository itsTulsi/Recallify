import { NextResponse } from 'next/server';
import { toggleNotebookShare } from '@recallify/db';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';

const ShareBodySchema = z.object({
  notebook_id: z.string().uuid(),
  is_public: z.boolean(),
});

export async function POST(request: Request) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json(
      { error: 'Sign in required to create public shareable notebook links.' },
      { status: 401 }
    );
  }

  try {
    const parsed = ShareBodySchema.parse(await request.json());
    const notebook = await toggleNotebookShare(auth.userId, parsed.notebook_id, parsed.is_public);
    if (!notebook) {
      return NextResponse.json({ error: 'Notebook not found.' }, { status: 404 });
    }
    return NextResponse.json({
      notebook,
      sharePath: notebook.share_slug ? `/shared/${notebook.share_slug}` : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update share settings';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
