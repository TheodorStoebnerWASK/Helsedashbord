// WA Public Affairs, fanen Velgerne: statistikk fra SSB (åpne data, CC BY 4.0).
// Partivalg etter kjønn, alder, utdanning, inntekt, yrke, sektor og innvandringsbakgrunn (Valgundersøkelsen, vektet av SSB),
// valgdeltakelse (registerbasert valgdeltakelsesundersøkelse), tillit til institusjoner, viktigste saker,
// og valgresultater, mandater og deltakelse ved stortings-, kommunestyre- og fylkestingsvalg tilbake til 1945.
// Tallene endres bare etter valg, så alt hentes på nytt høyst én gang i uken (ellers gjenbrukes forrige fil).
const API = 'https://data.ssb.no/api/pxwebapi/v2/tables';
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };

async function hent(url, forsøk = 4) {
  for (let i = 0; i < forsøk; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(90000) });
      if (r.status === 429 && i < forsøk - 1) { await new Promise((res) => setTimeout(res, 15000 * (i + 1))); continue; }
      if (!r.ok) throw new Error(`${r.status} ${url.slice(0, 160)}`);
      return await r.json();
    } catch (e) {
      if (i === forsøk - 1) throw e;
      await new Promise((res) => setTimeout(res, 3000 * 2 ** i));
    }
  }
}
// SSB tillater rundt 30 kall per minutt; hold god avstand
let sist = 0;
async function ssb(url) {
  const vent = sist + 2500 - Date.now();
  if (vent > 0) await new Promise((res) => setTimeout(res, vent));
  try { return await hent(url); } finally { sist = Date.now(); }
}
const meta = (id) => ssb(`${API}/${id}/metadata?lang=no&outputFormat=json-stat2`);
function dataUrl(id, velg) {
  const q = Object.entries(velg).map(([d, v]) => `valueCodes[${encodeURIComponent(d)}]=${encodeURIComponent(Array.isArray(v) ? v.join(',') : v)}`).join('&');
  return `${API}/${id}/data?lang=no&outputFormat=json-stat2&${q}`;
}
/** json-stat2 til en kompakt kube: dimensjoner med (kode, navn) og en flat verdiliste i samme rekkefølge. */
function tilKube(j) {
  const dims = j.id.map((d) => {
    const dim = j.dimension[d];
    const koder = Object.entries(dim.category.index).sort((a, b) => a[1] - b[1]).map(([k]) => k);
    return { kode: d, navn: dim.label, verdier: koder.map((k) => [k, dim.category.label[k]]) };
  });
  const v = Array.isArray(j.value) ? j.value : Object.assign(new Array(j.size.reduce((a, b) => a * b, 1)).fill(null), j.value);
  return { dims, v: v.map((x) => (x == null ? null : Math.round(x * 100) / 100)), oppdatert: j.updated, merknad: j.note || undefined };
}

// Tabellene som hentes i sin helhet (de er små). «type» er datatype i dashbordet.
const HELE = [
  ['09624', 'parti-kjonn', 'valgundersokelse'],
  ['09625', 'parti-alder', 'valgundersokelse'],
  ['13554', 'parti-kjonn-alder', 'valgundersokelse'],
  ['13555', 'parti-utdanning', 'valgundersokelse'],
  ['13589', 'parti-arbeid', 'valgundersokelse'],
  ['13590', 'parti-yrke-sektor', 'valgundersokelse'],
  ['13698', 'parti-inntekt', 'valgundersokelse'],
  ['11729', 'parti-innvandring', 'valgundersokelse'],
  ['11660', 'viktigste-saker', 'valgundersokelse'],
  ['11665', 'partibytte', 'valgundersokelse'],
  ['11659', 'kom-fra', 'valgundersokelse'],
  ['11666', 'gikk-til', 'valgundersokelse'],
  ['13908', 'tillit', 'valgundersokelse'],
  ['11581', 'deltakelse-kjonn-alder', 'registerdata'],
  ['10440', 'deltakelse-utdanning', 'registerdata'],
  ['13085', 'deltakelse-valgtype-alder', 'registerdata'],
  ['13151', 'deltakelse-valgtype', 'registerdata'],
  ['14525', 'deltakelse-seks-valg', 'registerdata'],
  ['13818', 'deltakelse-arbeid-innvandring', 'registerdata'],
  ['12812', 'lokal-deltakelse-utdanning', 'registerdata'],
  ['11239', 'lokal-partiprofil', 'valgundersokelse'],
  ['11241', 'lokal-parti-gruppe', 'valgundersokelse'],
  ['11236', 'lokal-interesse', 'valgundersokelse'],
  ['13302', 'lokal-grunnlag-kommune', 'valgundersokelse'],
  ['13303', 'lokal-grunnlag-fylke', 'valgundersokelse'],
  ['13284', 'lokal-ikke-stemt', 'valgundersokelse'],
  ['11246', 'lokal-informasjonskilder', 'valgundersokelse'],
  ['08287', 'endring-valgdistrikt', 'valgresultat'],
];

