import arkiv from '@/data/pa/regjeringen-arkiv.json';

// Alt som er hentet fra regjeringen.no sine RSS-strømmer (nyheter og dokumenter per departement og dokumenttype),
// i kompakt form. Bygges inn ved deploy. Beskyttet av middleware.
export const dynamic = 'force-static';

type Post = { dep?: number; tittel: string; beskrivelse?: string; lenke: string; dato: string; type: string; feed?: string };

export function GET() {
  const poster = Object.entries(arkiv as Record<string, Post>)
    .map(([id, p]) => ({ id, dep: p.dep, t: p.tittel, b: p.beskrivelse ? p.beskrivelse.replace(/\s+/g, ' ').slice(0, 260) : undefined, u: p.lenke, d: p.dato, k: p.type, n: p.feed === 'Nyhet' ? 1 : undefined }))
    .sort((a, b) => b.d.localeCompare(a.d));
  // Første publisering per strøm (departement og type) brukes til å skille manglende historikk fra perioder uten aktivitet
  return Response.json({ antall: poster.length, poster }, { headers: { 'Cache-Control': 'private, max-age=600' } });
}
