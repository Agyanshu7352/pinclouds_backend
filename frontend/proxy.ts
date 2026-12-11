import { NextRequest, NextResponse } from 'next/server';
import { lookupActor } from './lib/auth/sessionResolver';

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (/^\/(?:admin|organization|recruiter|import)(?:\/|$)/.test(path)) {
    try {
      const actor = await lookupActor(req);
      if (!actor) {
        const login = new URL('/login', req.url);
        login.searchParams.set('redirect', path);
        return NextResponse.redirect(login);
      }
      if ((path.startsWith('/admin') || path === '/import') && actor.role !== 'platform_admin') {
        return NextResponse.redirect(new URL('/recruiter/search', req.url));
      }
      if (path.startsWith('/organization') && (!actor.companyId || actor.membershipRole !== 'ORG_ADMIN')) {
        return NextResponse.redirect(new URL('/recruiter/search', req.url));
      }
    } catch {
      return new NextResponse('Session verification temporarily unavailable', { status: 503 });
    }
  }
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV === 'development';
  const policy = [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
    "form-action 'self'", "script-src 'self' 'nonce-" + nonce + "'" + (dev ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data: blob:",
    "connect-src 'self'" + (dev ? ' ws: wss:' : ''),
  ].join('; ');
  const headers = new Headers(req.headers);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
export const config = { matcher: ['/((?!api/|_next/|favicon.ico|logo1?\\.png).*)'] };

