import { ipv4Fetch } from '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { AIOrchestrator } from '@recallify/ai';
import { checkDatabaseHealth, isDatabaseConfigured } from '@recallify/db';
import { getServerAISettings } from '@/lib/settings';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    ai_settings?: Record<string, unknown>;
  };

  const settings = getServerAISettings(body.ai_settings);
  const orchestrator = new AIOrchestrator(settings, { fetchFn: ipv4Fetch });
  const [aiHealth, dbReachable] = await Promise.all([
    orchestrator.getHealth(true),
    checkDatabaseHealth(),
  ]);

  return NextResponse.json({
    dbConfigured: isDatabaseConfigured(),
    dbReachable,
    aiHealth,
  });
}

export async function GET() {
  const settings = getServerAISettings();
  const orchestrator = new AIOrchestrator(settings, { fetchFn: ipv4Fetch });
  const [aiHealth, dbReachable] = await Promise.all([
    orchestrator.getHealth(true),
    checkDatabaseHealth(),
  ]);

  return NextResponse.json({
    dbConfigured: isDatabaseConfigured(),
    dbReachable,
    aiHealth,
  });
}
