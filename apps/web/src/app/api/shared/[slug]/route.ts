import { NextResponse } from 'next/server';
import { ensureDatabaseSchema, getSharedNotebookBySlug, isDatabaseConfigured } from '@recallify/db';

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Shared notebooks unavailable.' }, { status: 503 });
  }

  await ensureDatabaseSchema();
  const { slug } = await context.params;
  const shared = await getSharedNotebookBySlug(slug);
  if (!shared) {
    return NextResponse.json({ error: 'Shared notebook not found or link revoked.' }, { status: 404 });
  }

  return NextResponse.json(shared);
}
