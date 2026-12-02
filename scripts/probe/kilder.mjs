const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const hent = async (u) => { try { return await (await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) })).text(); } catch (e) { return 'FEIL ' + e.message; } };
const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&';
for (const q of ['statssekretærer Støres regjering', 'Liste over statssekretærer', 'statssekretær Finansdepartementet 2025']) {
  try { console.log(`\n===== SØK ${q}:`, JSON.parse(await hent(W + 'action=query&list=search&srlimit=12&srsearch=' + encodeURIComponent(q))).query.search.map((x) => x.title).join(' | ')); } catch (e) { console.log(e.message); }
}
const wt = async (s) => { try { return JSON.parse(await hent(W + 'action=parse&prop=wikitext&page=' + encodeURIComponent(s))).parse.wikitext; } catch { return ''; } };
const reg = await wt('Jonas Gahr Støres regjering');
const a = reg.indexOf('=== Statsråder ==='); console.log('\n===== STATSRÅD-TABELL\n' + reg.slice(a + 2500, a + 9000));
for (const s of ['Liste over norske statssekretærer', 'Statssekretærer i Jonas Gahr Støres regjering', 'Liste over statssekretærer i Støres regjering']) {
  const w = await wt(s); console.log(`\n===== SIDE ${s} lengde ${w.length}\n` + w.slice(0, 2500)); const f = w.indexOf('2025'); if (f > 0) console.log('--- 2025:\n' + w.slice(f - 300, f + 3000));
}