const FYLKER = {
  '01': 'Østfold', '02': 'Akershus', '03': 'Oslo', '04': 'Hedmark', '05': 'Oppland', '06': 'Buskerud', '07': 'Vestfold', '08': 'Telemark', '09': 'Aust-Agder', 10: 'Vest-Agder',
  11: 'Rogaland', 12: 'Hordaland', 13: 'Bergen', 14: 'Sogn og Fjordane', 15: 'Møre og Romsdal', 16: 'Sør-Trøndelag', 17: 'Nord-Trøndelag', 18: 'Nordland', 19: 'Troms', 20: 'Finnmark',
  30: 'Viken', 31: 'Østfold', 32: 'Akershus', 33: 'Buskerud', 34: 'Innlandet', 38: 'Vestfold og Telemark', 39: 'Vestfold', 40: 'Telemark', 42: 'Agder', 46: 'Vestland', 50: 'Trøndelag', 54: 'Troms og Finnmark', 55: 'Troms', 56: 'Finnmark',
};
const fylkeAv = (kommune) => (/^\d{4}$/.test(kommune) ? kommune.slice(0, 2) : null);

/**
 * Valgresultat summert fra kommunene: stemmer per parti for hele landet og per fylke (inndelingen på valgtidspunktet).
 * Én forespørsel per valgår, siden tabellene er store.
 */
async function resultatFraKommuner(tabell, innhold, logg) {
  const m = await meta(tabell);
  const aar = Object.keys(m.dimension.Tid.category.index);
  const partier = m.dimension.PolitParti.category.label;
  const ut = { partier, aar: {} };
  for (const a of aar) {
    try {
      const k = tilKube(await ssb(dataUrl(tabell, { Region: '*', PolitParti: '*', ContentsCode: innhold, Tid: a })));
      const [reg, par] = [k.dims.find((d) => d.kode === 'Region').verdier, k.dims.find((d) => d.kode === 'PolitParti').verdier];
      const iReg = k.dims.findIndex((d) => d.kode === 'Region');
      const iPar = k.dims.findIndex((d) => d.kode === 'PolitParti');
      const steg = k.dims.map((_, i) => k.dims.slice(i + 1).reduce((x, d) => x * d.verdier.length, 1));
      const land = {}; const fylker = {};
      reg.forEach(([rk], ri) => {
        const f = fylkeAv(rk);
        if (!f && rk !== '0') return;
        par.forEach(([pk], pi) => {
          const v = k.v[ri * steg[iReg] + pi * steg[iPar]];
          if (!v) return;
          if (rk === '0') { land[pk] = (land[pk] || 0) + v; return; }
          land.__k = true;
          (fylker[f] ||= {})[pk] = (fylker[f][pk] || 0) + v;
        });
      });
      // Tabeller med «Hele landet» (0) bruker den; ellers summen av kommunene
      const harLand = reg.some(([rk]) => rk === '0');
      const sumLand = harLand ? land : Object.values(fylker).reduce((s, f) => { for (const [p, v] of Object.entries(f)) s[p] = (s[p] || 0) + v; return s; }, {});
      delete sumLand.__k;
      ut.aar[a] = { land: sumLand, fylker };
    } catch (e) { logg(`Velgerne: ${tabell} ${a} feilet (${e.message.slice(0, 80)})`); }
  }
  return ut;
}

