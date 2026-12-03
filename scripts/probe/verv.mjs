// Midlertidig probe: ordførerbilder via politikksiden, og fylkeskommunenes organer med ledere
import { readFile } from 'node:fs/promises';
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'nb-NO,nb;q=0.9' };
const abs = (u, base) => { try { return new URL(u.replace(/&amp;/g, '&'), base).href.replace(/#.*$/, ''); } catch { return null; } };
const dekod = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');
const tekst = (h) => dekod(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
async function side(u) { const r = await fetch(u, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20000) }); return { url: r.url, html: r.ok ? await r.text() : '', status: r.status }; }
const lenker = (html, base) => [...html.matchAll(/<a\b[^>]*href="([^"#][^"]*)"[^>]*>([\s\S]{0,300}?)<\/a>/gi)].map((x) => ({ href: abs(x[1], base), t: dekod(x[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() })).filter((x) => x.href && /^https?:/.test(x.href));
function bildeFor(html, base, navn) {
  const etter = navn.split(' ').pop().toLowerCase();
  const forn = navn.split(' ')[0].toLowerCase();
  for (const img of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = img[0];
    const src = /\b(?:data-src|src)="([^"]+)"/i.exec(tag)?.[1] || /srcset="([^" ,]+)/i.exec(tag)?.[1];
    if (!src || /logo|ikon|icon|\.svg/i.test(src)) continue;
    const alt = dekod(/alt="([^"]*)"/i.exec(tag)?.[1] || '').toLowerCase();
    const fil = decodeURIComponent(src).toLowerCase();
    if (alt.includes(etter) || (fil.includes(etter) && fil.includes(forn)) || (fil.includes(etter.replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a')))) return { src: abs(src, base), alt };
  }
  return null;
}
async function ordforerBilde(nett, navn) {
  const besokt = new Set();
  const ko = [{ href: nett, d: 0 }];
  while (ko.length && besokt.size < 7) {
    const { href, d } = ko.shift();
    if (besokt.has(href)) continue; besokt.add(href);
    let s; try { s = await side(href); } catch { continue; }
    const b = bildeFor(s.html, s.url, navn);
    if (b) return { ...b, side: s.url, steg: besokt.size };
    if (d >= 2) continue;
    const host = new URL(s.url || href).hostname;
    const l = lenker(s.html, s.url).filter((x) => new URL(x.href).hostname === host);
    const ord = l.filter((x) => /ordf(ø|o)r(ar|er)|fylkesordf/i.test(x.t + ' ' + x.href) && !/kalender|nyhet|aktuelt|valg-|calendar/i.test(x.href));
    const pol = l.filter((x) => /^(politikk|politikk og (samfunn|administrasjon|demokrati)|politikk og organisasjon|lokaldemokrati|politisk(e)? (organisering|ledelse|leiing|styring)|folkevalgte|politikere|politikarar)/i.test(x.t));
    for (const x of [...ord.slice(0, 3), ...pol.slice(0, 2)]) ko.push({ href: x.href, d: d + 1 });
  }
  return null;
}
const lokal = JSON.parse(await readFile('data/pa/lokal.json', 'utf8'));
const alle = Object.entries(lokal.kommuner).filter(([, k]) => k.fakta?.nett && k.ordforer?.navn);
const utvalg = alle.filter((_, i) => i % 9 === 0);
let treff = 0;
await Promise.all([0, 1, 2, 3].map(async (t) => {
  for (let i = t; i < utvalg.length; i += 4) {
    const [nr, k] = utvalg[i];
    const b = await ordforerBilde(k.fakta.nett, k.ordforer.navn).catch(() => null);
    if (b) treff++;
    console.log('KOMMUNE', nr, k.navn, '|', k.ordforer.navn, '|', b ? `JA steg ${b.steg} ${b.src.slice(0, 140)} (alt: ${b.alt.slice(0, 40)})` : 'nei');
  }
}));
console.log(`KOMMUNER: ${treff} av ${utvalg.length}`);
const fylkesider = { '03': 'https://www.oslo.kommune.no', '11': 'https://www.rogfk.no', '15': 'https://mrfylke.no', '18': 'https://www.nfk.no', '31': 'https://www.ofk.no', '32': 'https://www.afk.no', '33': 'https://bfk.no', '34': 'https://innlandetfylke.no', '39': 'https://www.vestfoldfylke.no', '40': 'https://www.telemarkfylke.no', '42': 'https://agderfk.no', '46': 'https://www.vestlandfylke.no', '50': 'https://www.trondelagfylke.no', '55': 'https://www.tromsfylke.no', '56': 'https://www.ffk.no' };
for (const [nr, nett] of Object.entries(fylkesider)) {
  const navn = lokal.fylker[nr]?.ordforer?.navn;
  const b = navn ? await ordforerBilde(nett, navn).catch((e) => ({ feil: e.message })) : null;
  console.log('FYLKE', nr, navn, '|', b ? JSON.stringify(b).slice(0, 220) : 'nei');
  // Organer: lenker under politikksiden, og ledere på hver organside
  try {
    const h = await side(nett);
    const pol = lenker(h.html, h.url).filter((x) => /^politikk|politisk organisering|politisk ledelse/i.test(x.t)).slice(0, 2);
    const organer = new Map();
    for (const p of pol) {
      const s = await side(p.href);
      for (const l of lenker(s.html, s.url)) if (/hovud?utval|utvalg|utvalet|utvalget|fylkesråd|fylkesutval|komit/i.test(l.t) && !/kalender|calendar|ungdom|eldre|funksjon|kontroll|klagenemnd|valgstyre|administrasjonsutval/i.test(l.t + l.href) && l.t.length < 90) organer.set(l.href, l.t);
      for (const l of lenker(s.html, s.url)) if (/^(politiske utvalg|utvalg|råd og utvalg|politisk ledelse og utvalg|hovedutvalg|politiske organ)/i.test(l.t)) { const s2 = await side(l.href); for (const l2 of lenker(s2.html, s2.url)) if (/hovud?utval|utvalg|utvalet|fylkesråd|fylkesutval|komit/i.test(l2.t) && !/kalender|calendar|ungdom|eldre|funksjon|kontroll|klagenemnd|valgstyre/i.test(l2.t + l2.href) && l2.t.length < 90) organer.set(l2.href, l2.t); }
    }
    console.log('  ORGANER', organer.size);
    for (const [u, t] of [...organer].slice(0, 12)) {
      const s = await side(u).catch(() => ({ html: '' }));
      const tx = tekst(s.html);
      const leder = /(?:Leiar|Leder|Utvalsleiar|Utvalgsleder)\s*:?\s*([A-ZÆØÅ][\p{L}.'-]+(?:\s+[A-ZÆØÅ][\p{L}.'-]+){1,3})\s*[(,]\s*([\p{L}]{1,12})/u.exec(tx);
      const i = tx.search(/Leiar|Leder/);
      console.log('   ', t, '->', u, '| LEDER:', leder ? `${leder[1]} (${leder[2]})` : 'nei', '| ctx:', i >= 0 ? tx.slice(i, i + 160) : '');
    }
  } catch (e) { console.log('  FEIL organer', e.message.slice(0, 60)); }
}
