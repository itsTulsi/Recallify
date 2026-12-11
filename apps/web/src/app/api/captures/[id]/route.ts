import { NextResponse } from 'next/server';
import { getCaptureById, getScreenshotSignedUrl } from '@recallify/db';
import { UpdateCaptureInputSchema } from '@recallify/shared';
import { getAuthContext } from '@/lib/auth-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const capture = await getCaptureById(auth.supabase, id);
  if (!capture) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const screenshot_url = capture.screenshot_path
    ? await getScreenshotSignedUrl(auth.supabase, capture.screenshot_path)
    : null;

  return NextResponse.json({ capture: { ...capture, screenshot_url } });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const updates = UpdateCaptureInputSchema.parse(body);

    const { data, error } = await auth.supabase
      .from('captures')
      .update(updates)
      .eq('id', id)
      .select('*, notebook:notebooks(*)')
      .single();

    if (error) throw error;
    return NextResponse.json({ capture: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update capture';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await getCaptureById(auth.supabase, id);
  if (existing?.screenshot_path) {
    await auth.supabase.storage.from('screenshots').remove([existing.screenshot_path]);
  }

  const { error } = await auth.supabase.from('captures').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ deleted: true });
}
