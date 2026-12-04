// Kartlegger de åpne endepunktene i Forvaltningsdatabasens API (Sikt): OpenAPI-beskrivelsen og noen eksempeloppslag.
const B = 'https://forvaltningsdatabasen-api.sikt.no';
const UA = { 'User-Agent': 'WA-PublicAffairs-dashbord (statistikk)', Accept: 'application/json' };
const vis = (o, n = 1500) => JSON.stringify(o).slice(0, n);
for (const p of ['/v3/api-docs/Ekstern', '/v3/api-docs']) {
  try {
    const r = await fetch(B + p, { headers: UA }); console.log(`\n### ${p} ${r.status}`);
    if (!r.ok) continue;
    const j = await r.json();
    for (const [sti, m] of Object.entries(j.paths || {})) for (const [metode, o] of Object.entries(m)) console.log(`${metode.toUpperCase()} ${sti} ${(o.parameters || []).map((x) => `${x.name}${x.required ? '*' : ''}`).join(',')} :: ${(o.summary || '').slice(0, 90)}${o.security?.length ? ' [token]' : ''}`);
    break;
  } catch (e) { console.log(`${p} FEIL ${e.message}`); }
}
const args = (process.argv[2] || '').split(' ').filter(Boolean);
for (const p of args.length ? args : ['/api/v1/enheter?q=helsedirektoratet', '/api/v1/enheter/koder', '/api/v1/enheter/enhetsregisteret/sok?q=helsedirektoratet', '/api/v1/utvalg/sok?q=helse', '/api/v1/tabell']) {
  try { const r = await fetch(B + p, { headers: UA }); const t = await r.text(); console.log(`\n### ${p} ${r.status} ${t.length} tegn\n${t.slice(0, 2500)}`); } catch (e) { console.log(`${p} FEIL ${e.message}`); }
}
