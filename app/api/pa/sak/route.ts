// Detaljer om én sak fra Stortingets åpne data: saksgang, dokumenter, vedtak og innstilling. Hentes ved behov.
// Beskyttet av middleware. Bare tall slippes gjennom som sak-id.
import type { NextRequest } from 'next/server';

const dato = (s?: string) => {
  const m = /^(\d\d)\.(\d\d)\.(\d{4})/.exec(s || '');
  return m && m[3] !== '0001' ? `${m[3]}-${m[2]}-${m[1]}` : undefined;
};
const HENDELSE: Record<string, string> = {
  FRAREP: 'Forslag fremsatt', FRAREG: 'Proposisjon eller melding fra regjeringen', SAK: 'Saken registrert', SENDT: 'Sendt til komiteen', FREMSATT: 'Forslag fremsatt', REFS: 'Referert i Stortinget', VOT: 'Votering', FORDEL: 'Fordelt til komité',
  HOERFRIST: 'Frist for høringsinnspill', HOER: 'Høring i komiteen', AVGFRIST: 'Frist for innstilling', AVGITT: 'Innstilling avgitt',
  KOMITE: 'Komitébehandling', BEH: 'Behandlet i Stortinget', BEHS: 'Behandlet i Stortinget', PLVOT: 'Votering i Stortinget', VEDTAK: 'Vedtak',
  SANKSJON: 'Sanksjonert i statsråd', LOVVEDTAK: 'Lovvedtak', BEHO: 'Behandlet i Odelstinget', BEHL: 'Behandlet i Lagtinget', BEHS2: 'Andre gangs behandling',
};
type Hendelse = { id?: string; dato?: string; publikasjonsReferanse?: { lenke_tekst?: string; lenke_url?: string } | null };
type Steg = { id?: string; navn?: string; saksgang_hendelse_liste?: Hendelse[] };
type Ref = { lenke_tekst?: string; lenke_url?: string; type?: number; undertype?: string | null };

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!/^\d{1,9}$/.test(id)) return Response.json({ feil: 'Ugyldig sak' }, { status: 400 });
  try {
    const res = await fetch(`https://data.stortinget.no/eksport/sak?sakid=${id}&format=json`, { next: { revalidate: 3600 } });
    if (!res.ok) return Response.json({ feil: `Stortingets API svarte ${res.status}` }, { status: 502 });
    const s = await res.json();
    const steg = ((s.saksgang?.saksgang_steg_liste || []) as Steg[]).map((st) => {
      // Samme hendelse står ofte flere ganger; behold én per type og dato
      const sett = new Set<string>();
      const hendelser = (st.saksgang_hendelse_liste || []).map((h) => ({
        id: h.id, navn: HENDELSE[h.id || ''] || h.id, dato: dato(h.dato),
        dok: h.publikasjonsReferanse?.lenke_tekst, url: h.publikasjonsReferanse?.lenke_url ? `https:${h.publikasjonsReferanse.lenke_url}` : undefined,
      })).filter((h) => { const k = `${h.id}|${h.dato}|${h.dok}`; if (sett.has(k)) return false; sett.add(k); return true; });
      return { navn: st.navn, hendelser };
    });
    const tekst = (x?: string) => (x || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || undefined;
    return Response.json({
      id: s.id, tittel: s.tittel, korttittel: s.korttittel, henvisning: s.henvisning, status: s.status, ferdig: s.ferdigbehandlet,
      saksgang: s.saksgang?.navn, steg,
      dokumenter: ((s.publikasjon_referanse_liste || []) as Ref[]).map((r) => ({ tekst: r.lenke_tekst, url: r.lenke_url ? `https:${r.lenke_url}` : undefined, type: r.undertype || undefined })),
      emner: (s.emne_liste || []).map((e: { navn: string }) => e.navn),
      kortvedtak: tekst(s.kortvedtak), vedtak: tekst(s.vedtakstekst)?.slice(0, 6000), innstilling: tekst(s.innstillingstekst)?.slice(0, 6000), parentes: tekst(s.parentestekst),
      relaterte: (s.sak_relasjon_liste || []).map((r: { relatert_sak_id: number; relatert_sak_korttittel?: string }) => ({ id: r.relatert_sak_id, tittel: r.relatert_sak_korttittel })),
    }, { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch (e) {
    return Response.json({ feil: `Kunne ikke hente saken (${(e as Error).message})` }, { status: 502 });
  }
}
