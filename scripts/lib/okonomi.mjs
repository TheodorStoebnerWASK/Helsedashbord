// WA Public Affairs: makroøkonomiske nøkkeltall. Åpne data uten nøkkel:
// SSB (PxWebApi v2) for KPI, KPI-JAE, BNP Fastlands-Norge, arbeidsledighet og sysselsetting,
// Norges Bank (SDMX) for styringsrenten og kronekursen. Kodene i SSB-tabellene velges ut fra tekstene
// i metadataene, så små endringer i kodeverket ikke knekker hentingen.

const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
async function json(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) });
      if (r.status === 429) { await new Promise((res) => setTimeout(res, 10000 * (i + 1))); continue; }
      if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`${r.status} ${t.slice(0, 160)} ${url.slice(0, 100)}`); }
      return await r.json();
    } catch (e) { if (i === 2) throw e; await new Promise((res) => setTimeout(res, 3000)); }
  }
}

/** Én serie fra en SSB-tabell. velg: { dimensjon (regex mot id) : regex mot verditeksten }. */
async function ssbSerie(tabell, velg, { antall = 120 } = {}) {
  const base = `https://data.ssb.no/api/pxwebapi/v2/tables/${tabell}`;
  const meta = await json(`${base}/metadata?lang=no&outputFormat=json-stat2`);
  const valgt = {};
  const tidKoder = {};
  const par = (topp) => meta.id.map((d) => {
    const dim = meta.dimension[d];
    const koder = Object.keys(dim.category.index).sort((a, b) => dim.category.index[a] - dim.category.index[b]);
    const tekst = (k) => dim.category.label?.[k] ?? k;
    let k;
    if (/tid/i.test(d)) { tidKoder[d] = koder; return `valueCodes[${encodeURIComponent(d)}]=${topp ? `top(${antall})` : encodeURIComponent(koder.slice(-antall).join(','))}`; }
    else {
      const regel = Object.entries(velg).find(([dn]) => new RegExp(dn, 'i').test(d) || new RegExp(dn, 'i').test(dim.label || ''))?.[1];
      // regel kan være en liste i prioritert rekkefølge
      const regler = regel ? (Array.isArray(regel) ? regel : [regel]) : [];
      const treff = regler.length ? regler.map((re) => koder.find((x) => re.test(tekst(x)) || re.test(x))).find(Boolean) : koder.find((x) => /total|i alt|begge kjønn|alle/i.test(tekst(x))) || koder[0];
      if (!treff) throw new Error(`${tabell}: fant ikke ${regel} i ${d} (${koder.slice(0, 8).map(tekst).join(' | ')})`);
      k = [treff];
      valgt[d] = tekst(treff);
    }
    return `valueCodes[${encodeURIComponent(d)}]=${encodeURIComponent(k.join(','))}`;
  }).join('&');
  // top(n) holder URL-en kort; den eksplisitte listen er reserve
  const j = await json(`${base}/data?lang=no&outputFormat=json-stat2&${par(true)}`).catch(() => json(`${base}/data?lang=no&outputFormat=json-stat2&${par(false)}`));
  const tidDim = j.id.find((d) => /tid/i.test(d));
  const tider = Object.keys(j.dimension[tidDim].category.index).sort((a, b) => j.dimension[tidDim].category.index[a] - j.dimension[tidDim].category.index[b]);
  const serie = tider.map((t, i) => ({ t: normTid(t), v: j.value[i] })).filter((x) => x.v != null);
  return { serie, valgt, tabell: `SSB tabell ${tabell}`, tittel: meta.label };
}

/** Som ssbSerie, men hvis tabellen er avsluttet (SSB legger av og til om tabeller, som KPI fra januar 2026),
 *  søkes katalogen etter den nyeste tabellen med samme innhold, og den brukes i stedet. */
