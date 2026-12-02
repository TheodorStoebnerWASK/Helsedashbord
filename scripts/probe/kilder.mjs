// Midlertidig: undersøker kildeformater for lokale målinger, statssekretærer og ordførere.
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const hent = async (u, kode) => { try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); const b = await r.arrayBuffer(); return new TextDecoder(kode || 'utf-8').decode(b); } catch (e) { return 'FEIL ' + e.message; } };
const P = 'https://www.pollofpolls.no/';
for (const t of ['kommune', 'fylke']) {
  const c = await hent(P + `lastned.csv?tabell=liste_galluper&type=${t}&kommuneid=0&start=2023-09-12&slutt=2026-12-02`, 'windows-1252');
  console.log(`\n===== CSV ${t} alle: ${c.split('\n').length} linjer\n` + c.split('\n').slice(0, 12).join('\n'));
}
const va = await hent(P + '?cmd=Kommunestyre&do=vispopalle', 'windows-1252');
const i = va.indexOf('<table'); console.log('\n===== vispopalle\n' + va.slice(i, i + 4000));
const ka = await hent(P + 'lastned.csv?tabell=pollofpollstabell&antall=5&type=fylke&tab=pop&kommuneid=0', 'windows-1252');
console.log('\n===== pop-tabell fylke\n' + ka.slice(0, 1500));
const kk = await hent(P + 'lastned.csv?tabell=pollofpollstabell&antall=5&type=kommune&tab=pop&kommuneid=0', 'windows-1252');
console.log('\n===== pop-tabell kommune\n' + kk.slice(0, 1500));
const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&action=parse&prop=wikitext&page=';
const wt = async (s) => { const t = await hent(W + encodeURIComponent(s)); try { return JSON.parse(t).parse.wikitext; } catch { return 'FEIL ' + t.slice(0, 200); } };
const reg = await wt('Jonas Gahr Støres regjering');
console.log('\n===== REG lengde', reg.length, '\nOVERSKRIFTER:', [...reg.matchAll(/^=+[^=\n]+=+\s*$/gm)].map((m) => m[0].trim()).join(' | '));
const s = reg.search(/=+\s*Statssekret/i); console.log('STATSSEKRETÆRER:\n' + reg.slice(s, s + 7000));
const r2 = reg.search(/=+\s*(Statsråder|Sammensetning|Medlemmer)/i); console.log('STATSRÅDER:\n' + reg.slice(r2, r2 + 2500));
const ord = await wt('Liste over ordførere i Norge 2023–2027');
console.log('\n===== ORD lengde', ord.length, '\n' + ord.slice(0, 3500));
for (const by of ['Oslo', 'Bergen', 'Trondheim', 'Tromsø', 'Karasjok']) { const o = ord.indexOf(`[[${by}`); console.log(`--- ${by}:`, ord.slice(o - 50, o + 400)); }
const fy = await wt('Liste over Norges fylkesordførere');
console.log('\n===== FYLKESORD lengde', fy.length, '\n' + fy.slice(0, 2500));
const n = fy.search(/2023/); console.log('--- 2023:', fy.slice(n - 500, n + 3000));
