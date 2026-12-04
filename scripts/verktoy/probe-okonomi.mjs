// Kartlegger kilder til Økonomi-fanen: hvilke offisielle data som kan hentes automatisk. Kjøres manuelt i GitHub Actions.
const UA = { 'User-Agent': 'WA-dashbord/1.0 (kartlegging av offentlige data)' };
const kort = (s, n = 600) => s.replace(/\s+/g, ' ').slice(0, n);
async function sjekk(url, { vis = 400, lenker } = {}) {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000), redirect: 'follow' });
    const type = r.headers.get('content-type') || '';
    const buf = Buffer.from(await r.arrayBuffer());
    console.log(`\n## ${r.status} ${url} [${type}] ${buf.length} byte${r.url !== url ? ` -> ${r.url}` : ''}`);
    if (/json|text|xml|html/.test(type)) {
      const t = buf.toString('utf8');
      if (lenker) {
        const l = [...new Set([...t.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => lenker.test(h)))];
        console.log('  lenker:', l.slice(0, 60).join('\n    '));
      } else console.log('  ', kort(t, vis));
    }
  } catch (e) { console.log(`\n## FEIL ${url}: ${e.message}`); }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const del = (process.argv[2] || 'alle').split(',');
// «url:https://a|https://b» sjekker bare de oppgitte adressene
if (del[0].startsWith('url:')) { for (const u of process.argv[2].slice(4).split('|')) await sjekk(u, { vis: 1500 }); process.exit(0); }
const med = (x) => del.includes('alle') || del.includes(x);

