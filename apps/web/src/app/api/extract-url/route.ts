import '@/lib/node-dns';
import http from 'node:http';
import https from 'node:https';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth-helpers';
import { enforceAIRateLimit } from '@/lib/rate-limit';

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

function nodeFetchWithRedirects(
  targetUrl: string,
  headers: Record<string, string>,
  redirectsLeft = 5
): Promise<{ status: number; contentType: string; buffer: Buffer }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const transport = parsed.protocol === 'https:' ? https : http;
    const req = transport.request(
      parsed,
      { method: 'GET', headers, timeout: 15000 },
      (res) => {
        const status = res.statusCode ?? 200;
        const location = res.headers.location;
        if ([301, 302, 303, 307, 308].includes(status) && location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(location, parsed).toString();
          nodeFetchWithRedirects(nextUrl, headers, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > MAX_IMAGE_BYTES + 1024 * 1024) {
            req.destroy(new Error('Response exceeds maximum allowed size (12 MB).'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const ct = res.headers['content-type'];
          resolve({
            status,
            contentType: Array.isArray(ct) ? ct[0] ?? '' : ct ?? '',
            buffer: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Request timed out while fetching URL.')));
    req.on('error', reject);
    req.end();
  });
}

async function fetchExternalUrl(url: string): Promise<{
  status: number;
  contentType: string;
  buffer: Buffer;
}> {
  const headers: Record<string, string> = {
    'User-Agent': 'RecallifyBot/1.0 (+Personal Knowledge Clipper)',
    Accept: '*/*',
  };

  try {
    const res = await fetch(url, {
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    return {
      status: res.status,
      contentType: res.headers.get('content-type') ?? '',
      buffer: Buffer.from(await res.arrayBuffer()),
    };
  } catch {
    // Fallback to node:http/https when undici encounters CDN/TLS socket resets (e.g. UND_ERR_SOCKET)
    return nodeFetchWithRedirects(url, headers);
  }
}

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
    const auth = await getAuthContext(request).catch(() => null);
    const limited = await enforceAIRateLimit(request, auth, { scope: 'extract_url' });
    if (limited) return limited;

    const body = await request.json();
    const { url } = ExtractUrlSchema.parse(body);
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return NextResponse.json({ error: 'Only HTTP/HTTPS URLs are supported.' }, { status: 400 });
    }

    const res = await fetchExternalUrl(url);

    if (res.status < 200 || res.status >= 400) {
      return NextResponse.json(
        { error: `Failed to fetch URL (${res.status})` },
        { status: 400 }
      );
    }

    const contentType = res.contentType;
    const imageMime = inferImageMime(url, contentType);

    if (imageMime) {
      const buf = res.buffer;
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

    const html = res.buffer.toString('utf8');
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
