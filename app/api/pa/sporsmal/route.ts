// Teksten i ett spørsmål og statsrådens svar, hentet ved behov fra spørsmålssiden på stortinget.no.
// Stortingets API (enkeltsporsmal) gir ikke lenger tekstene, men de er publisert på stortinget.no.
// Beskyttet av middleware. Bare tallene i id og en fast liste med typer slippes gjennom.
import type { NextRequest } from 'next/server';

const STI: Record<string, string> = {
  skriftlig: 'Skriftlige-sporsmal-og-svar/Skriftlig-sporsmal',
  muntlig: 'Sporretimesporsmal',
  interpellasjon: 'Interpellasjoner/Interpellasjon',
};

const rens = (html: string) => html
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/<!--.*?-->/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();

/** Teksten etter en overskrift, frem til neste overskrift på samme eller høyere nivå. */
function del(html: string, overskrift: RegExp) {
  const m = overskrift.exec(html);
  if (!m) return undefined;
  const rest = html.slice(m.index + m[0].length);
  const slutt = rest.search(/<h[1-3][\s>]|<\/main>|class="[^"]*footer/i);
  const t = rens(slutt >= 0 ? rest.slice(0, slutt) : rest.slice(0, 20000));
  return t || undefined;
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  const type = req.nextUrl.searchParams.get('type') || 'skriftlig';
  if (!/^\d{1,9}$/.test(id) || !STI[type]) return Response.json({ feil: 'Ugyldig spørsmål' }, { status: 400 });
  const url = `https://www.stortinget.no/no/Saker-og-publikasjoner/Sporsmal/${STI[type]}/?qnid=${id}`;
  try {
    const res = await fetch(url, { headers: { Accept: 'text/html' }, next: { revalidate: 3600 } });
    if (!res.ok) return Response.json({ feil: `stortinget.no svarte ${res.status}`, url }, { status: 502 });
    const html = await res.text();
    const start = html.indexOf('epos-sporsmal');
    const kropp = start >= 0 ? html.slice(start) : html;
    const svar = del(kropp, /<h2[^>]*>\s*Svar\s*<\/h2>/i);
    const ut = {
      url,
      sporsmal: del(kropp, /<h2[^>]*>\s*Spørsmål\s*<\/h2>/i),
      begrunnelse: del(kropp, /<h3[^>]*>\s*Begrunnelse\s*<\/h3>/i),
      svar,
    };
    return Response.json(ut, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch (e) {
    return Response.json({ feil: `Kunne ikke hente fra stortinget.no (${(e as Error).message})`, url }, { status: 502 });
  }
}
