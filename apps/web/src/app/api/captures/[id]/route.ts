import { NextResponse } from 'next/server';
import {
  deleteCaptureById,
  deleteScreenshotFile,
  getCaptureById,
  updateCaptureById,
} from '@recallify/db';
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
  const capture = await getCaptureById(auth.userId, id);
  if (!capture) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return NextResponse.json({ capture });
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

    const capture = await updateCaptureById(auth.userId, id, updates);
    if (!capture) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    return NextResponse.json({ capture });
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
  const existing = await getCaptureById(auth.userId, id);
  if (existing?.screenshot_path) {
    await deleteScreenshotFile(existing.screenshot_path);
  }

  await deleteCaptureById(auth.userId, id);
  return NextResponse.json({ deleted: true });
}
