import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import { isSupabaseConfigured } from '@recallify/db';
import { getServerAISettings } from '@/lib/settings';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    ai_settings?: Record<string, unknown>;
  };

  const settings = getServerAISettings(body.ai_settings);
  const orchestrator = new AIOrchestrator(settings);
  const aiHealth = await orchestrator.getHealth(true);

  return NextResponse.json({
    supabaseConfigured: isSupabaseConfigured(),
    aiHealth,
  });
}

export async function GET() {
  const settings = getServerAISettings();
  const orchestrator = new AIOrchestrator(settings);
  const aiHealth = await orchestrator.getHealth(true);

  return NextResponse.json({
    supabaseConfigured: isSupabaseConfigured(),
    aiHealth,
  });
}
