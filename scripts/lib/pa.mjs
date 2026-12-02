// WA Public Affairs: meningsmålinger (Poll of polls), lokalpolitikk (valgresultat.no og Wikidata), kart (GeoJSON),
// statsregnskapet (SSB) og regjeringen (Stortingets oversikt over statsrådene).
import { writeFile, mkdir } from 'node:fs/promises';

const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
async function hent(url, { tekst = false, forsøk = 3, kode, headers = {} } = {}) {
  for (let i = 0; i < forsøk; i++) {
    try {
      const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      if (kode) return new TextDecoder(kode).decode(await r.arrayBuffer());
      return tekst ? await r.text() : await r.json();
    } catch (e) {
      if (i === forsøk - 1) throw e;
      await new Promise((res) => setTimeout(res, 1500 * 2 ** i));
    }
  }
}
async function parallell(liste, n, fn) {
  const ut = new Array(liste.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < liste.length) { const j = i++; ut[j] = await fn(liste[j], j); } }));
  return ut;
}
const tall = (s) => { const m = /(-?[\d]+(?:,\d+)?)/.exec(s || ''); return m ? Number(m[1].replace(',', '.')) : null; };
const mandat = (s) => { const m = /\((\d+)\)/.exec(s || ''); return m ? Number(m[1]) : null; };

// ---------- Meningsmålinger ----------
// Poll of polls: alle nasjonale målinger (CSV) og månedssnittene. Partiene i samme rekkefølge som hos Poll of polls.
const POP = 'https://www.pollofpolls.no/';
export async function hentMalinger({ fra = '2021-09-14', logg = console.log } = {}) {
  const til = new Date().toISOString().slice(0, 10);
  const csv = await hent(`${POP}lastned.csv?tabell=liste_galluper&type=riks&start=${fra}&slutt=${til}&kommuneid=0`, { kode: 'windows-1252' });
  const linjer = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const hode = linjer.findIndex((l) => /^M.ling;Dato;/.test(l));
  const partier = linjer[hode].split(';').slice(2);
  const malinger = [];
  for (const l of linjer.slice(hode + 1)) {
    const c = l.split(';');
    const m = /^(\d{1,2})\/(\d{1,2})-(\d{4})$/.exec(c[1] || '');
    if (!m) continue;
    const [byra, ...oppdrag] = c[0].split('/');
    malinger.push({
      d: `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`, b: byra.trim(), o: oppdrag.join('/').trim() || undefined,
      p: Object.fromEntries(partier.map((p, i) => [p, tall(c[i + 2])])), m: Object.fromEntries(partier.map((p, i) => [p, mandat(c[i + 2])])),
    });
  }
  // Månedssnittene
  const html = await hent(`${POP}?cmd=Stortinget&do=visallesnitt`, { tekst: true });
  const snitt = [];
  for (const rad of html.matchAll(/<tr>\s*<th><a href="\?cmd=Stortinget&amp;do=snitt&amp;yw=(\d{4})(\d{2})">[^<]*<\/a><\/th>([\s\S]*?)<\/tr>/g)) {
    const celler = [...rad[3].matchAll(/<td>([^<]*)<\/td>/g)].map((x) => x[1]);
    snitt.push({ mnd: `${rad[1]}-${rad[2]}`, p: Object.fromEntries(partier.map((p, i) => [p, tall(celler[i])])), m: Object.fromEntries(partier.map((p, i) => [p, mandat(celler[i])])) });
  }
  snitt.sort((a, b) => a.mnd.localeCompare(b.mnd));
  // Valgresultatene som målingene sammenlignes med
  const valg = {};
  for (const aar of ['2021', '2025']) {
    try {
      const j = await hent(`https://valgresultat.no/api/${aar}/st`);
      valg[aar] = Object.fromEntries(j.partier.map((p) => [p.id.partikode, Math.round(p.stemmer.resultat.prosent * 10) / 10]));
    } catch (e) { logg(`Målinger: valgresultat ${aar} feilet (${e.message.slice(0, 60)})`); }
  }
  logg(`Målinger: ${malinger.length} målinger siden ${fra}, ${snitt.length} månedssnitt`);
  return { oppdatert: new Date().toISOString(), kilde: 'pollofpolls.no', partier, malinger: malinger.sort((a, b) => a.d.localeCompare(b.d)), snitt, valg };
}

