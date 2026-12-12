/**
 * Thin proxy utility — forwards Next.js API route requests to the Express backend.
 * Passes the session cookie so the backend `authenticate` middleware can resolve the session.
 */
import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_API_URL || 'http://localhost:3001';

type ProxyOptions = {
  /** Override the backend path (default: req.nextUrl.pathname + search) */
  path?: string;
  /** Additional headers to forward to the backend */
  extraHeaders?: Record<string, string>;
  /** Stream a binary response (e.g. file download) instead of JSON */
  binary?: boolean;
};

/**
 * Forward a Next.js API request to the Express backend as-is.
 * - Copies method, headers, body, and cookies.
 * - For multipart form-data, pipes the raw body through.
 */
export async function proxyToBackend(
  req: NextRequest,
  opts: ProxyOptions = {}
): Promise<NextResponse> {
  const url = new URL(req.url);
  const backendPath = opts.path ?? (url.pathname + url.search);
  const backendUrl = `${BACKEND_URL}${backendPath}`;

  // Forward all headers, adding cookie passthrough
  const headers: Record<string, string> = {};
  req.headers.forEach((value, key) => {
    // Skip hop-by-hop headers
    if (['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host'].includes(key.toLowerCase())) return;
    headers[key] = value;
  });
  if (opts.extraHeaders) Object.assign(headers, opts.extraHeaders);

  // Set correct host for Express
  headers['host'] = new URL(BACKEND_URL).host;
  headers['x-forwarded-host'] = url.host;
  headers['x-forwarded-proto'] = url.protocol.replace(':', '');

  let body: BodyInit | undefined;
  const method = req.method.toUpperCase();
  if (!['GET', 'HEAD'].includes(method)) {
    body = req.body ?? undefined;
  }

  try {
    const upstream = await fetch(backendUrl, {
      method,
      headers,
      body,
      // @ts-ignore — Next.js fetch supports duplex for streaming
      duplex: body ? 'half' : undefined,
    });

    if (opts.binary) {
      const buffer = await upstream.arrayBuffer();
      const resHeaders = new Headers();
      upstream.headers.forEach((value, key) => {
        if (!['transfer-encoding', 'connection'].includes(key.toLowerCase())) {
          resHeaders.set(key, value);
        }
      });
      return new NextResponse(buffer, { status: upstream.status, headers: resHeaders });
    }

    const data = await upstream.json().catch(() => ({ error: 'Backend returned non-JSON response' }));
    return NextResponse.json(data, { status: upstream.status });
  } catch (err: any) {
    console.error(`[proxy] ${method} ${backendPath} failed:`, err?.message);
    return NextResponse.json({ error: 'Backend service unavailable' }, { status: 502 });
  }
}
