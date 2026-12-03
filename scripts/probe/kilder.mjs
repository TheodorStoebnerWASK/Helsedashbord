const UA = { 'User-Agent': 'wa-dashbord-probe/1.0 (github actions)' };
const get = async (u, o = {}) => { const r = await fetch(u, { headers: { ...UA, ...(o.headers || {}) }, method: o.method, body: o.body }); const t = await r.text(); return { s: r.status, t }; };
const vis = (navn, x, n = 1500) => console.log(`\n===== ${navn} =====\n${typeof x === 'string' ? x.slice(0, n) : JSON.stringify(x).slice(0, n)}`);
const steg = async (navn, fn) => { try { await fn(); } catch (e) { vis(navn + ' FEIL', e.message); } };
const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&';
await steg('stavanger', async () => {
  const r = await get(W + 'action=parse&prop=wikitext&page=' + encodeURIComponent('Liste over ordførere i Norge 2023–2027'));
  const wt = JSON.parse(r.t).parse.wikitext;
  for (const k of ['Stavanger', 'Tromsø', 'Bergen']) { const i = wt.indexOf(`[[${k}]]`); vis('rad ' + k, wt.slice(i - 30, i + 500)); }
  const br = wt.split('\n').filter((l) => /<br|<s>|<del>/i.test(l) && /^\|\s*\d{4}/.test(l)); vis('rader med br', br.join('\n'), 4000);
});
await steg('valgresultat', async () => {
  const k = await get('https://valgresultat.no/api/2023/ko/11/1103'); const j = JSON.parse(k.t); const { partier, _links, ...rest } = j; vis('ko 2023 stavanger keys', rest, 3000);
  const f = JSON.parse((await get('https://valgresultat.no/api/2023/fy/11')).t); const { partier: p2, _links: l2, ...r2 } = f; vis('fy 2023 rogaland', r2, 2000);
  for (const u of ['2019/ko', '2019/fy', '2021/st', '2015/ko', '2017/st', '2019/ko/11/1103', '2021/st/11/1103', '2015/ko/11/1103']) { const r = await get('https://valgresultat.no/api/' + u); vis('vr ' + u, r.s + ' ' + r.t.slice(0, 300)); }
});
await steg('ssb 11342', async () => { const r = await get('https://data.ssb.no/api/v0/no/table/11342'); vis('11342 meta', r.t, 2500); });
await steg('wikidata kommuner', async () => {
  const q = `SELECT ?nr ?kLabel ?senterLabel ?areal ?bef ?vapen ?nett WHERE { ?k wdt:P2504 ?nr. ?k wdt:P31 wd:Q755707. OPTIONAL{?k wdt:P36 ?senter} OPTIONAL{?k wdt:P2046 ?areal} OPTIONAL{?k wdt:P94 ?vapen} OPTIONAL{?k wdt:P856 ?nett} SERVICE wikibase:label { bd:serviceParam wikibase:language "nb,nn". } } LIMIT 2000`;
  const r = await get('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json' } });
  vis('wd status', r.s + ' len ' + r.t.length); const b = JSON.parse(r.t).results.bindings; vis('wd antall', b.length); vis('wd eks', b.filter((x) => ['1103', '0301', '4601'].includes(x.nr?.value)), 3000);
  const q2 = `SELECT ?k ?kLabel ?nr ?senterLabel ?vapen WHERE { ?k wdt:P31 wd:Q192299. OPTIONAL{?k wdt:P2504 ?nr} OPTIONAL{?k wdt:P36 ?senter} OPTIONAL{?k wdt:P94 ?vapen} SERVICE wikibase:label { bd:serviceParam wikibase:language "nb". } }`;
  const r2 = await get('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q2), { headers: { Accept: 'application/sparql-results+json' } }); vis('wd fylker', r2.s + ' ' + r2.t.slice(0, 4000), 4000);
});
await steg('wiki søk', async () => {
  for (const s of ['fylkesråd', 'byrådet i Oslo', 'byrådet i Bergen', 'fylkesrådet i Nordland', 'fylkesrådet i Troms', 'Liste over Norges fylkesordførere']) {
    const r = await get(W + 'action=query&list=search&srlimit=10&srsearch=' + encodeURIComponent(s)); vis('søk ' + s, JSON.parse(r.t).query.search.map((x) => x.title).join(' | '));
  }
  const fy = JSON.parse((await get(W + 'action=parse&prop=wikitext&page=' + encodeURIComponent('Liste over Norges fylkesordførere'))).t).parse.wikitext; vis('fylkesordf start', fy.slice(fy.indexOf('{|'), fy.indexOf('{|') + 2500), 2500);
});
await steg('pageimages', async () => {
  const r = await get(W + 'action=query&prop=pageimages|pageprops&piprop=thumbnail&pithumbsize=200&redirects=1&titles=' + encodeURIComponent('Anne Lindboe|Marit Warncke|Tormod Wilson Losnedal|Sissel Knutsen Hegdal|Eirik Lae Solberg')); vis('pageimages', r.t, 3000);
});
await steg('pop rss', async () => {
  for (const u of ['https://www.pollofpolls.no/rss_kommentar.php', 'https://www.pollofpolls.no/rss_maling.php']) { const r = await get(u); vis(u, r.s + ' ' + r.t, 3000); }
  const r = await get('https://www.pollofpolls.no/?cmd=Kommunestyre&kommune=1804'); vis('pop kommune side', r.s + ' ' + r.t.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 3000), 3000);
  const l = r.t.match(/lastned[^"']*/g); vis('lastned-lenker', [...new Set(l || [])].join('\n'));
});