// ---------- Lokalpolitikk ----------
// Valgresultatene (kommunestyre og fylkesting 2023, stortingsvalget 2025) per kommune og fylke fra valgresultat.no,
// ordførerne fra Wikidata og kartene (forenklet GeoJSON) fra github.com/robhop/fylker-og-kommuner.
const VR = 'https://valgresultat.no/api';
const parti = (p) => ({ k: p.id.partikode, n: p.id.navn, pst: Math.round((p.stemmer?.resultat?.prosent ?? 0) * 10) / 10, man: p.mandater?.resultat?.antall ?? undefined });
async function valgPerEnhet(aar, type, logg) {
  const land = await hent(`${VR}/${aar}/${type}`);
  const fylker = land._links.related;
  const ut = { land: land.partier.map(parti).filter((p) => p.pst > 0), fylker: {}, kommuner: {} };
  await parallell(fylker, 3, async (f) => {
    const fj = await hent(`${VR}${f.href}`);
    ut.fylker[f.nr] = { navn: f.navn, partier: fj.partier.map(parti).filter((p) => p.pst > 0 || p.man), mandater: fj.mandater?.antall };
    if (type === 'fy') return;
    await parallell(fj._links?.related || [], 4, async (k) => {
      try {
        const kj = await hent(`${VR}${k.href}`);
        ut.kommuner[k.nr] = { navn: k.navn, fylke: f.nr, partier: kj.partier.map(parti).filter((p) => p.pst > 0 || p.man), mandater: kj.mandater?.antall, sb: kj.antallsb };
      } catch (e) { logg(`Lokal: ${k.navn} ${aar} feilet (${e.message.slice(0, 50)})`); }
    });
  });
  return ut;
}

