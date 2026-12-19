import '@/lib/node-dns';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const ExtractUrlSchema = z.object({
  url: z.string().url(),
});

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const IMAGE_EXT_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
};

function inferImageMime(urlStr: string, contentType: string): string | null {
  const ct = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (ct.startsWith('image/') && ct !== 'image/svg+xml') {
    return ct === 'image/jpg' ? 'image/jpeg' : ct;
  }
  try {
    const pathname = new URL(urlStr).pathname.toLowerCase();
    for (const [ext, mime] of Object.entries(IMAGE_EXT_MIME)) {
      if (pathname.endsWith(ext) && !ct.includes('text/html')) {
        return mime;
      }
    }
  } catch {
    // Ignore invalid URL pathname
  }
  return null;
}

function titleFromImageUrl(urlStr: string): string {
  try {
    const pathname = new URL(urlStr).pathname;
    const base = pathname.split('/').pop() ?? '';
    const cleaned = decodeURIComponent(base)
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/-\d+x\d+$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    return cleaned || 'Captured Image';
  } catch {
    return 'Captured Image';
  }
}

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
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return NextResponse.json({ error: 'Only HTTP/HTTPS URLs are supported.' }, { status: 400 });
    }

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; RecallifyBot/1.0; +https://recallify-virid.vercel.app)',
        Accept: 'image/png,image/jpeg,image/webp,image/gif,text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Failed to fetch URL (${res.status})` },
        { status: 400 }
      );
    }

    const contentType = res.headers.get('content-type') ?? '';
    const imageMime = inferImageMime(url, contentType);

    if (imageMime) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength === 0) {
        return NextResponse.json({ error: 'Fetched image was empty.' }, { status: 400 });
      }
      if (buf.byteLength > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'Image is too large (max 12 MB).' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        kind: 'image' as const,
        url,
        title: titleFromImageUrl(url),
        imageBase64: `data:${imageMime};base64,${buf.toString('base64')}`,
        imageMimeType: imageMime,
      });
    }

    const lowerCt = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
    if (
      lowerCt &&
      !lowerCt.startsWith('text/') &&
      !lowerCt.includes('html') &&
      !lowerCt.includes('json') &&
      !lowerCt.includes('xml')
    ) {
      return NextResponse.json(
        { error: `Unsupported URL content type (${lowerCt}). Paste a webpage URL or a direct PNG/JPG/WebP image URL.` },
        { status: 400 }
      );
    }

    const html = await res.text();
    const extracted = stripHtmlToText(html);
    return NextResponse.json({
      kind: 'webpage' as const,
      url,
      title: extracted.title || url,
      text: extracted.text.slice(0, 30000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to extract webpage';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
