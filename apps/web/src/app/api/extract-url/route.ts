import '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const ExtractUrlSchema = z.object({
  url: z.string().url(),
});

function stripHtmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(nav|footer|header|aside)[\s\S]*?<\/\1>/gi, ' ');

  const text = withoutScripts
    .replace(/<\/(p|div|li|h1|h2|h3|h4|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, text };
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { url } = ExtractUrlSchema.parse(body);

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'RecallifyBot/1.0 (+Personal Knowledge Clipper)',
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Failed to fetch URL (${res.status})` },
        { status: 400 }
      );
    }

    const html = await res.text();
    const extracted = stripHtmlToText(html);
    return NextResponse.json({
      url,
      title: extracted.title || url,
      text: extracted.text.slice(0, 30000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to extract webpage';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
