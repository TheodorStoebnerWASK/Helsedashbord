import { NextResponse, type NextRequest } from 'next/server';
import { STI, tilgangFor, tilganger } from './lib/auth';

export async function middleware(req: NextRequest) {
  const har = await tilganger((n) => req.cookies.get(n)?.value);
  const trenger = tilgangFor(req.nextUrl.pathname);
  if (trenger ? har.includes(trenger) : har.length > 0) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith('/api/')) return new NextResponse('Ikke innlogget', { status: 401 });
  const url = req.nextUrl.clone();
  url.search = '';
  // Innlogget på et annet dashbord: gå dit i stedet for å vise innloggingen
  if (har.length && req.nextUrl.pathname === '/') { url.pathname = STI[har[0]]; return NextResponse.redirect(url); }
  url.pathname = '/login';
  if (trenger && trenger !== 'helse') url.searchParams.set('til', trenger);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!login|api/login|api/cron/|_next/static|_next/image|favicon|wa-mark|wa-logo|fonts|team/|hod/|ledelse/|logo/|parti/|kart/).*)'],
};
