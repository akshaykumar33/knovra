import { NextResponse, type NextRequest } from 'next/server';

/**
 * The workspace API reads project source and writes project memory, so it only answers
 * requests addressed to this machine (blocks DNS rebinding) and same-origin mutations (blocks CSRF).
 * Set KNOVRA_ALLOW_REMOTE=1 to serve it on another interface deliberately.
 */
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const DEMO_COOKIE = 'knovra_demo'; // same name as lib/server/demo.ts, which needs Node and cannot load here

export function middleware(request: NextRequest) {
  const demo = process.env.KNOVRA_DEMO === '1';
  const api = request.nextUrl.pathname.startsWith('/api/');
  const host = request.headers.get('host') ?? '';
  if (api && !demo && process.env.KNOVRA_ALLOW_REMOTE !== '1' && !LOCAL_HOST.test(host)) {
    return NextResponse.json({ error: 'The Knovra workspace API only accepts requests to localhost.' }, { status: 403 });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('origin');
    if (origin && new URL(origin).host !== host) {
      return NextResponse.json({ error: 'Cross-origin changes are not allowed.' }, { status: 403 });
    }
  }
  if (demo && !request.cookies.has(DEMO_COOKIE)) {
    // Set it on the forwarded request too, so this first page already has its own project copy.
    const id = crypto.randomUUID();
    request.cookies.set(DEMO_COOKIE, id);
    const response = NextResponse.next({ request: { headers: new Headers(request.headers) } });
    response.cookies.set(DEMO_COOKIE, id, {
      httpOnly: true,
      secure: request.nextUrl.protocol === 'https:',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });
    return response;
  }
  return NextResponse.next();
}

export const config = { matcher: ['/api/:path*', '/app/:path*'] };
