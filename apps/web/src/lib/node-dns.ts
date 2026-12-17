import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';

let configured = false;

export function ensureIpv4FirstDns(): void {
  if (configured) return;
  try {
    dns.setDefaultResultOrder('ipv4first');
    configured = true;
  } catch {
    // Ignore
  }
}

ensureIpv4FirstDns();

/**
 * Node.js fetch implementation that forces IPv4 (`family: 4`) via node:http/https,
 * bypassing Next.js/undici's cached IPv6-first dispatcher on Windows dual-stack networks.
 */
export async function ipv4Fetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const url = input instanceof URL ? input : new URL(String(input));
  const isHttps = url.protocol === 'https:';
  const transport = isHttps ? https : http;

  const headers: Record<string, string> = {};
  if (init?.headers) {
    const h = new Headers(init.headers);
    h.forEach((value, key) => {
      headers[key] = value;
    });
  }

  const bodyData =
    init?.body === undefined || init?.body === null
      ? undefined
      : typeof init.body === 'string'
        ? Buffer.from(init.body)
        : init.body instanceof Uint8Array
          ? Buffer.from(init.body)
          : Buffer.from(String(init.body));

  if (bodyData && !headers['content-length'] && !headers['Content-Length']) {
    headers['Content-Length'] = String(bodyData.byteLength);
  }

  return new Promise<Response>((resolve, reject) => {
    const req = transport.request(
      url,
      {
        method: init?.method || 'GET',
        headers,
        family: 4,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const resHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) resHeaders.append(k, item);
            } else if (v !== undefined) {
              resHeaders.set(k, v);
            }
          }
          resolve(
            new Response(buf, {
              status: res.statusCode ?? 200,
              statusText: res.statusMessage ?? '',
              headers: resHeaders,
            })
          );
        });
      }
    );

    if (init?.signal) {
      if (init.signal.aborted) {
        req.destroy(init.signal.reason instanceof Error ? init.signal.reason : new Error('Aborted'));
        return reject(init.signal.reason ?? new DOMException('Aborted', 'AbortError'));
      }
      const onAbort = () => {
        const reason = init.signal?.reason ?? new DOMException('The operation was aborted due to timeout', 'TimeoutError');
        req.destroy(reason instanceof Error ? reason : new Error('Aborted'));
        reject(reason);
      };
      init.signal.addEventListener('abort', onAbort, { once: true });
      req.on('close', () => init.signal?.removeEventListener('abort', onAbort));
    }

    req.on('error', reject);
    if (bodyData) req.write(bodyData);
    req.end();
  });
}
