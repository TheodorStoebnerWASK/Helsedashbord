// WA Public Affairs: nøkkeltall for Økonomi-fanen, ordnet etter tema.
// Kilder uten nøkkel: SSB (PxWebApi v2, CC BY 4.0) og Eurostat (gjenbruk tillatt med kildehenvisning).
// Hver serie lagres med tabellnummer, valgte koder og tekst, så kilden kan vises ved grafen.
// Prognoser (SSB tabell 12880) merkes med året prognosene starter, så de holdes adskilt fra observasjoner.

const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
async function json(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(90000) });
      if (r.status === 429) { await new Promise((res) => setTimeout(res, 10000 * (i + 1))); continue; }
      if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error(`${r.status} ${t.slice(0, 160)} ${url.slice(0, 120)}`); }
      return await r.json();
    } catch (e) { if (i === 2) throw e; await new Promise((res) => setTimeout(res, 3000)); }
  }
}
const normTid = (t) => t.replace(/^(\d{4})M(\d\d)$/, '$1-$2').replace(/^(\d{4})K(\d)$/, '$1-Q$2');
const TOTAL = [/^(hele|heile) landet$/i, /^0$/, /^TOTAL$/, /i alt$|^i alt|totalt|^alle\b|begge kjønn|^00-99$/i];

/** Finn kode etter regler (eksakt kode eller regex mot kode/tekst), i prioritert rekkefølge. */
function finn(koder, tekst, regler) {
  for (const r of regler) {
    const k = koder.find((x) => (typeof r === 'string' ? x === r : r.test(tekst(x)) || r.test(x)));
    if (k) return k;
  }
  return null;
}

/**
 * Flere serier fra én SSB-tabell.
 * fast:  { dimensjon (regex mot id/tekst): regler } – én kode per dimensjon (ellers «i alt»/første).
 * serie: { dimensjon: { navn: regler } } – én serie per kombinasjon av navnene (nøkkel «a|b»).
 */
export async function ssbFlere(tabell, { fast = {}, serie = {}, antall = 40 } = {}) {
  const base = `https://data.ssb.no/api/pxwebapi/v2/tables/${tabell}`;
  const meta = await json(`${base}/metadata?lang=no&outputFormat=json-stat2`);
  const valgt = {}; const serieKoder = {}; const deler = [];
  const regelFor = (obj, d, label) => Object.entries(obj).find(([dn]) => new RegExp(`^(${dn})$`, 'i').test(d) || new RegExp(dn, 'i').test(label || ''))?.[1];
  for (const d of meta.id) {
    const dim = meta.dimension[d];
    const koder = Object.keys(dim.category.index).sort((a, b) => dim.category.index[a] - dim.category.index[b]);
    const tekst = (k) => dim.category.label?.[k] ?? k;
    if (/^tid$/i.test(d)) {
      deler.push(`valueCodes[${encodeURIComponent(d)}]=top(${antall})`);
      continue;
    }
    const s = regelFor(serie, d, dim.label);
    if (s) {
      const m = {};
      for (const [navn, regler] of Object.entries(s)) {
        const k = finn(koder, tekst, Array.isArray(regler) ? regler : [regler]);
        if (k) m[k] = navn;
      }
      if (!Object.keys(m).length) throw new Error(`${tabell}: ingen seriekoder i ${d} (${koder.slice(0, 10).map(tekst).join(' | ')})`);
      serieKoder[d] = m;
      deler.push(`valueCodes[${encodeURIComponent(d)}]=${encodeURIComponent(Object.keys(m).join(','))}`);
      continue;
    }
    const f = regelFor(fast, d, dim.label);
    const k = finn(koder, tekst, f ? (Array.isArray(f) ? f : [f]) : TOTAL) || (f ? null : koder[0]);
    if (!k) throw new Error(`${tabell}: fant ikke ${f} i ${d} (${koder.slice(0, 10).map(tekst).join(' | ')})`);
    valgt[dim.label || d] = tekst(k);
    deler.push(`valueCodes[${encodeURIComponent(d)}]=${encodeURIComponent(k)}`);
  }
  const j = await json(`${base}/data?lang=no&outputFormat=json-stat2&${deler.join('&')}`);
  // Indekser i JSON-stat (radvis, siste dimensjon raskest)
  const ids = j.id; const str = j.size;
  const koderI = (d) => Object.keys(j.dimension[d].category.index).sort((a, b) => j.dimension[d].category.index[a] - j.dimension[d].category.index[b]);
  const tidD = ids.find((d) => /^tid$/i.test(d));
  const tider = koderI(tidD);
  const sDims = Object.keys(serieKoder);
  const kombinasjoner = sDims.reduce((acc, d) => acc.flatMap((a) => koderI(d).filter((k) => serieKoder[d][k]).map((k) => ({ ...a, [d]: k }))), [{}]);
  const ut = {};
  for (const komb of kombinasjoner) {
    const navn = sDims.map((d) => serieKoder[d][komb[d]]).join('|') || 'verdi';
    ut[navn] = tider.map((t) => {
      let idx = 0;
      for (let i = 0; i < ids.length; i++) {
        const d = ids[i];
        const ki = d === tidD ? j.dimension[d].category.index[t] : komb[d] != null ? j.dimension[d].category.index[komb[d]] : 0;
        idx = idx * str[i] + ki;
      }
      const v = Array.isArray(j.value) ? j.value[idx] : j.value[idx];
      return { t: normTid(t), v: v == null ? null : v };
    }).filter((x) => x.v != null);
  }
  const tekster = Object.fromEntries(sDims.map((d) => [d, Object.fromEntries(Object.entries(serieKoder[d]).map(([k, n]) => [n, meta.dimension[d].category.label?.[k] ?? k]))]));
  return { serier: ut, valgt, tekster, tabell: `SSB tabell ${tabell}`, tittel: meta.label, oppdatertKilde: meta.updated || null };
}