async function ordforere(logg) {
  // Kommunene (Q755707) med kommunenummer og nåværende ordfører (P6 uten sluttdato) og partiet hennes/hans
  const q = (klasse) => `SELECT ?nr ?kLabel ?ordLabel ?partiLabel ?start WHERE { ?k wdt:P31 wd:${klasse}. OPTIONAL { ?k wdt:P2504 ?nr. } ?k p:P6 ?st. ?st ps:P6 ?ord. FILTER NOT EXISTS { ?st pq:P582 ?slutt } OPTIONAL { ?st pq:P580 ?start } OPTIONAL { ?ord wdt:P102 ?parti } SERVICE wikibase:label { bd:serviceParam wikibase:language "nb,nn". } }`;
  const kjor = async (klasse) => (await hent(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q(klasse))}`, { headers: { Accept: 'application/sparql-results+json' } })).results.bindings;
  const ut = { kommuner: {}, fylker: {} };
  try {
    for (const b of await kjor('Q755707')) {
      const nr = b.nr?.value; if (!nr) continue;
      const fra = ut.kommuner[nr];
      if (fra && (fra.start || '') > (b.start?.value || '')) continue;
      ut.kommuner[nr] = { navn: b.ordLabel?.value, parti: b.partiLabel?.value, start: b.start?.value?.slice(0, 10), kommune: b.kLabel?.value };
    }
    for (const b of await kjor('Q192299')) {
      const navn = b.kLabel?.value; if (!navn) continue;
      const fra = ut.fylker[navn];
      if (fra && (fra.start || '') > (b.start?.value || '')) continue;
      ut.fylker[navn] = { navn: b.ordLabel?.value, parti: b.partiLabel?.value, start: b.start?.value?.slice(0, 10) };
    }
  } catch (e) { logg(`ADVARSEL: ordførere fra Wikidata feilet (${e.message.slice(0, 80)})`); }
  logg(`Lokal: ${Object.keys(ut.kommuner).length} ordførere og ${Object.keys(ut.fylker).length} fylkesordførere fra Wikidata`);
  return ut;
}

// Fylkesnumrene før og etter oppdelingen av Viken, Vestfold og Telemark og Troms og Finnmark i 2024
const NYE_FYLKER = { 30: ['31', '32', '33'], 38: ['39', '40'], 54: ['55', '56'] };
const rund = (k) => (Array.isArray(k[0]) ? k.map(rund) : [Math.round(k[0] * 1000) / 1000, Math.round(k[1] * 1000) / 1000]);
const normNavn = (s) => (s || '').toLowerCase().split(/\s*[-–]\s*/)[0].replace(/[^a-zæøå]/g, '');

export async function hentLokal({ rot, logg = console.log }) {
  await mkdir(`${rot}public/kart`, { recursive: true });
  const KART = 'https://raw.githubusercontent.com/robhop/fylker-og-kommuner/main/';
  const geo = {};
  for (const [fil, ut] of [['Kommuner-S.geojson', 'kommuner'], ['Fylker-S.geojson', 'fylker']]) {
    const g = await hent(KART + fil);
    for (const f of g.features) f.geometry.coordinates = rund(f.geometry.coordinates);
    geo[ut] = g;
    await writeFile(`${rot}public/kart/${ut}.json`, JSON.stringify(g));
  }
  const kommuneNr = geo.kommuner.features.map((f) => ({ nr: String(f.properties.kommunenummer || f.properties.id), navn: f.properties.kommunenavn || f.properties.name }));
  const fylkeNr = geo.fylker.features.map((f) => ({ nr: String(f.properties.fylkesnummer || f.properties.id), navn: f.properties.fylkesnavn || f.properties.name }));
  // Valgresultatene fra 2023 bruker de gamle kommunenumrene; koble på navn (og fylke når navnet finnes flere steder)
  const tilNytt = (gammelNr, navn) => {
    const like = kommuneNr.filter((k) => normNavn(k.navn) === normNavn(navn));
    if (like.length <= 1) return like[0]?.nr;
    const f = gammelNr.slice(0, 2);
    return (like.find((k) => k.nr.slice(0, 2) === f) || like.find((k) => (NYE_FYLKER[f] || []).includes(k.nr.slice(0, 2))) || like[0]).nr;
  };
  const ko = await valgPerEnhet('2023', 'ko', logg);
  const fy = await valgPerEnhet('2023', 'fy', logg);
  let st = { kommuner: {}, fylker: {}, land: [] };
  try { st = await valgPerEnhet('2025', 'st', logg); } catch (e) { logg(`Lokal: stortingsvalget 2025 feilet (${e.message.slice(0, 60)})`); }
  const ord = await ordforere(logg);
  const kommuner = {};
  for (const k of kommuneNr) kommuner[k.nr] = { navn: k.navn, fylke: k.nr.slice(0, 2) };
  let koblet = 0;
  for (const [nr, x] of Object.entries(ko.kommuner)) {
    const ny = tilNytt(nr, x.navn);
    if (!ny || !kommuner[ny]) continue;
    koblet++;
    Object.assign(kommuner[ny], { ko: x.partier, mandater: x.mandater, sb: x.sb });
  }
  for (const [nr, x] of Object.entries(st.kommuner)) { const ny = kommuner[nr] ? nr : tilNytt(nr, x.navn); if (ny && kommuner[ny]) kommuner[ny].st = x.partier.map(({ k, pst }) => ({ k, pst })); }
  for (const [nr, o] of Object.entries(ord.kommuner)) if (kommuner[nr]) kommuner[nr].ordforer = { navn: o.navn, parti: o.parti };
  const fylker = {};
  for (const f of fylkeNr) {
    const valgt = Object.values(fy.fylker).find((x) => normNavn(x.navn) === normNavn(f.navn));
    const o = Object.entries(ord.fylker).find(([n]) => normNavn(n) === normNavn(f.navn))?.[1];
    fylker[f.nr] = { navn: f.navn, fy: valgt?.partier, mandater: valgt?.mandater, st: st.fylker[f.nr]?.partier?.map(({ k, pst }) => ({ k, pst })), ordforer: o ? { navn: o.navn, parti: o.parti } : undefined };
  }
  logg(`Lokal: ${Object.keys(kommuner).length} kommuner i kartet, ${koblet} koblet til valget 2023, ${Object.values(kommuner).filter((k) => k.ordforer).length} med ordfører, ${Object.values(fylker).filter((f) => f.fy).length} fylker med fylkestingsvalg`);
  return { oppdatert: new Date().toISOString(), land: { ko: ko.land, fy: fy.land, st: st.land }, kommuner, fylker };
}

// ---------- Statsregnskapet (SSB tabell 05588): inntekter og utgifter per måned ----------
export async function hentStatsregnskap({ logg = console.log } = {}) {
  const base = 'https://data.ssb.no/api/pxwebapi/v2/tables/05588';
  const meta = await hent(`${base}/metadata?lang=no&outputFormat=json-stat2`);
  const dims = meta.id;
  const par = dims.map((d) => {
    const koder = Object.keys(meta.dimension[d].category.index);
    const verdi = /tid/i.test(d) ? koder.slice(-48).join(',') : koder.join(',');
    return `valueCodes[${encodeURIComponent(d)}]=${encodeURIComponent(verdi)}`;
  }).join('&');
  const j = await hent(`${base}/data?lang=no&outputFormat=json-stat2&${par}`);
  // json-stat2 → rader
  const koder = j.id.map((d) => Object.keys(j.dimension[d].category.index).sort((a, b) => j.dimension[d].category.index[a] - j.dimension[d].category.index[b]));
  const rader = [];
  j.value.forEach((v, i) => {
    let rest = i;
    const rad = {};
    for (let d = j.id.length - 1; d >= 0; d--) {
      const n = koder[d].length;
      const kode = koder[d][rest % n];
      rest = Math.floor(rest / n);
      rad[j.id[d]] = j.dimension[j.id[d]].category.label?.[kode] ?? kode;
      if (/tid/i.test(j.id[d])) rad.tid = kode;
    }
    if (v != null) rader.push({ ...rad, v });
  });
  logg(`Statsregnskap: ${rader.length} verdier fra SSB 05588`);
  return { oppdatert: new Date().toISOString(), kilde: 'SSB tabell 05588', tittel: meta.label, dimensjoner: j.id, rader };
}

// ---------- Regjeringen: statsrådene fra Stortingets data ----------
export async function hentRegjeringen(sth) {
  const liste = (await sth('regjering')).regjeringsmedlemmer_liste || [];
  return liste.map((r) => ({
    navn: `${r.fornavn} ${r.etternavn}`.trim(), rolle: r.tittel, parti: r.parti?.id, departement: r.departement,
    statsraad: true, id: r.id, sortering: r.sortering,
  }));
}
