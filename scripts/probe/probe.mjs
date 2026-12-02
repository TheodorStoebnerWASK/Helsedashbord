const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const get = async (u, h = {}) => { const r = await fetch(u, { headers: { ...UA, ...h }, signal: AbortSignal.timeout(60000) }); return [r.status, await r.text()]; };
let [s, t] = await get('https://valgresultat.no/api/2023/ko');
let j = JSON.parse(t);
console.log('KO keys', Object.keys(j).join(','), '| links', JSON.stringify(j._links).slice(0, 600));
console.log('KO partier', JSON.stringify(j.partier?.slice(0, 2)).slice(0, 1200));
console.log('KO mandater', JSON.stringify(j.mandater || j.stemmer || j.opptalt).slice(0, 400));
const rel = j._links?.related || [];
console.log('REL', JSON.stringify(rel.slice(0, 3)));
const f = rel[0]?.href;
if (f) { [s, t] = await get('https://valgresultat.no' + f); const fj = JSON.parse(t); console.log('FYLKE', f, Object.keys(fj).join(','), JSON.stringify(fj._links?.related?.slice(0, 2)));
  const k = fj._links?.related?.[0]?.href; if (k) { [s, t] = await get('https://valgresultat.no' + k); const kj = JSON.parse(t); console.log('KOMMUNE', k, JSON.stringify(kj.id), JSON.stringify(kj.partier?.slice(0, 2)).slice(0, 1500)); } }
const q = `SELECT ?k ?nr ?kLabel ?ord ?ordLabel ?partiLabel WHERE { ?k wdt:P31 wd:Q755707; wdt:P2504 ?nr. OPTIONAL { ?k p:P6 ?st. ?st ps:P6 ?ord. FILTER NOT EXISTS { ?st pq:P582 ?slutt } OPTIONAL { ?ord wdt:P102 ?parti } } SERVICE wikibase:label { bd:serviceParam wikibase:language "nb". } }`;
[s, t] = await get('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { Accept: 'application/sparql-results+json' });
const b = JSON.parse(t).results.bindings;
console.log('WD', s, b.length, 'med ordfører', b.filter((x) => x.ordLabel).length, JSON.stringify(b.slice(0, 3).map((x) => [x.nr?.value, x.kLabel?.value, x.ordLabel?.value, x.partiLabel?.value])));
