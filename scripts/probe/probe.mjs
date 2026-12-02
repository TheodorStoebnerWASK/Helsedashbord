// Midlertidig: sjekker hva Wikidata har om statssekretærer i departementene. Skriver bare ut struktur.
const q = `SELECT ?p ?pLabel ?posLabel ?start ?bilde WHERE {
  ?pos wdt:P279* wd:Q15991262 .
  ?p p:P39 ?st . ?st ps:P39 ?pos ; pq:P580 ?start .
  FILTER NOT EXISTS { ?st pq:P582 ?slutt }
  FILTER(?start > "2021-01-01"^^xsd:dateTime)
  OPTIONAL { ?p wdt:P18 ?bilde }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "nb,nn,en". }
} LIMIT 300`;
const alt = `SELECT ?pos ?posLabel WHERE { ?pos rdfs:label ?l . FILTER(LANG(?l)="nb" && STRSTARTS(?l, "statssekretær i")) SERVICE wikibase:label { bd:serviceParam wikibase:language "nb". } } LIMIT 50`;
for (const [navn, sparql] of [['under Q15991262', q], ['posisjoner', alt]]) {
  const r = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`, { headers: { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)', Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(60000) }).catch((e) => ({ status: 0, text: async () => e.message }));
  const t = await r.text();
  console.log(`=== ${navn} ${r.status}`);
  try { for (const b of JSON.parse(t).results.bindings) console.log(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))); } catch { console.log(t.slice(0, 500)); }
}