/** Eurostat (JSON-stat 2.0): én serie per land. */
export async function eurostat(ds, params, since) {
  const land = ['NO', 'SE', 'DK', 'FI', 'EU27_2020'];
  const q = [...land.map((g) => `geo=${g}`), ...Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`), `sinceTimePeriod=${since}`, 'lang=en'].join('&');
  const j = await json(`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${ds}?${q}`);
  const ids = j.id; const str = j.size;
  const idx = (d) => j.dimension[d].category.index;
  const tider = Object.keys(idx('time')).sort((a, b) => idx('time')[a] - idx('time')[b]);
  const ut = {};
  for (const g of Object.keys(idx('geo'))) {
    ut[g] = tider.map((t) => {
      let i = 0;
      for (let n = 0; n < ids.length; n++) i = i * str[n] + (ids[n] === 'geo' ? idx('geo')[g] : ids[n] === 'time' ? idx('time')[t] : 0);
      const v = j.value[i];
      return { t: t.replace(/^(\d{4})-?M(\d\d)$/, '$1-$2'), v: v == null ? null : v };
    }).filter((x) => x.v != null);
  }
  return { serier: ut, tabell: `Eurostat ${ds}`, tittel: j.label, oppdatertKilde: j.updated || null };
}

// Bransjer (nasjonalregnskapets næringsgruppering). Regex mot tekst, kode som reserve.
export const BRANSJE_NR = {
  helse: [/^Helse- og omsorgstjenester$/i, /^Helse- og omsorg/i, /helsetjenester/i],
  petroleum: ['nr2X06_09', /^Utvinning av råolje og naturgass, inkl/i],
  kraft: ['pub2X35', /^Elektrisitets-, gass- og varmtvannsforsyning/i],
  finans: [/^Finansierings- og forsikringsvirksomhet/i, 'pub2X64_66'],
  teknologi: ['pub2X58_63', /^Informasjon og kommunikasjon/i],
  offadm: [/^Offentlig administrasjon og forsvar/i],
  bygg: ['pub2X41_43', /^Bygge- og anleggsvirksomhet/i],
  eiendom: [/^Omsetning og drift av fast eiendom/i, /^Boligtjenester/i],
  sjomat: ['pub2X03', /^Fiske, fangst og akvakultur/i],
  handel: ['pub2X45_47', /^Varehandel/i],
  transport: ['pub2X49A_52', /^Transport utenom utenriks sjøfart/i],
  sjofart: ['pub2X50A', /^Utenriks sjøfart/i],
  landbruk: ['pub2X01_02', /^Jordbruk og skogbruk/i],
  mat: ['pub2X10_12', /Nærings-, drikkevare- og tobakksindustri/i],
  industri: ['nr23ind', /^Industri$/i],
  verft: ['pub2X29_30', /Verftsindustri/i],
  reiseliv: ['pub2X55_56', /^Overnattings- og serveringsvirksomhet/i],
  totalt: ['nr23_6', /^Totalt for næringer/i],
  fastland: [/^Fastlands-Norge$/i, /^Sum Fastlands-Norge|Fastlands-Norge \(/i],
};
// Standard for næringsgruppering (konkursstatistikken), seksjoner
const SN_SEKSJON = { alle: '00-99', landbruk: 'A', petroleum: 'B', industri: 'C', kraft: 'D', bygg: 'F', handel: 'G', transport: 'H', reiseliv: 'I', teknologi: 'J', finans: 'K', eiendom: 'L', helse: 'Q' };

// Eurostat gikk over til COICOP 2018 i 2026. Den gamle serien (CP00) skjøtes med den nye der begge finnes.
async function hicp() {
  const [gml, ny] = await Promise.all([
    eurostat('prc_hicp_manr', { coicop: 'CP00' }, '2015-01').catch(() => null),
    eurostat('prc_hicp_manr', { coicop18: 'TOTAL' }, '2015-01').catch(() => eurostat('prc_hicp_manr', { coicop18: 'CP00' }, '2015-01')).catch(() => null),
  ]);
  if (!gml && !ny) throw new Error('fant ingen HKPI-serie');
  if (!gml || !ny) return gml || ny;
  const serier = {};
  for (const g of new Set([...Object.keys(gml.serier), ...Object.keys(ny.serier)])) {
    const start = ny.serier[g]?.[0]?.t || '9999';
    serier[g] = [...(gml.serier[g] || []).filter((x) => x.t < start), ...(ny.serier[g] || [])];
  }
  return { ...ny, serier, tabell: 'Eurostat prc_hicp_manr (COICOP og COICOP 2018)' };
}

export async function hentNokkeltall({ logg = console.log, gammel = {} } = {}) {
  const aar = new Date().getFullYear();
  const ut = { oppdatert: new Date().toISOString(), serier: { ...(gammel.serier || {}) } };
  const jobber = {
    // ---------- Prognoser ----------
    prognoser: async () => ({
      navn: 'Makroøkonomiske hovedstørrelser, regnskap og prognoser', enhet: 'Prosentvis endring fra året før der ikke annet er oppgitt',
      prognoseFra: aar, merknad: `Fra ${aar} er tallene SSBs prognoser (Konjunkturtendensene), tidligere år er regnskapstall.`,
      ...(await ssbFlere('12880', { antall: 20, serie: { ContentsCode: {
        bnpFastland: 'BNPFastland', bnp: 'BNP', kpi: 'KPI', kpiJae: 'KPIJAE', ledighet: 'ArbLedighet', sysselsatte: 'Sysselsatte', aarslonn: 'Aarslonn',
        boligpris: 'Boligpris', rente: 'PengemRente', utlansrente: 'UtlaanRente', dispInntekt: 'HusholdDisp', sparerate: 'HusholdSpare', konsum: 'KonsumHushold', offKonsum: 'KonsumOffentl',
        invPetroleum: 'BtoInvUtvRor', invFastland: 'BtoInvFastlNorge', invNaering: 'BtoInvNaring', invBolig: 'BtoInvBolig', eksportTrad: 'EkspTradVarer', importvektet: 'ImpVKroneKurs', eurokurs: 'NOKperEuro',
      } } })),
    }),
    // ---------- Offentlige finanser ----------
    offentlig: async () => ({ navn: 'Offentlig forvaltning: inntekter, utgifter og overskudd', enhet: 'mill. kr', ...(await ssbFlere('14671', { antall: 30, fast: { Sektor: ['C_OFF', /^Offentlig forvaltning$/i] }, serie: { Art: { inntekter: 'A', utgifter: 'E', overskudd: 'F', petroleumsskatt: 'A12', sdoe: 'A531' } } })) }),
    bnpNivaa: async () => ({ navn: 'BNP i løpende priser', enhet: 'mill. kr', ...(await ssbFlere('09189', { antall: 30, fast: { ContentsCode: ['Priser'] }, serie: { Makrost: { bnp: [/^Bruttonasjonalprodukt, markedsverdi$/i, /^Bruttonasjonalprodukt \(BNP\)/i, /^Bruttonasjonalprodukt$/i], bnpFastland: [/^Bruttonasjonalprodukt Fastlands-Norge, markedsverdi$/i, /^Bruttonasjonalprodukt Fastlands-Norge/i] } } })) }),
    // ---------- Husholdninger ----------
    reallonn: async () => ({ navn: 'Årslønn og reallønn', enhet: '% endring fra året før', ...(await ssbFlere('14858', { antall: 30, serie: { ContentsCode: { reallonn: 'ReallonnEndring', lonn: 'ArslonnEndring' } } })) }),
    boligpris: async () => ({ navn: 'Prisindeks for brukte boliger, hele landet', enhet: 'indeks 2015 = 100', ...(await ssbFlere('07221', { antall: 60, fast: { Region: ['TOTAL'], Boligtype: ['00'] }, serie: { ContentsCode: { indeks: 'Boligindeks', sesong: 'SesJustBoligindeks' } } })) }),
    gjeld: async () => ({ navn: 'Husholdningenes gjeldsrate og gjeldsvekst', enhet: '%', ...(await ssbFlere('09477', { antall: 60, fast: { Justering: ['U'] }, serie: { ContentsCode: { gjeldsrate: 'Gjeldsrate', gjeldsvekst: 'Gjeldsvekst' } } })) }),
    konsum: async () => ({ navn: 'Konsum i husholdninger', enhet: '% volumendring fra samme kvartal året før', ...(await ssbFlere('09186', { antall: 40, fast: { Naring: ['koh.nr61_', /^¬? ?Konsum i husholdninger$/i] }, serie: { ContentsCode: { volum: 'Volumendr' } } })) }),
    // ---------- Arbeidsmarked ----------
    sykefravaer: async () => ({ navn: 'Sykefravær', enhet: '% av avtalte dagsverk, sesong- og influensajustert', ...(await ssbFlere('12439', { antall: 40, fast: { Kjonn: ['0'], Sykefraver2: ['Alt'] }, serie: { ContentsCode: { sykefravaer: 'SykefravProsSesInflu' } } })) }),
    ufore: async () => ({ navn: 'Uføretrygdede', enhet: 'personer', ...(await ssbFlere('11824', { antall: 20, fast: { Bosettingsstatus: ['0'] }, serie: { ContentsCode: { ufore: 'UforetrygdPers' } } })) }),
    ledigeStillinger: async () => ({ navn: 'Ledige stillinger', enhet: 'antall og % av alle stillinger, sesongjustert', ...(await ssbFlere('11587', { antall: 40, fast: { NACE2007: [/^alle næring/i, /i alt/i, '00-99', '01-99'] }, serie: { ContentsCode: { antall: 'LedigeStillinger', andel: 'LedigeStillingerPros' } } })) }),
    aku: async () => ({ navn: 'Arbeidsstyrkeundersøkelsen', enhet: '% av befolkningen 15-74 år / av arbeidsstyrken, sesongjustert', ...(await ssbFlere('13760', { antall: 120, fast: { Kjonn: ['0'], Alder: ['15-74'], Justering: ['S'] }, serie: { ContentsCode: { ledighet: 'ArbledProsArbstyrk', sysselsatte: 'SysselProsBefolkn', arbeidsstyrke: 'ArbStyrkProsBefolkn' } } })) }),
    // ---------- Næringsliv ----------
    konkurser: async () => ({ navn: 'Åpnede foretakskonkurser (uten enkeltpersonforetak)', enhet: 'antall per måned', ...(await ssbFlere('08551', { antall: 120, fast: { Region: [/^(hele|heile) landet/i, '0'], ContentsCode: ['Foretakskonkurser'] }, serie: { NACE2007: SN_SEKSJON } })) }),
    // (Nyetablerte foretak, SSB 13701, er utelatt: tabellen ga 0 for hele landet, så tallet kan ikke brukes som det er.)
    produktivitet: async () => ({ navn: 'Arbeidsproduktivitet (produksjon per utførte timeverk)', enhet: '% endring fra året før', ...(await ssbFlere('09174', { antall: 30, fast: { ContentsCode: [/^Produksjon per utførte timeverk/i, 'ProduksjonTimev'] }, serie: { NACE: { fastland: BRANSJE_NR.fastland, totalt: BRANSJE_NR.totalt, industri: BRANSJE_NR.industri } } })) }),
    bransjeBnp: async () => ({ navn: 'Bruttoprodukt etter næring', enhet: 'mill. kr, løpende priser', ...(await ssbFlere('09170', { antall: 15, fast: { ContentsCode: ['BNPB'] }, serie: { NACE: BRANSJE_NR } })) }),
    bransjeVolum: async () => ({ navn: 'Bruttoprodukt etter næring, volumendring', enhet: '% volumendring fra året før', ...(await ssbFlere('09170', { antall: 15, fast: { ContentsCode: ['BNPB4'] }, serie: { NACE: BRANSJE_NR } })) }),
    bransjeSyss: async () => ({ navn: 'Sysselsatte etter næring', enhet: '1000 personer', ...(await ssbFlere('09174', { antall: 15, fast: { ContentsCode: ['Sysselsatte'] }, serie: { NACE: BRANSJE_NR } })) }),
    bransjeInv: async () => ({ navn: 'Bruttoinvestering i fast realkapital etter næring', enhet: 'mill. kr, løpende priser', ...(await ssbFlere('09181', { antall: 15, fast: { ContentsCode: ['BIF'] }, serie: { NACE: BRANSJE_NR } })) }),
    // ---------- Langsiktig ----------
    forsorger: async () => ({ navn: 'Framskrevne forsørgerbrøker, hovedalternativet', enhet: 'personer per 100 i yrkesaktiv alder', ...(await ssbFlere('14751', { antall: 25, fast: { Region: ['0'], Framskriv: ['MMMM'] }, serie: { ContentsCode: { eldre: 'ForsByrdeEldre', barn: 'ForsByrdeBarn' } } })) }),
    // ---------- Internasjonalt ----------
    intLedighet: async () => ({ navn: 'Arbeidsledighet, Norden og EU', enhet: '% av arbeidsstyrken, sesongjustert', ...(await eurostat('une_rt_m', { s_adj: 'SA', age: 'TOTAL', sex: 'T', unit: 'PC_ACT' }, '2015-01')) }),
    intInflasjon: async () => ({ navn: 'Inflasjon (HKPI), Norden og EU', enhet: '% tolvmånedersvekst', ...(await hicp()) }),
    intOffUtg: async () => ({ navn: 'Offentlige utgifter i prosent av BNP, Norden og EU', enhet: '% av BNP', merknad: 'Norges andel er lavere enn den ellers ville vært fordi BNP inkluderer petroleumsvirksomheten.', ...(await eurostat('gov_10a_main', { na_item: 'TE', sector: 'S13', unit: 'PC_GDP' }, '2005')) }),
    intBnp: async () => ({ navn: 'BNP-vekst, Norden og EU', enhet: '% volumendring fra året før', ...(await eurostat('nama_10_gdp', { na_item: 'B1GQ', unit: 'CLV_PCH_PRE' }, '2005')) }),
  };
  for (const [id, fn] of Object.entries(jobber)) {
    try {
      const r = await fn();
      ut.serier[id] = r;
      const n = Object.entries(r.serier).map(([k, s]) => `${k}:${s.length}${s.length ? `(${s.at(-1).t}=${s.at(-1).v})` : ''}`).join(' ');
      logg(`Nøkkeltall: ${id} ${n}${Object.keys(r.valgt || {}).length ? ` [${Object.values(r.valgt).join(' / ')}]` : ''}`);
    } catch (e) { logg(`ADVARSEL: nøkkeltall ${id} feilet (${e.message.slice(0, 220)})`); }
  }
  return ut;
}
