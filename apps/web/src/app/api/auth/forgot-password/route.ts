import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { createPasswordResetToken, ensureDatabaseSchema, isDatabaseConfigured } from '@recallify/db';
import { z } from 'zod';

const ForgotSchema = z.object({
  email: z.string().email(),
});

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'Cloud accounts are not enabled on this workspace.' },
      { status: 503 }
    );
  }

  try {
    await ensureDatabaseSchema();
    const body = await request.json();
    const { email } = ForgotSchema.parse(body);

    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.EMAIL_FROM || 'Recallify <onboarding@resend.dev>';
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;

    const created = await createPasswordResetToken(email);
    let emailSent = false;

    if (created) {
      const resetUrl = `${origin.replace(/\/$/, '')}/?reset_token=${encodeURIComponent(created.rawToken)}`;
      if (resendKey) {
        const sendRes = await ipv4Fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [created.user.email],
            subject: 'Reset your Recallify password',
            html: `<p>Click the link below to set a new Recallify password (valid for 30 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
          }),
        });
        emailSent = sendRes.ok;
      } else if (process.env.NODE_ENV !== 'production') {
        console.info(`[Recallify dev password reset for ${created.user.email}]: ${resetUrl}`);
      }
    }

    return NextResponse.json({
      ok: true,
      emailConfigured: Boolean(resendKey),
      emailSent,
      message: resendKey
        ? 'If an account matches that email, a password reset link has been sent.'
        : 'Password reset email delivery is not configured on this server yet. Contact the administrator or continue with Google if linked to that email.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not start password reset.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
