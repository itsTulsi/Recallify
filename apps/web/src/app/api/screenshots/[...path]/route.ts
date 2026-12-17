import { NextResponse } from 'next/server';
import { readScreenshotFile } from '@recallify/db';
import { getAuthContext } from '@/lib/auth-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const auth = await getAuthContext(request);
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { path } = await context.params;
  const relPath = path.join('/');
  const file = await readScreenshotFile(auth.userId, relPath);
  if (!file) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.bytes), {
    status: 200,
    headers: {
      'Content-Type': file.mimeType,
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
