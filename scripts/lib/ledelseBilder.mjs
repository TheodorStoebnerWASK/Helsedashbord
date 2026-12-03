// Portretter av politisk ledelse for WA Maritim og WA Kritisk infrastruktur, lagret i public/ledelse/.
// 1) Stortingets personbilde for statsråder som er stortingsrepresentanter (navnet finnes i personregisteret).
// 2) Ellers portrettet fra personens artikkel på norsk Wikipedia (Wikimedia Commons, fritt lisensiert).
// 3) Til sist bildet (og:image) fra personens side på regjeringen.no (stenger ofte for automatisk henting).
// Et bilde hentes bare én gang; eksisterende filer røres ikke.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
export const filnavn = (navn) => navn.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.jpg';

async function lagre(url, fil) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!r.ok || !/image/.test(r.headers.get('content-type') || '')) return false;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 2000) return false;
  writeFileSync(fil, buf);
  return true;
}

async function fraWikipedia(navn) {
  const u = `https://no.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(navn)}&prop=pageimages&piprop=thumbnail&pithumbsize=400&format=json&formatversion=2&redirects=1`;
  const r = await fetch(u, { headers: { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) return null;
  const side = (await r.json()).query?.pages?.[0];
  return side?.thumbnail?.source || null;
}

async function fraRegjeringen(p, depUrl) {
  if (p.url) {
    const side = await (await fetch(p.url, { headers: UA, signal: AbortSignal.timeout(30000) })).text();
    const og = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i.exec(side)?.[1] || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/i.exec(side)?.[1];
    if (og) return new URL(og.replace(/&amp;/g, '&'), p.url).href;
  }
  const html = await (await fetch(depUrl, { headers: UA, signal: AbortSignal.timeout(30000) })).text();
  // Lenken til personens side har navnet som lenketekst
  const etternavn = p.navn.split(' ').pop();
  const lenker = [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], tekst: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() }));
  const l = lenker.find((x) => x.tekst.includes(p.navn)) || lenker.find((x) => x.tekst.includes(etternavn) && /politisk-ledelse|\/id\d+\/?$/.test(x.href));
  if (!l) return null;
  const side = await (await fetch(new URL(l.href, depUrl).href, { headers: UA, signal: AbortSignal.timeout(30000) })).text();
  const og = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i.exec(side)?.[1] || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/i.exec(side)?.[1];
  return og ? new URL(og.replace(/&amp;/g, '&'), depUrl).href : null;
}

/** Setter p.bilde for personene som har (eller får) et bilde. personer: Stortingets personregister (id → {navn}). */
export async function hentLedelseBilder(ledelse, personer, { rot, logg = console.log }) {
  const dir = `${rot}public/ledelse`;
  mkdirSync(dir, { recursive: true });
  const perNavn = new Map(Object.entries(personer || {}).map(([id, x]) => [x.navn, id]));
  for (const p of ledelse.personer || []) {
    const fil = p.bilde || filnavn(p.navn);
    if (!existsSync(`${dir}/${fil}`)) {
      try {
        const id = perNavn.get(p.navn);
        let ok = id && await lagre(`https://data.stortinget.no/eksport/personbilde?personid=${encodeURIComponent(id)}&storrelse=stort&erstatningsbilde=false`, `${dir}/${fil}`);
        if (!ok) {
          const url = await fraWikipedia(p.navn).catch(() => null);
          ok = url && await lagre(url, `${dir}/${fil}`);
        }
        if (!ok) {
          const url = await fraRegjeringen(p, p.dep || ledelse.kilde).catch(() => null);
          ok = url && await lagre(url, `${dir}/${fil}`);
        }
        logg(`Bilde ${p.navn}: ${ok ? 'hentet' : 'ikke funnet'}`);
      } catch (e) { logg(`Bilde ${p.navn}: ${e.message.slice(0, 80)}`); }
    }
    if (existsSync(`${dir}/${fil}`)) p.bilde = fil;
  }
}
