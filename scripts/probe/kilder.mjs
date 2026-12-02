const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)', Accept: 'application/sparql-results+json' };
const kjor = async (q) => { const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: UA }); const t = await r.text(); try { return JSON.parse(t).results.bindings; } catch { console.log('FEIL', t.slice(0, 200)); return []; } };
const pos = await kjor(`SELECT ?pos ?posLabel WHERE { ?pos rdfs:label "statssekretær"@nb. SERVICE wikibase:label { bd:serviceParam wikibase:language "nb". } }`);
console.log('POS', pos.map((b) => b.pos.value).join(' '));
for (const b of pos) {
  const id = b.pos.value.split('/').pop();
  const r = await kjor(`SELECT ?pLabel ?posLabel ?ofLabel ?start ?slutt ?partiLabel WHERE { { ?p p:P39 ?st. ?st ps:P39 wd:${id}. BIND(wd:${id} AS ?pos) } UNION { ?pos wdt:P279 wd:${id}. ?p p:P39 ?st. ?st ps:P39 ?pos. }
    OPTIONAL { ?st pq:P580 ?start } OPTIONAL { ?st pq:P582 ?slutt } OPTIONAL { ?st pq:P642 ?of } OPTIONAL { ?p wdt:P102 ?parti }
    FILTER(BOUND(?start) && ?start >= "2023-01-01T00:00:00Z"^^xsd:dateTime) SERVICE wikibase:label { bd:serviceParam wikibase:language "nb,nn,en". } } LIMIT 300`);
  console.log(`\n=== ${id}: ${r.length}`);
  for (const x of r) console.log([x.pLabel?.value, x.posLabel?.value, x.ofLabel?.value, x.start?.value?.slice(0, 10), x.slutt?.value?.slice(0, 10), x.partiLabel?.value].join(' | '));
}
