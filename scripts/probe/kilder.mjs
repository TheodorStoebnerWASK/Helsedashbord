// Midlertidig: undersøker kildeformater for lokale målinger, statssekretærer og ordførere.
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const hent = async (u, kode) => { try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); const b = await r.arrayBuffer(); return `${r.status} ` + new TextDecoder(kode || 'utf-8').decode(b); } catch (e) { return 'FEIL ' + e.message; } };
const vis = async (navn, u, n = 2500, kode) => { const t = await hent(u, kode); console.log(`\n===== ${navn}\n${u}\n${t.slice(0, n)}`); return t; };
const P = 'https://www.pollofpolls.no/';
const fy = await vis('POP fylkesting', P + '?cmd=Fylkesting', 400, 'windows-1252');
console.log('LENKER FY:', [...new Set([...fy.matchAll(/href="([^"]*(?:fylke|Fylke)[^"]*)"/g)].map((m) => m[1]))].slice(0, 60).join('\n'));
const ko = await vis('POP kommunestyre', P + '?cmd=Kommunestyre', 400, 'windows-1252');
console.log('LENKER KO:', [...new Set([...ko.matchAll(/href="([^"]*(?:kommune|Kommune)[^"]*)"/g)].map((m) => m[1]))].slice(0, 80).join('\n'));
await vis('POP kommune csv', P + 'lastned.csv?tabell=liste_galluper&type=kommune&start=2023-09-12&slutt=2026-12-02&kommuneid=301', 1500, 'windows-1252');
await vis('POP fylke csv', P + 'lastned.csv?tabell=liste_galluper&type=fylke&start=2023-09-12&slutt=2026-12-02&fylkesid=46', 1500, 'windows-1252');
await vis('POP fylke csv2', P + 'lastned.csv?tabell=liste_galluper&type=fylke&start=2023-09-12&slutt=2026-12-02&kommuneid=46', 1500, 'windows-1252');
await vis('POP oslo side', P + '?cmd=Kommunestyre&kommuneid=301', 3000, 'windows-1252');
const riks = await hent(P + 'lastned.csv?tabell=liste_galluper&type=riks&start=2008-01-01&slutt=2026-12-02&kommuneid=0', 'windows-1252');
console.log('\n===== RIKS 2008 linjer', riks.split('\n').length, riks.split('\n').slice(-3).join('\n'));
const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&';
const reg = await hent(W + 'action=parse&prop=wikitext&page=Regjeringen_St%C3%B8re');
const wt = (() => { try { return JSON.parse(reg.slice(4)).parse.wikitext; } catch { return reg.slice(0, 500); } })();
console.log('\n===== WIKI Regjeringen Støre lengde', wt.length);
console.log('OVERSKRIFTER:', [...wt.matchAll(/^=+[^=\n]+=+$/gm)].map((m) => m[0]).join(' | '));
const i = wt.search(/statssekret/i); console.log('STATSSEKRETÆR-UTDRAG:\n' + wt.slice(Math.max(0, wt.indexOf('Statssekret')), Math.max(0, wt.indexOf('Statssekret')) + 6000));
for (const q of ['ordførere 2023–2027', 'Liste over ordførere i Norge', 'fylkesordførere']) {
  const s = await hent(W + 'action=query&list=search&srlimit=10&srsearch=' + encodeURIComponent(q));
  try { console.log(`\n===== SØK ${q}:`, JSON.parse(s.slice(4)).query.search.map((x) => x.title).join(' | ')); } catch { console.log(s.slice(0, 300)); }
}
for (const side of ['Liste_over_Norges_ordførere', 'Liste_over_norske_ordførere', 'Fylkesordfører']) {
  const t = await hent(W + 'action=parse&prop=wikitext&page=' + encodeURIComponent(side));
  try { const w = JSON.parse(t.slice(4)).parse.wikitext; console.log(`\n===== SIDE ${side} lengde ${w.length}\n` + w.slice(0, 3000)); const o = w.indexOf('Oslo'); console.log('OSLO:', w.slice(o - 200, o + 400)); } catch { console.log(`\n===== SIDE ${side}: ` + t.slice(0, 200)); }
}
