import { NextResponse } from 'next/server';
import {
  ensureDatabaseSchema,
  isDatabaseConfigured,
  isScreenshotInPublicShare,
  readFileByRelativePath,
  readScreenshotFile,
} from '@recallify/db';
import { getAuthContext } from '@/lib/auth-helpers';

export async function GET(
  request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const relPath = path.join('/');
  const { searchParams } = new URL(request.url);
  const shareSlug = searchParams.get('share')?.trim();

  const auth = await getAuthContext(request).catch(() => null);
  let file: { bytes: Buffer; mimeType: string } | null = null;

  if (auth) {
    file = await readScreenshotFile(auth.userId, relPath);
  } else if (shareSlug && isDatabaseConfigured()) {
    await ensureDatabaseSchema();
    const allowed = await isScreenshotInPublicShare(shareSlug, relPath);
    if (allowed) {
      file = await readFileByRelativePath(relPath);
    }
  } else {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!file) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.bytes), {
    status: 200,
    headers: {
      'Content-Type': file.mimeType,
      'Cache-Control': shareSlug ? 'public, max-age=3600' : 'private, max-age=3600',
    },
  });
}
