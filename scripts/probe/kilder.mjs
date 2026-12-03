const UA = { 'User-Agent': 'wa-dashbord-probe/1.0 (github actions)' };
const get = async (u, o = {}) => { const r = await fetch(u, { headers: { ...UA, ...(o.headers || {}) }, method: o.method, body: o.body }); const t = await r.text(); return { s: r.status, t }; };
const vis = (navn, x, n = 1500) => console.log(`\n===== ${navn} =====\n${typeof x === 'string' ? x.slice(0, n) : JSON.stringify(x).slice(0, n)}`);
const steg = async (navn, fn) => { try { await fn(); } catch (e) { vis(navn + ' FEIL', e.message); } };
const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&';
await steg('råd', async () => {
  for (const s of ['Fylkesrådet i Nordland', 'Liste over fylkesråder i Troms', 'Oslo byråd', 'Bergens byråd', 'Tromsø byråd', 'Fylkesråd']) {
    const r = JSON.parse((await get(W + 'action=parse&prop=wikitext&redirects=1&page=' + encodeURIComponent(s))).t);
    const wt = r.parse?.wikitext || JSON.stringify(r).slice(0, 300);
    const i = Math.max(0, wt.search(/202[3-6]/));
    vis('side ' + s + ' (' + wt.length + ')', wt.slice(0, 1200) + '\n.....\n' + wt.slice(i - 200, i + 4000), 5500);
  }
});
await steg('ssb', async () => {
  const body = JSON.stringify({ query: [{ code: 'Region', selection: { filter: 'all', values: ['*'] } }, { code: 'ContentsCode', selection: { filter: 'all', values: ['*'] } }, { code: 'Tid', selection: { filter: 'top', values: ['1'] } }], response: { format: 'json-stat2' } });
  const r = await get('https://data.ssb.no/api/v0/no/table/11342', { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
  const j = JSON.parse(r.t); vis('ssb dims', { id: j.id, size: j.size, cont: j.dimension.ContentsCode.category, tid: j.dimension.Tid.category.label }, 2000);
  const reg = j.dimension.Region.category; const idx = reg.index; const n = j.size[1];
  for (const k of ['1103', '0301', '11', '03', 'K-1103']) if (idx[k] != null) vis('ssb ' + k, j.value.slice(idx[k] * n, idx[k] * n + n));
});
await steg('wd p18', async () => {
  const r = await get('https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=claims&ids=Q130530645|Q18764115'); const j = JSON.parse(r.t);
  vis('p18', Object.fromEntries(Object.entries(j.entities).map(([k, v]) => [k, v.claims?.P18?.[0]?.mainsnak?.datavalue?.value || null])));
});