async function ferskSerie(tabell, velg, { sok, tittel, antall, krev, logg = console.log } = {}) {
  const godtatt = (r) => !krev || Object.values(r.valgt || {}).some((v) => krev.test(v));
  // Fersk: siste måned er høyst fire måneder gammel
  const g = new Date(); g.setMonth(g.getMonth() - 4);
  const grense = `${g.getFullYear()}-${String(g.getMonth() + 1).padStart(2, '0')}`;
  const fersk = (r) => (r.serie.at(-1)?.t || '') >= grense && godtatt(r);
  let forste;
  try { forste = await ssbSerie(tabell, velg, { antall }); if (fersk(forste)) return forste; } catch (e) { logg(`Økonomi: tabell ${tabell} feilet (${e.message.slice(0, 120)}), søker etter ny tabell`); }
  const kat = await json(`https://data.ssb.no/api/pxwebapi/v2/tables?query=${encodeURIComponent(sok)}&lang=no&pageSize=100`);
  logg(`Økonomi: tabell ${tabell} slutter ${forste?.serie.at(-1)?.t || '?'}, søker etter nyere tabell («${sok}»)`);
  const kandidater = (kat.tables || []).filter((t) => t.id !== tabell && tittel.test(t.label || '') && /M\d\d$/.test(t.lastPeriod || ''))
    .sort((a, b) => (b.lastPeriod || '').localeCompare(a.lastPeriod || '')).slice(0, 6);
  for (const t of kandidater) {
    try {
      const r = await ssbSerie(t.id, velg, { antall });
      if (fersk(r)) {
        logg(`Økonomi: bruker tabell ${t.id} (${t.label.slice(0, 80)}) i stedet for ${tabell}`);
        // Skjøt på historikken fra den gamle tabellen hvis den nye starter senere
        const start = r.serie[0]?.t || '';
        if (forste) r.serie = [...forste.serie.filter((x) => x.t < start), ...r.serie];
        r.tabell = forste ? `SSB tabell ${t.id} og ${tabell}` : r.tabell;
        return r;
      }
    } catch (e) { logg(`Økonomi: tabell ${t.id} passet ikke (${e.message.slice(0, 100)})`); }
  }
  logg(`Økonomi: fant ingen fersk tabell; kandidater: ${(kat.tables || []).slice(0, 12).map((t) => `${t.id} ${t.lastPeriod} ${(t.label || '').slice(0, 50)}`).join(' | ')}`);
  if (forste) return forste;
  throw new Error(`fant ingen fersk tabell for «${sok}» (${kandidater.map((t) => t.id).join(', ')})`);
}

// 2026M10 → 2026-10, 2026K3 → 2026-Q3
const normTid = (t) => t.replace(/^(\d{4})M(\d\d)$/, '$1-$2').replace(/^(\d{4})K(\d)$/, '$1-Q$2');

/** Norges Bank SDMX-JSON: alle seriene i svaret, som { nøkkeltekst: [{t, v}] }. */
async function nbSerier(flyt, nokkel, start) {
  const j = await json(`https://data.norges-bank.no/api/data/${flyt}/${nokkel}?format=sdmx-json&startPeriod=${start}&locale=no`);
  const st = j.data.structure;
  const serieDim = st.dimensions.series;
  const tider = st.dimensions.observation[0].values.map((v) => v.id);
  const ut = {};
  for (const [k, s] of Object.entries(j.data.dataSets[0].series)) {
    const navn = k.split(':').map((i, n) => serieDim[n].values[+i].id).join('.');
    ut[navn] = Object.entries(s.observations).map(([i, o]) => ({ t: tider[+i], v: Number(o[0]) })).sort((a, b) => a.t.localeCompare(b.t));
  }
  return ut;
}

/** Siste verdi i hver måned (for daglige serier som styringsrenten). */
const perMnd = (serie) => { const m = new Map(); for (const x of serie) m.set(x.t.slice(0, 7), x.v); return [...m].map(([t, v]) => ({ t, v })); };