if (med('budsjett')) {
  await sjekk('https://statsregnskapet.dfo.no/', { lenker: /./ });
  await sjekk('https://statsregnskapet.dfo.no/api', { vis: 800 });
  await sjekk('https://statsregnskapet.dfo.no/api/v1', { vis: 800 });
  await sjekk('https://www.statsbudsjettet.no/', { lenker: /statsbudsjett|gul|xls|csv|tall|data/i });
  await sjekk('https://www.statsbudsjettet.no/statsbudsjettet-2026/', { lenker: /xls|csv|gul|tall|data|pdf/i });
  await sjekk('https://www.statsbudsjettet.no/statsbudsjettet-2025/', { lenker: /xls|csv|gul|tall|data|pdf/i });
  await sjekk('https://www.statsbudsjettet.no/Statsbudsjettet-2015/', { lenker: /xls|csv|gul|tall|data|pdf/i });
  await sjekk('https://www.regjeringen.no/no/tema/okonomi-og-budsjett/statsbudsjett/id1437/', { vis: 200 });
  // Felles datakatalog
  for (const q of ['statsbudsjett', 'statsregnskap', 'gul bok', 'bevilgning', 'skattesatser', 'enova', 'innovasjon norge tilskudd', 'forskningsrådet prosjekt', 'oljefondet']) {
    try {
      const r = await fetch('https://search.api.fellesdatakatalog.digdir.no/search', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, pagination: { size: 10, page: 0 } }) });
      const j = await r.json();
      console.log(`\n## FDK «${q}» ${r.status}:`, (j.hits || []).map((h) => `\n    ${h.searchType || h.type} | ${h.title?.nb || h.title?.no || JSON.stringify(h.title)} | ${h.organization?.name || h.publisher?.name || ''} | ${(h.distribution || []).map((d) => d.accessURL || d.downloadURL).flat().slice(0, 2).join(' ')} | id ${h.id}`).join(''));
    } catch (e) { console.log('FDK feil', q, e.message); }
  }
}
if (med('ssb')) {
  for (const q of ['prognoser', 'statsbudsjett', 'statsregnskap', 'oljekorrigert', 'pensjonsfond', 'konkurser', 'nyetablerte foretak', 'sykefravær', 'uføretrygd', 'ledige stillinger', 'boligprisindeks', 'reallønn', 'husholdningenes gjeld', 'konsum husholdninger', 'eksport varer', 'investeringer', 'produktivitet', 'befolkningsframskrivinger', 'forsørgerbyrde', 'nasjonalregnskap næring', 'strukturstatistikk', 'virksomheter næring', 'utenfor arbeid', 'offentlig forvaltning utgifter', 'COFOG', 'skatt']) {
    try {
      const r = await fetch(`https://data.ssb.no/api/pxwebapi/v2/tables?query=${encodeURIComponent(q)}&lang=no&pageSize=25`, { headers: UA });
      const j = await r.json();
      console.log(`\n## SSB «${q}»:`, (j.tables || []).map((t) => `\n    ${t.id} ${t.firstPeriod}-${t.lastPeriod} ${t.label}`).join(''));
    } catch (e) { console.log('SSB feil', q, e.message); }
    await pause(2500);
  }
}
if (med('nb')) {
  await sjekk('https://data.norges-bank.no/api/dataflow/all/all/latest?format=sdmx-json', { vis: 3000 });
  await sjekk('https://www.norges-bank.no/tema/pengepolitikk/Pengepolitisk-rapport-med-vurdering-av-finansiell-stabilitet/', { lenker: /xls|csv|data|tall/i });
  await sjekk('https://www.nbim.no/no/fondet/markedsverdien/', { lenker: /api|json|xls|csv/i });
  await sjekk('https://www.nbim.no/api/fund/marketvalue', { vis: 400 });
}
if (med('int')) {
  await sjekk('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/une_rt_m?geo=NO&geo=SE&geo=DK&geo=FI&geo=EU27_2020&s_adj=SA&age=TOTAL&sex=T&unit=PC_ACT&sinceTimePeriod=2025-06', { vis: 600 });
  await sjekk('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_manr?geo=NO&geo=SE&geo=DK&geo=FI&geo=EU27_2020&coicop=CP00&sinceTimePeriod=2025-06', { vis: 600 });
  await sjekk('https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10a_main?geo=NO&geo=SE&geo=DK&geo=FI&na_item=TE&sector=S13&unit=PC_GDP&sinceTimePeriod=2020', { vis: 600 });
  await sjekk('https://sdmx.oecd.org/public/rest/data/OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA,/Q..NOR+SWE+DNK+FIN.S1..B1GQ.....GY.?startPeriod=2024-Q1&dimensionAtObservation=AllDimensions&format=jsondata', { vis: 600 });
}
if (med('annet')) {
  await sjekk('https://www.skatteetaten.no/satser/', { lenker: /satser\// });
  await sjekk('https://prosjektbanken.forskningsradet.no/', { vis: 300 });
  await sjekk('https://api.prosjektbanken.forskningsradet.no/', { vis: 300 });
  await sjekk('https://www.enova.no/om-enova/om-organisasjonen/prosjektliste/', { lenker: /xls|csv|api|data/i });
  await sjekk('https://data.stortinget.no/eksport/saker?sesjonid=2025-2026', { vis: 300 });
  await sjekk('https://lovdata.no/dokument/STV/forskrift/2025-12-12-2601', { vis: 200 });
  await sjekk('https://api.lovdata.no/v1/publicData/list', { vis: 1200 });
}
if (med('dfo')) {
  await sjekk('https://statsregnskapet.dfo.no/last-ned', { lenker: /./ });
  // Siden er en React-app: let etter API-kall i skriptene
  try {
    const html = await (await fetch('https://statsregnskapet.dfo.no/last-ned', { headers: UA })).text();
    const skript = [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => m[1]);
    for (const s of skript.slice(0, 6)) {
      const u = s.startsWith('http') ? s : 'https://statsregnskapet.dfo.no' + s;
      const t = await (await fetch(u, { headers: UA })).text();
      const treff = [...new Set([...t.matchAll(/["'`]((?:https?:\/\/[^"'`\s]*)?\/(?:api|data|download|last-ned|files|eksport)[^"'`\s]{0,120})["'`]/gi)].map((m) => m[1]))];
      console.log(`\n## skript ${u} ${t.length} tegn:`, treff.slice(0, 60).join('\n    '));
      const fil = [...new Set([...t.matchAll(/[\w\-/.]+\.(?:csv|xlsx|zip|json)\b/g)].map((m) => m[0]))];
      console.log('  filer:', fil.slice(0, 40).join(' '));
    }
  } catch (e) { console.log('skriptfeil', e.message); }
  for (const id of ['66f4c82a-6692-3207-8958-9d563db1c137', '9eb93365-70e2-3049-9dea-de99268f524b', '260ac6dd-b392-310d-b606-7ec7c4ccd65c', '349766ba-b5fd-3a04-8d82-77ec8928d6f2', 'f22fcb84-be00-39f3-bf34-2b1585ded227']) {
    await sjekk(`https://search.api.fellesdatakatalog.digdir.no/datasets/${id}`, { vis: 2500 });
  }
  await sjekk('https://data.enova.no/', { vis: 600 });
  await sjekk('https://www.skatteetaten.no/satser/', { lenker: /satser\/[a-z]/ });
}
if (med('lov')) {
  const { execSync } = await import('node:child_process');
  try {
    execSync('curl -sL -o /tmp/avd1.tar.bz2 https://api.lovdata.no/v1/publicData/get/lovtidend-avd1-2001-2025.tar.bz2 && mkdir -p /tmp/lov && tar -xjf /tmp/avd1.tar.bz2 -C /tmp/lov', { stdio: 'inherit' });
    console.log(execSync('ls /tmp/lov | head; find /tmp/lov -type f | wc -l; grep -rlis "skattevedtak\\|om skatt av inntekt og formue" /tmp/lov | head -30', { encoding: 'utf8', maxBuffer: 1e8 }));
    const f = execSync('grep -rlis "om skatt av inntekt og formue mv. for inntektsåret 2025" /tmp/lov | head -1', { encoding: 'utf8' }).trim();
    if (f) console.log('FIL', f, execSync(`sed -e 's/<[^>]*>/ /g' "${f}" | tr -s ' \\n' | head -c 6000`, { encoding: 'utf8' }));
  } catch (e) { console.log('lovdata feil', e.message.slice(0, 300)); }
  try {
    const j = await (await fetch('https://data.norges-bank.no/api/dataflow/all/all/latest?format=sdmx-json', { headers: UA })).json();
    console.log('NB dataflows:', j.data.dataflows.map((f) => `${f.id}: ${f.names?.no || f.name}`).join('\n  '));
  } catch (e) { console.log('nb feil', e.message); }
}
if (med('skatt')) {
  const { execSync } = await import('node:child_process');
  const sh = (c) => execSync(c, { encoding: 'utf8', maxBuffer: 1e9 });
  sh('mkdir -p /tmp/lov && cd /tmp/lov && for f in lovtidend-avd1-2001-2025 lovtidend-avd1-2026; do curl -sL -o $f.tar.bz2 https://api.lovdata.no/v1/publicData/get/$f.tar.bz2 && tar -xjf $f.tar.bz2; done');
  const tittel = (f) => (/<title>([^<]*)<\/title>/i.exec(sh(`head -c 4000 "${f}"`)) || [])[1] || '';
  const filer = sh('ls /tmp/lov/lti/2013/*.xml /tmp/lov/lti/2019/*.xml /tmp/lov/lti/2024/*.xml /tmp/lov/lti/2025/*.xml /tmp/lov/lti/2026/*.xml 2>/dev/null').trim().split('\n');
  const vedtak = filer.map((f) => [f, tittel(f)]).filter(([, t]) => /^Stortingsvedtak/i.test(t));
  console.log('STORTINGSVEDTAK:\n  ' + vedtak.map(([f, t]) => `${f.replace('/tmp/lov/lti/', '')} ${t}`).join('\n  '));
  const tekst = (f) => sh(`sed -e 's/<[^>]*>/ /g' "${f}" | tr -s ' \\n'`);
  for (const [f, t] of vedtak.filter(([f, t]) => /2024|2025|2026/.test(f) && /skatt av inntekt og formue|avgifter mv\. til folketrygden|merverdiavgift|CO2|særavgift|grunnrente/i.test(t)).slice(0, 8)) {
    const x = tekst(f);
    console.log(`\n##### ${t}\n`);
    for (const re of [/§ 2-1 \. Formuesskatt til staten[\s\S]{0,900}/, /§ 2-3 \. Formuesskatt til kommunene[\s\S]{0,500}/, /§ 3-1 \. Trinnskatt[\s\S]{0,900}/, /§ 3-2 \. Fellesskatt[\s\S]{0,500}/, /§ 3-3 \. Skatt til staten[\s\S]{0,700}/, /§ 3-4 \. Skatt på grunnrente[\s\S]{0,400}/, /§ 3-4 A[\s\S]{0,300}/, /§ 3-8 \.[\s\S]{0,500}/, /§ 4-1 \.[\s\S]{0,300}/, /§ 4-2 \.[\s\S]{0,300}/, /oppjusterings[\s\S]{0,300}/i, /arbeidsgiveravgift[\s\S]{0,1200}/i, /§ 1[\s\S]{0,1500}/, /CO2-avgift[\s\S]{0,1200}/i]) {
      const m = re.exec(x); if (m) console.log('  >>', m[0].slice(0, 1500), '\n');
    }
  }
}
