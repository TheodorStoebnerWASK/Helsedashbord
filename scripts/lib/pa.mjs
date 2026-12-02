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
// Poll of polls: alle nasjonale målinger siden 2008 (CSV), månedssnittene, og lokale målinger for kommunestyre- og
// fylkestingsvalg per kommune og fylke. Partiene i samme rekkefølge som hos Poll of polls.
const POP = 'https://www.pollofpolls.no/';
function lesGallupCsv(csv) {
  const linjer = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const hode = linjer.findIndex((l) => /^M.ling;Dato;/.test(l));
  if (hode < 0) return { partier: [], malinger: [] };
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
  return { partier, malinger: malinger.sort((a, b) => a.d.localeCompare(b.d)) };
}
// Poll of polls sitt beregnede snitt per uke («Uke 49-2026;22,3 (207);…»)
function lesUkeCsv(csv) {
  const linjer = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const hode = linjer.findIndex((l) => /^;Ap;/.test(l));
  if (hode < 0) return [];
  const partier = linjer[hode].split(';').slice(1);
  const ut = [];
  for (const l of linjer.slice(hode + 1)) {
    const c = l.split(';');
    const m = /^Uke (\d+)-(\d{4})$/.exec(c[0] || '');
    if (!m) continue;
    ut.push({ uke: `${m[2]}-U${m[1].padStart(2, '0')}`, p: Object.fromEntries(partier.map((p, i) => [p, tall(c[i + 1])])), m: Object.fromEntries(partier.map((p, i) => [p, mandat(c[i + 1])])) });
  }
  return ut.sort((a, b) => a.uke.localeCompare(b.uke));
}
const csvUrl = (type, id, fra, til) => `${POP}lastned.csv?tabell=liste_galluper&type=${type}&start=${fra}&slutt=${til}&kommuneid=${id}`;

/** Lokale målinger for alle kommuner og fylker. Tar noen minutter, så det gjøres én gang i døgnet (ellers gjenbrukes forrige). */
async function hentLokaleMalinger({ kommuner, fylker, gammel, logg }) {
  const idag = new Date().toISOString().slice(0, 10);
  if (gammel?.oppdatert?.slice(0, 10) === idag && Object.keys(gammel.kommuner || {}).length) { logg('Målinger: lokale målinger er hentet i dag, gjenbruker'); return gammel; }
  const fra = '2019-09-10';
  const ut = { oppdatert: new Date().toISOString(), kommuner: {}, fylker: {}, land: {}, snitt: {} };
  let feil = 0;
  for (const [type, liste, maal] of [['kommune', kommuner, ut.kommuner], ['fylke', fylker, ut.fylker]]) {
    await parallell(liste, 3, async ({ nr, navn }) => {
      try {
        const { partier, malinger } = lesGallupCsv(await hent(csvUrl(type, Number(nr), fra, idag), { kode: 'windows-1252', forsøk: 2 }));
        if (malinger.length) maal[nr] = { navn, partier, malinger };
      } catch { feil++; }
    });
  }
  // Nasjonale målinger på kommune- og fylkestingsvalg, og Poll of polls sitt ukentlige snitt av de lokale målingene
  for (const type of ['kommune', 'fylke']) {
    try { ut.land[type] = lesGallupCsv(await hent(csvUrl(type, 0, fra, idag), { kode: 'windows-1252' })); } catch { feil++; }
    try { ut.snitt[type] = lesUkeCsv(await hent(`${POP}lastned.csv?tabell=pollofpollstabell&antall=200&type=${type}&tab=pop&kommuneid=0`, { kode: 'windows-1252' })); } catch { feil++; }
  }
  logg(`Målinger: lokale målinger i ${Object.keys(ut.kommuner).length} kommuner og ${Object.keys(ut.fylker).length} fylker (${feil} feil)`);
  if (!Object.keys(ut.kommuner).length && gammel?.kommuner) return gammel;
  return ut;
}

