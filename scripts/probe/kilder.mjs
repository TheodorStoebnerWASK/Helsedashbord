const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)', Accept: 'application/sparql-results+json' };
const q = `SELECT ?pLabel ?posLabel ?ofLabel ?start ?slutt ?partiLabel WHERE {
  ?p p:P39 ?st. ?st ps:P39 ?pos. ?pos rdfs:label ?l. FILTER(LANG(?l)="nb" && CONTAINS(LCASE(?l), "statssekretær"))
  OPTIONAL { ?st pq:P580 ?start } OPTIONAL { ?st pq:P582 ?slutt } OPTIONAL { ?st pq:P642 ?of } OPTIONAL { ?p wdt:P102 ?parti }
  FILTER(!BOUND(?start) || ?start >= "2021-10-01T00:00:00Z"^^xsd:dateTime)
  SERVICE wikibase:label { bd:serviceParam wikibase:language "nb,nn,en". } } LIMIT 400`;
const r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { headers: UA });
const j = await r.json();
console.log('ANTALL', j.results.bindings.length);
for (const b of j.results.bindings) console.log([b.pLabel?.value, b.posLabel?.value, b.ofLabel?.value, b.start?.value?.slice(0, 10), b.slutt?.value?.slice(0, 10), b.partiLabel?.value].join(' | '));
