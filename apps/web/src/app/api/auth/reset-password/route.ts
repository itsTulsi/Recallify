import { NextResponse } from 'next/server';
import { ensureDatabaseSchema, isDatabaseConfigured, resetPasswordWithToken } from '@recallify/db';
import { z } from 'zod';

const ResetSchema = z.object({
  token: z.string().min(16),
  password: z.string().min(6).max(128),
});

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Database not configured.' }, { status: 503 });
  }

  try {
    await ensureDatabaseSchema();
    const body = await request.json();
    const { token, password } = ResetSchema.parse(body);

    const updated = await resetPasswordWithToken(token, password);
    if (!updated) {
      return NextResponse.json(
        { error: 'This reset link is invalid or has expired.' },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not reset password.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