export async function hentMalinger({ fra = '2008-01-01', logg = console.log, rot = '', gammel } = {}) {
  const til = new Date().toISOString().slice(0, 10);
  const { partier, malinger } = lesGallupCsv(await hent(csvUrl('riks', 0, fra, til), { kode: 'windows-1252' }));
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
  for (const aar of ['2009', '2013', '2017', '2021', '2025']) {
    try {
      const j = await hent(`https://valgresultat.no/api/${aar}/st`);
      valg[aar] = Object.fromEntries(j.partier.map((p) => [p.id.partikode, Math.round(p.stemmer.resultat.prosent * 10) / 10]));
    } catch (e) { logg(`Målinger: valgresultat ${aar} feilet (${e.message.slice(0, 60)})`); }
  }
  logg(`Målinger: ${malinger.length} målinger siden ${fra}, ${snitt.length} månedssnitt`);
  // Lokale målinger: kommunene og fylkene i kartet
  let lokalt = gammel?.lokalt;
  try {
    const kart = async (fil, felt, navnFelt) => JSON.parse(await (await import('node:fs/promises')).readFile(`${rot}public/kart/${fil}.json`, 'utf8')).features.map((f) => ({ nr: String(f.properties[felt] || f.properties.id), navn: f.properties[navnFelt] || f.properties.name }));
    lokalt = await hentLokaleMalinger({ kommuner: await kart('kommuner', 'kommunenummer', 'kommunenavn'), fylker: await kart('fylker', 'fylkesnummer', 'fylkesnavn'), gammel: gammel?.lokalt, logg });
  } catch (e) { logg(`ADVARSEL: lokale målinger feilet (${e.message.slice(0, 80)})`); }
  return { oppdatert: new Date().toISOString(), kilde: 'pollofpolls.no', partier, malinger, snitt, valg, lokalt };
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

const rensO = (o) => Object.fromEntries(Object.entries({ navn: o.navn, parti: o.parti, vara: o.vara, varaParti: o.varaParti }).filter(([, v]) => v));
// Wikipedia-lenker og -maler til ren tekst: [[A|B]] → B, [[A]] → A, <small>…</small> og referanser bort
const wikiTekst = (s) => (s || '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/<small>[\s\S]*?<\/small>/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/\{\{[^}]*\}\}/g, '').replace(/<[^>]+>/g, '').trim();
/** Ordførerne (2023–2027) fra Wikipedia-listen med kommunenummer, og fylkesordførerne fra listen over fylkesordførere. */
async function ordforereWiki(logg) {
  const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&action=parse&prop=wikitext&page=';
  const wt = async (side) => (await hent(W + encodeURIComponent(side))).parse.wikitext;
  const ut = { kommuner: {}, fylker: {} };
  const ko = await wt('Liste over ordførere i Norge 2023–2027');
  for (const rad of ko.split(/\n\|-/)) {
    const linje = rad.split('\n').find((l) => /^\|\s*\d{4}\s*\|\|/.test(l));
    if (!linje) continue;
    const c = linje.replace(/^\|/, '').split('||').map(wikiTekst);
    // Nr. || Kommune || Fylke || Partiflertall || Ordfører || Parti || Liste || Varaordfører || Parti || Detaljer
    ut.kommuner[c[0]] = { kommune: c[1], flertall: c[3], navn: c[4], parti: c[5], vara: c[7], varaParti: c[8] };
  }
  const fy = await wt('Liste over Norges fylkesordførere');
  const forste = fy.slice(fy.indexOf('{|'), fy.indexOf('|}'));
  for (const rad of forste.split(/\n\|-/).slice(1)) {
    const c = rad.split('\n').filter((l) => l.startsWith('|') && !l.startsWith('|+')).map((l) => wikiTekst(l.slice(1)));
    if (c.length >= 3 && c[0]) ut.fylker[c[0]] = { navn: c[1], parti: c[2], vara: c[3], varaParti: c[4] };
  }
  if (Object.keys(ut.kommuner).length < 300) throw new Error(`bare ${Object.keys(ut.kommuner).length} ordførere i listen`);
  logg(`Lokal: ${Object.keys(ut.kommuner).length} ordførere og ${Object.keys(ut.fylker).length} fylkesordførere fra Wikipedia`);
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
// Navnevarianter: hele navnet og hver del av samiske/kvenske dobbeltnavn («Trøndelag - Trööndelage»), uten tegn og mellomrom
const norm = (s) => (s || '').toLowerCase().replace(/[^a-zæøåäöüáčđŋšŧž]/g, '');
const varianter = (s) => new Set([norm(s), ...(s || '').split(/\s+[-–]\s+/).map(norm)].filter(Boolean));
const likeNavn = (a, b) => { const v = varianter(b); return [...varianter(a)].some((x) => v.has(x)); };

export async function hentLokal({ rot, logg = console.log, data = `${rot}data/pa/` }) {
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
    const like = kommuneNr.filter((k) => likeNavn(k.navn, navn));
    if (like.length <= 1) return like[0]?.nr;
    const f = gammelNr.slice(0, 2);
    return (like.find((k) => k.nr.slice(0, 2) === f) || like.find((k) => (NYE_FYLKER[f] || []).includes(k.nr.slice(0, 2))) || like[0]).nr;
  };
  const ko = await valgPerEnhet('2023', 'ko', logg);
  const fy = await valgPerEnhet('2023', 'fy', logg);
  let st = { kommuner: {}, fylker: {}, land: [] };
  try { st = await valgPerEnhet('2025', 'st', logg); } catch (e) { logg(`Lokal: stortingsvalget 2025 feilet (${e.message.slice(0, 60)})`); }
  const ord = await ordforereWiki(logg).catch((e) => { logg(`ADVARSEL: ordførere fra Wikipedia feilet (${e.message.slice(0, 80)}), bruker Wikidata`); return null; }) || await ordforere(logg);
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
  for (const [nr, o] of Object.entries(ord.kommuner)) if (kommuner[nr]) kommuner[nr].ordforer = rensO(o);
  const fylker = {};
  for (const f of fylkeNr) {
    const valgt = fy.fylker[f.nr] || Object.values(fy.fylker).find((x) => likeNavn(x.navn, f.navn));
    const o = Object.entries(ord.fylker).find(([n]) => likeNavn(n, f.navn))?.[1];
    fylker[f.nr] = { navn: f.navn, fy: valgt?.partier, mandater: valgt?.mandater, st: st.fylker[f.nr]?.partier?.map(({ k, pst }) => ({ k, pst })), ordforer: o ? rensO(o) : undefined };
  }
  const lokal = { oppdatert: new Date().toISOString(), land: { ko: ko.land, fy: fy.land, st: st.land }, kommuner, fylker };
  try { await ferdigstillLokal(lokal, { rot, data }); } catch (e) { logg(`ADVARSEL: valgte representanter: ${e.message.slice(0, 80)}`); }
  logg(`Lokal: ${Object.keys(kommuner).length} kommuner i kartet, ${koblet} koblet til valget 2023, ${Object.values(kommuner).filter((k) => k.ordforer).length} med ordfører, ${Object.values(fylker).filter((f) => f.fy).length} fylker med fylkestingsvalg`);
  return lokal;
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

// ---------- Valgte representanter 2023 (Valgdirektoratets lister i config/pa/lokalvalgte-2023.json) ----------
// Fyller inn mandatene der valgresultat.no mangler data, og lagrer hvem som er valgt per kommune og fylke i
// data/pa/lokalvalgte.json (dagens kommunenumre). Oslo har ikke fylkesting; der brukes bystyret.
export async function ferdigstillLokal(lokal, { rot, data }) {
  const { readFile } = await import('node:fs/promises');
  const v = JSON.parse(await readFile(`${rot}config/pa/lokalvalgte-2023.json`, 'utf8'));
  const koder = {};
  for (const e of [...Object.values(lokal.kommuner), ...Object.values(lokal.fylker)]) for (const p of [...(e.ko || []), ...(e.fy || [])]) if (p.n) koder[norm(p.n)] = p.k;
  const kode = (n) => koder[norm(n)] || n;
  const tilListe = (partier) => Object.entries(partier).map(([n, man]) => ({ k: kode(n), n, man }));
  const nye = Object.entries(lokal.kommuner).map(([nr, k]) => ({ nr, navn: k.navn }));
  const finn = (gammel, navn) => {
    if (lokal.kommuner[gammel] && likeNavn(lokal.kommuner[gammel].navn, navn)) return gammel;
    const like = nye.filter((k) => likeNavn(k.navn, navn));
    if (like.length <= 1) return like[0]?.nr;
    const f = gammel.slice(0, 2);
    return (like.find((k) => k.nr.slice(0, 2) === f) || like.find((k) => (NYE_FYLKER[f] || []).includes(k.nr.slice(0, 2))) || like[0]).nr;
  };
  const valgte = { kilde: v.kilde, kommuner: {}, fylker: {} };
  let fylt = 0;
  for (const [gammel, e] of Object.entries(v.kommuner)) {
    const nr = finn(gammel, e.navn);
    if (!nr) continue;
    const k = lokal.kommuner[nr];
    valgte.kommuner[nr] = e.valgte.map(([navn, parti]) => [navn, kode(parti)]);
    if (!k.ko?.length) { k.ko = tilListe(e.partier); k.kunMandater = true; fylt++; }
    else for (const p of k.ko) if (p.man == null) p.man = e.partier[p.n] ?? 0;
    k.mandater = k.mandater || e.mandater;
  }
  for (const [nr, e] of Object.entries(v.fylker)) {
    const f = lokal.fylker[nr] || Object.values(lokal.fylker).find((x) => likeNavn(x.navn, e.navn));
    if (!f) continue;
    valgte.fylker[nr] = e.valgte.map(([navn, parti]) => [navn, kode(parti)]);
    if (!f.fy?.length) { f.fy = tilListe(e.partier); f.kunMandater = true; fylt++; }
    f.mandater = f.mandater || e.mandater;
  }
  // Oslo: bystyret er også fylkestinget
  if (lokal.fylker['03'] && lokal.kommuner['0301']) {
    Object.assign(lokal.fylker['03'], { fy: lokal.kommuner['0301'].ko, mandater: lokal.kommuner['0301'].mandater, bystyre: true });
    if (!lokal.fylker['03'].ordforer) lokal.fylker['03'].ordforer = lokal.kommuner['0301'].ordforer;
    valgte.fylker['03'] = valgte.kommuner['0301'];
  }
  await writeFile(`${data}lokalvalgte.json`, JSON.stringify(valgte));
  return fylt;
}

// ---------- Statssekretærene ----------
const PARTIKODE = { Arbeiderpartiet: 'A', Senterpartiet: 'Sp', Høyre: 'H', Fremskrittspartiet: 'FrP', 'Sosialistisk Venstreparti': 'SV', 'Kristelig Folkeparti': 'KrF', Venstre: 'V', 'Miljøpartiet De Grønne': 'MDG', Rødt: 'R', 'Arbeidernes ungdomsfylking': 'A' };
// Wikidata har dagens statssekretærer (norske, uten sluttdato), men sjelden departementet. Departementet finnes da
// fra departementenes egne nyheter og pressemeldinger på regjeringen.no («statssekretær Navn Navn»).
export async function hentStatssekretarer({ regjering, depNavn, logg = console.log }) {
  const q = `SELECT ?p ?pLabel ?ofLabel ?start ?partiLabel WHERE {
    ?p p:P39 ?st. ?st ps:P39 wd:Q736559. ?p wdt:P27 wd:Q20.
    ?st pq:P580 ?start. FILTER(?start >= "2021-10-14T00:00:00Z"^^xsd:dateTime) OPTIONAL { ?st pq:P582 ?slutt }
    OPTIONAL { ?st pq:P642|pq:P2389|pq:P1001|pq:P108 ?of } OPTIONAL { ?p wdt:P102 ?parti }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "nb,nn,en". } }`;
  const sluttet = new Set();
  const wd = {};
  try {
    const j = await hent(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { Accept: 'application/sparql-results+json' } });
    for (const b of j.results.bindings) {
      const navn = b.pLabel?.value; if (!navn || /^Q\d+$/.test(navn)) continue;
      if (b.slutt?.value) { sluttet.add(navn); continue; }
      wd[navn] = { navn, fra: b.start?.value?.slice(0, 10), parti: b.partiLabel?.value, of: b.ofLabel?.value };
    }
  } catch (e) { logg(`ADVARSEL: statssekretærer fra Wikidata feilet (${e.message.slice(0, 80)})`); }
  // Nevnt som statssekretær i et departements nyheter: tell per departement og ta det vanligste
  const nevnt = {};
  const rx = /[Ss]tatssekretær(?:en)?(?:\s+i\s+[\wæøå-]+)?\s+([A-ZÆØÅ][\wæøåéü-]+(?:\s+[A-ZÆØÅ][\wæøåéü-]+){1,3})/gu;
  for (const r of regjering) {
    if (!r.dep) continue;
    for (const m of `${r.tittel} ${r.beskrivelse || ''}`.matchAll(rx)) {
      const navn = m[1].trim();
      nevnt[navn] ??= {}; nevnt[navn][r.dep] = (nevnt[navn][r.dep] || 0) + 1;
      nevnt[navn].sist = [nevnt[navn].sist, r.dato].filter(Boolean).sort().pop();
    }
  }
  const ut = [];
  const navnene = new Set([...Object.keys(wd), ...Object.keys(nevnt)]);
  for (const navn of navnene) {
    const w = wd[navn] || Object.values(wd).find((x) => x.navn.split(' ').slice(-1)[0] === navn.split(' ').slice(-1)[0] && x.navn.split(' ')[0] === navn.split(' ')[0]);
    const n = nevnt[navn];
    let dep = w?.of && Object.values(depNavn).find((d) => w.of.toLowerCase().includes(d.toLowerCase().split(' ')[0]));
    if (!dep && n) { const [id] = Object.entries(n).filter(([k]) => k !== 'sist').sort((a, b) => b[1] - a[1])[0] || []; dep = depNavn[id]; }
    // Bare med når vi vet departementet; uten Wikidata må navnet være nevnt det siste året
    if (!dep) continue;
    // Gått av ifølge Wikidata, eller ikke nevnt på et halvt år: ikke med
    if (!w && [...sluttet].some((x) => x.split(' ')[0] === navn.split(' ')[0] && x.split(' ').pop() === navn.split(' ').pop())) continue;
    if (!w && (!n?.sist || n.sist < new Date(Date.now() - 183 * 86400000).toISOString())) continue;
    if (ut.some((x) => x.navn === (w?.navn || navn))) continue;
    ut.push({ navn: w?.navn || navn, rolle: 'Statssekretær', departement: dep, parti: PARTIKODE[w?.parti] || w?.parti, fra: w?.fra, statsraad: false, kilde: w ? 'Wikidata' : 'regjeringen.no' });
  }
  logg(`Statssekretærer: ${Object.keys(wd).length} i Wikidata, ${Object.keys(nevnt).length} nevnt på regjeringen.no, ${ut.length} med departement`);
  return ut;
}