/** Representanter per parti (hele landet), summert over kjønn og eventuelt kommunene. */
async function mandater(tabell, logg, { region = '0' } = {}) {
  const m = await meta(tabell);
  const aar = Object.keys(m.dimension.Tid.category.index);
  const ut = {};
  for (const a of aar) {
    try {
      const k = tilKube(await ssb(dataUrl(tabell, { Region: region, Kjonn: '*', PolitParti: '*', ContentsCode: '*', Tid: a })));
      const iPar = k.dims.findIndex((d) => d.kode === 'PolitParti');
      const steg = k.dims.map((_, i) => k.dims.slice(i + 1).reduce((x, d) => x * d.verdier.length, 1));
      const sum = {};
      k.v.forEach((v, idx) => { if (!v) return; const pk = k.dims[iPar].verdier[Math.floor(idx / steg[iPar]) % k.dims[iPar].verdier.length][0]; sum[pk] = (sum[pk] || 0) + v; });
      ut[a] = sum;
    } catch (e) { logg(`Velgerne: mandater ${tabell} ${a} feilet (${e.message.slice(0, 80)})`); }
  }
  return ut;
}

export async function hentVelgerSsb({ logg = console.log, gammel = {} } = {}) {
  const uke = 7 * 86400000;
  if (gammel?.hentet && Date.now() - Date.parse(gammel.hentet) < uke && gammel.kuber && Object.keys(gammel.kuber).length > 20) {
    logg('Velgerne: SSB-tallene er hentet siste uke, gjenbruker');
    return gammel;
  }
  const ut = { hentet: new Date().toISOString(), kilde: 'Statistisk sentralbyrå (SSB), statistikkbanken. Lisens: CC BY 4.0.', kuber: {}, tabeller: {}, valg: {} };
  for (const [tabell, id, type] of HELE) {
    try {
      const m = await meta(tabell);
      // Bare hele landet der tabellen også har kommuner og fylker
      const velg = Object.fromEntries(m.id.map((d) => [d, d === 'Region' && m.dimension[d].category.index['0'] != null && Object.keys(m.dimension[d].category.index).length > 100 ? '0' : '*']));
      const k = tilKube(await ssb(dataUrl(tabell, velg)));
      ut.kuber[id] = { tabell, tittel: m.label.replace(/^\d+:\s*/, ''), type, ...k };
      ut.tabeller[tabell] = m.label;
    } catch (e) {
      logg(`Velgerne: SSB ${tabell} feilet (${e.message.slice(0, 80)})`);
      if (gammel?.kuber?.[id]) ut.kuber[id] = gammel.kuber[id];
    }
  }
  // Valgresultatene. Stortinget har «Hele landet» i tabellen; lokalvalgene summeres fra kommunene.
  const forsok = async (navn, fn) => { try { ut.valg[navn] = await fn(); } catch (e) { logg(`Velgerne: ${navn} feilet (${e.message.slice(0, 80)})`); if (gammel?.valg?.[navn]) ut.valg[navn] = gammel.valg[navn]; } };
  await forsok('st', () => resultatFraKommuner('08092', 'Godkjente1', logg));
  await forsok('ko', () => resultatFraKommuner('01180', 'Godkjente1', logg));
  await forsok('fy', () => resultatFraKommuner('01181', 'Godkjente1', logg));
  // Fylkestingsvalget for hele landet inkludert Oslo (Oslo har ikke fylkesting, men bystyrevalget regnes med her)
  await forsok('fyLand', async () => tilKube(await ssb(dataUrl('14377', { PolitParti: '*', ContentsCode: '*', Tid: '*' }))));
  await forsok('stMandater', () => mandater('08219', logg));
  await forsok('stDeltakelse', async () => tilKube(await ssb(dataUrl('08243', { Region: '0', ContentsCode: '*', Tid: '*' }))));
  await forsok('koDeltakelse', async () => tilKube(await ssb(dataUrl('09475', { Region: ['0', ...Object.keys(FYLKER)], ContentsCode: ['DeltaProsent', 'ForhandProsent'], Tid: '*' }))));
  await forsok('fyDeltakelse', async () => tilKube(await ssb(dataUrl('09476', { Region: ['0', ...Object.keys(FYLKER)], ContentsCode: ['Valgdelta', 'ForhandProsent'], Tid: '*' }))));
  ut.fylkesnavn = FYLKER;
  const n = Object.keys(ut.kuber).length;
  logg(`Velgerne: ${n} SSB-tabeller, stortingsvalg ${Object.keys(ut.valg.st?.aar || {}).length} år, kommunestyrevalg ${Object.keys(ut.valg.ko?.aar || {}).length} år, fylkestingsvalg ${Object.keys(ut.valg.fy?.aar || {}).length} år, mandater ${Object.keys(ut.valg.stMandater || {}).length} år`);
  // Ikke overskriv gode data med en halvferdig henting
  if (n < 15 && gammel?.kuber) { logg('Velgerne: for få tabeller hentet, beholder forrige fil'); return gammel; }
  return ut;
}