export async function hentOkonomi({ logg = console.log, gammel = {} } = {}) {
  const ut = { oppdatert: new Date().toISOString(), serier: { ...(gammel.serier || {}) } };
  const jobber = {
    kpi: async () => ({ navn: 'Konsumprisindeksen (KPI)', enhet: '% tolvmånedersvekst', ...(await ferskSerie('03013', { 'Konsumgrp|VareTjeneste|KPIavledet': [/^Totalindeks|^KPI totalt|^Konsumprisindeksen totalt|^KPI i alt|^I alt$|^00$/i, /total|i alt/i], Contents: /12-måneders|tolvmåneders|12 måneder/i }, { antall: 240, sok: 'konsumprisindeksen', tittel: /^(?!.*harmonisert)(?=.*konsumprisindeks)(?!.*(JAE|JA\b|JE\b|avledede|undergrupp|import|leverand))/i, logg })) }),
    kpiJae: async () => ({ navn: 'KPI-JAE (kjerneinflasjon)', enhet: '% tolvmånedersvekst', ...(await ferskSerie('05327', { 'Konsumgrp|KPIavledet|Serie': [/^KPI-JAE$|KPI-JAE i alt|KPI-JAE totalt/i, /^KPI-JAE\b(?!.*\b(varer|tjenester)\b)/i, /KPI-JAE(?!.*\b(varer|tjenester)\b)/i], Contents: /12-måneders|tolvmåneders|12 måneder/i }, { antall: 240, sok: 'KPI-JAE', tittel: /^(?!.*harmonisert).*(KPI-JAE|justert for avgiftsendringer og uten energi)/i, krev: /JAE/i, logg })) }),
    bnp: async () => ({ navn: 'BNP Fastlands-Norge', enhet: '% volumvekst fra kvartalet før, sesongjustert', ...(await ssbSerie('09190', { Makrost: /^Bruttonasjonalprodukt Fastlands-Norge/i, Contents: /volum.*sesongjust|sesongjust.*volum/i }, { antall: 60 })) }),
    ledighet: async () => ({ navn: 'Arbeidsledighet (AKU)', enhet: '% av arbeidsstyrken, sesongjustert', ...(await ssbSerie('13760', { Kjonn: /begge/i, Alder: /15-74/, Justering: [/^sesongjustert$/i, /^sesongjustert/i, /trend|glattet/i], Contents: /arbeidsledige.*prosent|ledighet.*prosent|prosent.*arbeidsledig/i }, { antall: 120 })) }),
    sysselsatte: async () => ({ navn: 'Sysselsatte (AKU)', enhet: '% av befolkningen 15-74 år, sesongjustert', ...(await ssbSerie('13760', { Kjonn: /begge/i, Alder: /15-74/, Justering: [/^sesongjustert$/i, /^sesongjustert/i, /trend|glattet/i], Contents: /sysselsatte i prosent|sysselsettingsrate|sysselsatte.*prosent/i }, { antall: 120 })) }),
    styringsrente: async () => {
      const s = await nbSerier('IR', 'B.KPRA.SD.R', '2008-01-01');
      return { navn: 'Styringsrenten', enhet: '%', serie: perMnd(Object.values(s)[0] || []), tabell: 'Norges Bank' };
    },
    kronekurs: async () => {
      const s = await nbSerier('EXR', 'M.EUR+USD.NOK.SP', '2008-01');
      return { navn: 'Kronekursen', enhet: 'kroner', serier: Object.fromEntries(Object.entries(s).map(([k, v]) => [k.split('.')[1], v])), tabell: 'Norges Bank' };
    },
  };
  for (const [id, fn] of Object.entries(jobber)) {
    try {
      const r = await fn();
      ut.serier[id] = r;
      const siste = r.serie?.at(-1) || Object.values(r.serier || {})[0]?.at(-1);
      logg(`Økonomi: ${id} ${r.serie?.length ?? Object.keys(r.serier || {}).length} punkter, siste ${siste?.t} = ${siste?.v}${r.valgt ? ` (${Object.values(r.valgt).join(' / ')})` : ''}`);
    } catch (e) { logg(`ADVARSEL: økonomi ${id} feilet (${e.message.slice(0, 200)})`); }
  }
  return ut;
}
