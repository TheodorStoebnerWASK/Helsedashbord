// Midlertidig probe: Bergens byråd, fylkestingssider på Wikipedia og ordførerbilder på kommunenes nettsider
import { readFile } from 'node:fs/promises';
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' };
const WUA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const vent = (ms) => new Promise((r) => setTimeout(r, ms));
async function wt(side) {
  await vent(1500);
  const r = await fetch(`https://no.wikipedia.org/w/api.php?format=json&formatversion=2&action=parse&prop=wikitext&redirects=1&page=${encodeURIComponent(side)}`, { headers: WUA });
  const j = await r.json(); return j.parse?.wikitext || `FEIL ${r.status} ${JSON.stringify(j.error || {}).slice(0, 80)}`;
}
const tekst = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
// Ordførerbilder på kommunenes nettsider
const lokal = JSON.parse(await readFile('data/pa/lokal.json', 'utf8'));
const utvalg = ['0301', '4601', '5001', '1103', '3301', '1804', '5501', '3201', '4204', '1506', '3403', '4020', '1108', '3905', '5503', '1813', '4640', '3107', '5007', '1505'];
const fylkesider = { '11': 'https://www.rogfk.no', '15': 'https://mrfylke.no', '18': 'https://www.nfk.no', '31': 'https://www.ostfoldfk.no', '32': 'https://www.akershus.no', '33': 'https://bfk.no', '34': 'https://innlandetfylke.no', '39': 'https://www.vestfoldfylke.no', '40': 'https://www.telemarkfylke.no', '42': 'https://agderfk.no', '46': 'https://www.vestlandfylke.no', '50': 'https://www.trondelagfylke.no', '55': 'https://www.tromsfylke.no', '56': 'https://www.ffk.no' };
const fylkeTest = Object.entries(fylkesider);
const mal = [...utvalg.map((nr) => ({ nr, navn: lokal.kommuner[nr]?.ordforer?.navn, nett: lokal.kommuner[nr]?.fakta?.nett })), ...Object.entries(fylkesider).map(([nr, nett]) => ({ nr: 'F' + nr, navn: lokal.fylker[nr]?.ordforer?.navn, nett }))];
const abs = (u, base) => { try { return new URL(u.replace(/&amp;/g, '&'), base).href; } catch { return null; } };
async function side(u) { const r = await fetch(u, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20000) }); return { url: r.url, html: r.ok ? await r.text() : '', status: r.status }; }
for (const m of mal) {
  if (!m.nett || !m.navn) { console.log(m.nr, 'mangler nett/navn'); continue; }
  try {
    const h = await side(m.nett);
    const lenker = [...h.html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]{0,200}?)<\/a>/gi)].map((x) => ({ href: abs(x[1], h.url), t: x[2].replace(/<[^>]+>/g, '').trim() })).filter((x) => x.href);
    const kand = lenker.filter((x) => /ordf(ø|o)rar?en|ordf(ø|o)rer|politisk leiing|politisk ledelse|fylkesordf/i.test(x.t + ' ' + x.href)).slice(0, 4);
    let funnet = null;
    const etternavn = m.navn.split(' ').pop();
    for (const k of [{ href: h.url }, ...kand]) {
      const s = k.href === h.url ? h : await side(k.href).catch(() => ({ html: '' }));
      for (const img of s.html.matchAll(/<img[^>]+>/gi)) {
        const tag = img[0];
        const src = /(?:data-src|src)="([^"]+)"/i.exec(tag)?.[1];
        const alt = /alt="([^"]*)"/i.exec(tag)?.[1] || '';
        if (src && (alt.includes(etternavn) || decodeURIComponent(src).toLowerCase().includes(etternavn.toLowerCase()))) { funnet = { side: k.href, src: abs(src, s.url || k.href), alt }; break; }
      }
      if (funnet) break;
      const og = /property="og:image"\s+content="([^"]+)"/i.exec(s.html)?.[1];
      if (og && k.href !== h.url && s.html.includes(etternavn)) { funnet = { side: k.href, src: og, alt: 'og:image', svak: true }; break; }
    }
    console.log(m.nr, m.navn, '|', h.status, m.nett, '| kandidater:', kand.map((x) => x.href).join(' '), '| BILDE:', funnet ? JSON.stringify(funnet) : 'nei');
  } catch (e) { console.log(m.nr, m.navn, 'FEIL', e.message.slice(0, 60)); }
}

// Bergens byråd fra kommunens side
for (const u of ['https://www.bergen.kommune.no/politikk/byradet', 'https://www.bergen.kommune.no/politikk/byradet/byradet']) {
  try { const s = await side(u); console.log('=== BERGEN', u, s.status, s.url); console.log(tekst(s.html).slice(0, 3000)); for (const img of [...s.html.matchAll(/<img[^>]+>/gi)].slice(0, 30)) console.log('  img', img[0].slice(0, 250)); } catch (e) { console.log('BERGEN FEIL', e.message); }
}
// Fylkeskommunenes politiske organer: lenker fra forsiden og fra politikksiden
for (const [nr, nett] of fylkeTest) {
  try {
    const h = await side(nett);
    const lenker = (html, base) => [...html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]{0,200}?)<\/a>/gi)].map((x) => ({ href: abs(x[1], base), t: x[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() })).filter((x) => x.href && x.href.includes(new URL(base).hostname));
    const pol = lenker(h.html, h.url).filter((x) => /politikk|politisk/i.test(x.t + x.href)).slice(0, 3);
    console.log(`=== FYLKE ${nr} ${h.url}`, pol.map((x) => `${x.t} -> ${x.href}`).join(' | '));
    const sett = new Set();
    for (const p of pol.slice(0, 2)) {
      const s = await side(p.href);
      for (const l of lenker(s.html, s.url)) if (/utval|utvalg|fylkesråd|komit|fylkesting|ordfør/i.test(l.t) && !sett.has(l.href)) { sett.add(l.href); console.log('   ', l.t.slice(0, 70), '->', l.href); }
    }
  } catch (e) { console.log('FYLKE', nr, 'FEIL', e.message.slice(0, 60)); }
}
