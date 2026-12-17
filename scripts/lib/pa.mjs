// WA Public Affairs: meningsmålinger (Poll of polls), lokalpolitikk (valgresultat.no og Wikidata), kart (GeoJSON),
// statsregnskapet (SSB) og regjeringen (Stortingets oversikt over statsrådene).
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { ordforerBilde, fylkesorganer, bildeFraSide } from './verv.mjs';

const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
async function hent(url, { tekst = false, forsøk = 3, kode, headers = {} } = {}) {
  for (let i = 0; i < forsøk; i++) {
    try {
      const r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(60000) });
      if (r.status === 429 && i < forsøk - 1) {
        // For mange forespørsler: vent det tjenesten ber om (maks ett minutt), ellers stadig lenger
        await new Promise((res) => setTimeout(res, Math.min(60, Number(r.headers.get('retry-after')) || 10 * 2 ** i) * 1000));
        continue;
      }
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      if (kode) return new TextDecoder(kode).decode(await r.arrayBuffer());
      return tekst ? await r.text() : await r.json();
    } catch (e) {
      if (i === forsøk - 1) throw e;
      await new Promise((res) => setTimeout(res, 1500 * 2 ** i));
    }
  }
}
// Wikipedia: ett kall om gangen med pause mellom, og flere forsøk ved 429
let wikiSist = 0;
async function wiki(url) {
  const vent = wikiSist + 1500 - Date.now();
  if (vent > 0) await new Promise((res) => setTimeout(res, vent));
  try { return await hent(url, { forsøk: 5 }); } finally { wikiSist = Date.now(); }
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

/** Lokale målinger som er publisert, men ennå ikke er hos Poll of polls (config/pa/malinger-manuell.json). Legges bare til
 *  når Poll of polls ikke har en måling fra samme byrå innen sju dager. */
export function leggTilManuelleLokale(lokalt, manuell, logg = () => {}) {
  let n = 0;
  for (const [nr, liste] of Object.entries(manuell?.fylker || {})) {
    const e = lokalt.fylker?.[nr];
    if (!e) continue;
    for (const m of liste) {
      const finnes = e.malinger.some((x) => x.b === m.b && Math.abs(Date.parse(x.d) - Date.parse(m.d)) <= 7 * 864e5);
      if (finnes) continue;
      const { kilde, n: svar, felt, ...rest } = m;
      e.malinger.push({ ...rest, manuell: true, kilde, svar, felt });
      e.malinger.sort((a, b) => a.d.localeCompare(b.d));
      n++;
    }
  }
  if (n) logg(`Målinger: ${n} lokale målinger lagt til manuelt (ikke hos Poll of polls ennå)`);
}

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

// Poll of polls sine kommentarer (RSS). Samles opp over tid, siden strømmen bare har de siste.
const ent = (s) => (s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
async function hentKommentarer(gammel = [], logg) {
  try {
    const xml = await hent(`${POP}rss_kommentar.php`, { tekst: true });
    const felt = (x, t) => ent((x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)) || [])[1]).trim();
    const nye = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, x]) => {
      const d = new Date(felt(x, 'pubDate'));
      return { t: felt(x, 'title'), l: felt(x, 'link').replace('http://', 'https://'), d: Number.isNaN(+d) ? '' : d.toISOString(), x: felt(x, 'description').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 700) };
    }).filter((k) => k.t && k.l);
    const alle = new Map(gammel.map((k) => [k.l, k]));
    for (const k of nye) alle.set(k.l, k);
    logg(`Målinger: ${nye.length} kommentarer fra Poll of polls (${alle.size} lagret)`);
    return [...alle.values()].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 300);
  } catch (e) { logg(`ADVARSEL: kommentarer fra Poll of polls feilet (${e.message.slice(0, 60)})`); return gammel; }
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
  // Vakt: et endret format hos Poll of polls skal ikke overskrive gode data med tomme eller avkortede lister
  const forrige = gammel?.malinger?.length || 0, forrigeSnitt = gammel?.snitt?.length || 0;
  if (!malinger.length || malinger.length < forrige * 0.9) throw new Error(`Poll of polls ga ${malinger.length} målinger mot ${forrige} sist; beholder forrige fil`);
  if (!snitt.length || snitt.length < forrigeSnitt * 0.9) throw new Error(`Poll of polls ga ${snitt.length} månedssnitt mot ${forrigeSnitt} sist; beholder forrige fil`);
  const siste = malinger.reduce((m, x) => (x.d > m ? x.d : m), '');
  if (Date.now() - Date.parse(siste) > 21 * 864e5) logg(`ADVARSEL: siste måling fra Poll of polls er fra ${siste}`);
  if (partier.length < 8) throw new Error(`Poll of polls ga bare ${partier.length} partier; beholder forrige fil`);
  // Lokale målinger: kommunene og fylkene i kartet
  let lokalt = gammel?.lokalt;
  try {
    const kart = async (fil, felt, navnFelt) => JSON.parse(await (await import('node:fs/promises')).readFile(`${rot}public/kart/${fil}.json`, 'utf8')).features.map((f) => ({ nr: String(f.properties[felt] || f.properties.id), navn: f.properties[navnFelt] || f.properties.name }));
    lokalt = await hentLokaleMalinger({ kommuner: await kart('kommuner', 'kommunenummer', 'kommunenavn'), fylker: await kart('fylker', 'fylkesnummer', 'fylkesnavn'), gammel: gammel?.lokalt, logg });
  } catch (e) { logg(`ADVARSEL: lokale målinger feilet (${e.message.slice(0, 80)})`); }
  if (lokalt) leggTilManuelleLokale(lokalt, JSON.parse(await (await import('node:fs/promises')).readFile(`${rot}config/pa/malinger-manuell.json`, 'utf8').catch(() => '{}')), logg);
  const kommentarer = await hentKommentarer(gammel?.kommentarer, logg);
  return { oppdatert: new Date().toISOString(), kilde: 'pollofpolls.no', partier, malinger, snitt, valg, lokalt, kommentarer };
}

// ---------- Lokalpolitikk ----------
// Valgresultatene (kommunestyre og fylkesting 2023, stortingsvalget 2025) per kommune og fylke fra valgresultat.no,
// ordførerne fra Wikidata og kartene (forenklet GeoJSON) fra github.com/robhop/fylker-og-kommuner.
const VR = 'https://valgresultat.no/api';
const parti = (p) => ({ k: p.id.partikode, n: p.id.navn, pst: Math.round((p.stemmer?.resultat?.prosent ?? 0) * 10) / 10, man: p.mandater?.resultat?.antall ?? undefined });
// valgresultat.no har en samlerad «Andre» som også teller med partiene som står på egne rader; den beholdes bare
// for representanter som ellers ikke er fordelt, slik at mandatene summerer til kommunestyrets størrelse
function utenDobbeltAndre(partier, mandater) {
  const andre = partier.find((p) => p.k === 'Andre');
  if (!andre) return partier;
  const ovrige = partier.filter((p) => p !== andre);
  const rest = (mandater || 0) - ovrige.reduce((a, p) => a + (p.man || 0), 0);
  return rest > 0 ? [...ovrige, { ...andre, man: rest }] : ovrige;
}
async function valgPerEnhet(aar, type, logg) {
  const land = await hent(`${VR}/${aar}/${type}`);
  const fylker = land._links.related;
  const ut = { land: land.partier.map(parti).filter((p) => p.pst > 0), landFm: land.frammote?.prosent, fylker: {}, kommuner: {} };
  await parallell(fylker, 3, async (f) => {
    const fj = await hent(`${VR}${f.href}`);
    ut.fylker[f.nr] = { navn: f.navn, partier: utenDobbeltAndre(fj.partier.map(parti).filter((p) => p.pst > 0 || p.man), fj.mandater?.antall), mandater: fj.mandater?.antall, sb: fj.antallsb, fm: fj.frammote?.prosent };
    if (type === 'fy') return;
    await parallell(fj._links?.related || [], 4, async (k) => {
      try {
        const kj = await hent(`${VR}${k.href}`);
        ut.kommuner[k.nr] = { navn: k.navn, fylke: f.nr, partier: utenDobbeltAndre(kj.partier.map(parti).filter((p) => p.pst > 0 || p.man), kj.mandater?.antall), mandater: kj.mandater?.antall, sb: kj.antallsb, fm: kj.frammote?.prosent };
      } catch (e) { logg(`Lokal: ${k.navn} ${aar} feilet (${e.message.slice(0, 50)})`); }
    });
  });
  return ut;
}

const rensO = (o) => Object.fromEntries(Object.entries({ navn: o.navn, flertall: o.flertall, parti: o.parti, vara: o.vara, varaParti: o.varaParti, wiki: o.wiki, varaWiki: o.varaWiki, tidligere: o.tidligere }).filter(([, v]) => v && (!Array.isArray(v) || v.length)));
// Wikipedia-lenker og -maler til ren tekst: [[A|B]] → B, [[A]] → A, <small>…</small> og referanser bort
const wikiTekst = (s) => (s || '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/<small>[\s\S]*?<\/small>/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/\{\{[^}]*\}\}/g, '').replace(/<[^>]+>/g, '').trim();
// En celle kan ha flere personer etter hverandre («A (til 2024)<br>B (fra 2024)»). Den siste er den som sitter nå.
const deler = (celle) => (celle || '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').split(/<br\s*\/?>|\n/i).map((x) => x.trim()).filter((x) => wikiTekst(x));
const rensPerson = (s) => wikiTekst(s).replace(/\(\s*$/, '').replace(/\s*\(?\s*(fra|til)\s[^)]*\)?\s*$/i, '').replace(/\s+/g, ' ').trim();
const lenkeMaal = (s) => { const m = /\[\[([^\]|#]+)/.exec(s || ''); return m ? m[1].trim() : undefined; };
const sistePerson = (celle) => { const d = deler(celle); const s = d[d.length - 1]; return { navn: rensPerson(s), wiki: lenkeMaal(s), tidligere: d.slice(0, -1).map(rensPerson).filter(Boolean) }; };
const sisteParti = (celle) => { const d = deler(celle); return rensPerson(d[d.length - 1]).replace(/\s*\(.*$/, ''); };
/** Ordførerne (2023–2027) fra Wikipedia-listen med kommunenummer, og fylkesordførerne fra listen over fylkesordførere. */
async function ordforereWiki(logg) {
  const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&action=parse&prop=wikitext&page=';
  const wt = async (side) => (await wiki(W + encodeURIComponent(side))).parse.wikitext;
  const ut = { kommuner: {}, fylker: {} };
  const ko = await wt('Liste over ordførere i Norge 2023–2027');
  for (const rad of ko.split(/\n\|-/)) {
    const linje = rad.split('\n').find((l) => /^\|\s*\d{4}\s*\|\|/.test(l));
    if (!linje) continue;
    const c = linje.replace(/^\|/, '').split('||');
    // Nr. || Kommune || Fylke || Partiflertall || Ordfører || Parti || Liste || Varaordfører || Parti || Detaljer
    const o = sistePerson(c[4]); const v = sistePerson(c[7]);
    ut.kommuner[wikiTekst(c[0])] = { kommune: wikiTekst(c[1]), flertall: wikiTekst(c[3]), navn: o.navn, wiki: o.wiki, tidligere: o.tidligere, parti: sisteParti(c[5]), vara: v.navn, varaWiki: v.wiki, varaParti: sisteParti(c[8]) };
  }
  const fy = await wt('Liste over Norges fylkesordførere');
  const forste = fy.slice(fy.indexOf('{|'), fy.indexOf('|}'));
  for (const rad of forste.split(/\n\|-/).slice(1)) {
    // Én celle per linje; linjer uten «|» foran hører til cellen over (flere personer i samme celle)
    const celler = [];
    for (const l of rad.split('\n')) {
      if (l.startsWith('|+') || l.startsWith('!')) continue;
      if (l.startsWith('|')) celler.push(l.slice(1)); else if (celler.length && l.trim()) celler[celler.length - 1] += '<br>' + l;
    }
    if (celler.length < 3) continue;
    const navn = wikiTekst(celler[0]); if (!navn) continue;
    const o = sistePerson(celler[1]); const v = sistePerson(celler[3]);
    ut.fylker[navn] = { navn: o.navn, wiki: o.wiki, tidligere: o.tidligere, parti: sisteParti(celler[2]), vara: v.navn, varaWiki: v.wiki, varaParti: sisteParti(celler[4]) };
  }
  if (Object.keys(ut.kommuner).length < 300) throw new Error(`bare ${Object.keys(ut.kommuner).length} ordførere i listen`);
  logg(`Lokal: ${Object.keys(ut.kommuner).length} ordførere og ${Object.keys(ut.fylker).length} fylkesordførere fra Wikipedia (Stavanger: ${ut.kommuner['1103']?.navn}, Agder vara: ${ut.fylker.Agder?.vara})`);
  return ut;
}

// Byråd og fylkesråd (parlamentarisk styre). Wikipedia-sidene har dagens råd som punktliste under en overskrift
// («Nåværende fylkesråd», «Byrådets sammensetning 2023–», «Rødlands byråd (2026–)»). Velger seksjonen med nyest startår.
const RAAD = [
  { niva: 'kommuner', nr: '0301', side: 'Oslo byråd', organ: 'Byrådet' },
  { niva: 'kommuner', nr: '4601', side: 'Bergens byråd', organ: 'Byrådet' },
  { niva: 'fylker', nr: '18', side: 'Fylkesrådet i Nordland', organ: 'Fylkesrådet' },
];
function lesRaad(wt) {
  const seksjoner = [];
  const sti = [];
  let gjeldende = null;
  for (const l of wt.split('\n')) {
    const h = /^(=+)\s*(.+?)\s*\1\s*$/.exec(l);
    if (h) {
      sti.length = h[1].length - 1; sti[h[1].length - 2] = wikiTekst(h[2]);
      gjeldende = { tittel: sti.filter(Boolean).join(' › '), linjer: [] }; seksjoner.push(gjeldende); continue;
    }
    if (gjeldende && /^\*[^*]/.test(l)) gjeldende.linjer.push(l.slice(1));
  }
  let best = null;
  for (const s of seksjoner) {
    const medlemmer = s.linjer.map((l) => {
      const t = wikiTekst(l).replace(/\s+/g, ' ');
      const m = /^(.+?)\s*\(([^()]{1,14})\),?\s*(.+)$/.exec(t) || /^(.+?),\s*([A-Za-zÆØÅæøå]{1,6}),\s*(.+)$/.exec(t);
      return m && /råd|leder/i.test(m[3]) ? { navn: m[1].trim(), parti: m[2].trim(), rolle: m[3].replace(/\s*\(nestleder\)/i, '').trim(), nestleder: /nestleder/i.test(m[3]) || undefined, wiki: lenkeMaal(l) } : null;
    }).filter(Boolean);
    if (medlemmer.length < 3) continue;
    // Startåret i hver overskrift («Valgperioden 2019–2023» → 2019); «Nåværende …» går foran alt
    const aar = /nåværende/i.test(s.tittel) ? 9999 : Math.max(0, ...s.tittel.split(' › ').map((d) => Number((/(?:19|20)\d\d/.exec(d) || [0])[0])));
    // Avsluttede råd («Valhammers to byråd (2019–2022)») er historikk, ikke dagens råd
    const avsluttet = !/nåværende/i.test(s.tittel) && /(?:19|20)\d\d\s*[–-]\s*(?:19|20)\d\d/.test(s.tittel.split(' › ').pop());
    if (avsluttet) continue;
    if (!best || aar >= best.aar) best = { aar, tittel: s.tittel, medlemmer };
  }
  if (best) return best;
  // Ingen gjeldende liste: ta med lederen fra faktaboksen
  const leder = /\|\s*leder\s*=\s*(\[\[[^\]]+\]\])/.exec(wt)?.[1];
  const tittel = /\|\s*ledertittel\s*=\s*([^\n|]+)/.exec(wt)?.[1]?.trim();
  const parti = /\|\s*Parti\s*\[\[([^\]|]+)/.exec(wt)?.[1];
  return leder ? { aar: 0, tittel: 'faktaboksen', bareLeder: true, medlemmer: [{ navn: wikiTekst(leder), wiki: lenkeMaal(leder), rolle: (tittel || 'leder').toLowerCase(), parti: PARTIKODE[parti] || parti }] } : null;
}
async function hentRaad(logg) {
  const W = 'https://no.wikipedia.org/w/api.php?format=json&formatversion=2&action=parse&prop=wikitext&redirects=1&page=';
  const ut = [];
  for (const r of RAAD) {
    try {
      const b = lesRaad((await wiki(W + encodeURIComponent(r.side))).parse.wikitext);
      if (b) { ut.push({ ...r, seksjon: b.tittel, bareLeder: b.bareLeder, medlemmer: b.medlemmer }); logg(`Lokal: ${r.side}: ${b.medlemmer.length} medlemmer fra «${b.tittel}» (${b.medlemmer.map((m) => `${m.navn} (${m.parti})`).join(', ')})`); }
      else logg(`ADVARSEL: fant ikke medlemmene på «${r.side}»`);
    } catch (e) { logg(`ADVARSEL: ${r.side} feilet (${e.message.slice(0, 60)})`); }
  }
  return ut;
}

// Ordførerbilder og fylkeskommunenes organer fra egne nettsider. Mellomlagres i verv.json: bilder sjekkes på nytt etter
// 30 dager (eller når ordføreren er byttet), organene etter 7 dager. Høyst 150 nye kommuner per kjøring.
const FYLKESIDER = { '11': 'https://www.rogfk.no', '15': 'https://mrfylke.no', '18': 'https://www.nfk.no', '31': 'https://www.ofk.no', '32': 'https://www.afk.no', '33': 'https://bfk.no', '34': 'https://innlandetfylke.no', '39': 'https://www.vestfoldfylke.no', '40': 'https://www.telemarkfylke.no', '42': 'https://agderfk.no', '46': 'https://www.vestlandfylke.no', '50': 'https://www.trondelagfylke.no', '55': 'https://www.tromsfylke.no', '56': 'https://www.ffk.no' };
async function vervFraNettsider({ kommuner, fylker, data, logg }) {
  const fil = `${data}verv.json`;
  let c = { bilder: {}, organer: {} };
  try { c = { bilder: {}, organer: {}, ...JSON.parse(await readFile(fil, 'utf8')) }; } catch { /* første gang */ }
  const naa = Date.now(), dag = 864e5;
  const enheter = [...Object.entries(kommuner).map(([nr, e]) => ({ nr, e, nett: e.fakta?.nett })), ...Object.entries(fylker).filter(([nr]) => FYLKESIDER[nr]).map(([nr, e]) => ({ nr: `F${nr}`, e, nett: FYLKESIDER[nr] }))];
  const trenger = enheter.filter(({ nr, e, nett }) => nett && e.ordforer?.navn && !e.ordforer.bilde && !(c.bilder[nr]?.navn === e.ordforer.navn && naa - Date.parse(c.bilder[nr].sjekket) < 30 * dag)).slice(0, 150);
  await parallell(trenger, 6, async ({ nr, e, nett }) => {
    const b = await ordforerBilde(nett, e.ordforer.navn).catch(() => null);
    c.bilder[nr] = { navn: e.ordforer.navn, bilde: b?.bilde, side: b?.side, sjekket: new Date().toISOString() };
  });
  let brukt = 0;
  for (const { nr, e } of enheter) { const b = c.bilder[nr]; if (b?.bilde && b.navn === e.ordforer?.navn && !e.ordforer.bilde) { e.ordforer.bilde = b.bilde; e.ordforer.bildeKilde = b.side; brukt++; } }
  logg(`Verv: ${trenger.length} kommuner/fylker sjekket for ordførerbilde, ${brukt} bilder fra egne nettsider`);
  // Manuelt kartlagte verv (config/pa/lokale-verv.json)
  let manuelt = { raad: {}, fylkesorganer: {} };
  try { manuelt = { ...manuelt, ...JSON.parse(await readFile(new URL('../../config/pa/lokale-verv.json', import.meta.url), 'utf8')) }; } catch { /* ingen fil */ }
  for (const [nr, r] of Object.entries(manuelt.raad || {})) {
    const e = kommuner[nr] || fylker[nr];
    if (!e || (e.raad && !e.raad.bareLeder)) continue;
    const medlemmer = [];
    for (const m of r.medlemmer) {
      const k = `R:${m.side}`;
      if (m.side && !(c.bilder[k]?.navn === m.navn && naa - Date.parse(c.bilder[k].sjekket) < 30 * dag)) c.bilder[k] = { navn: m.navn, bilde: await bildeFraSide(m.side, m.navn).catch(() => undefined), sjekket: new Date().toISOString() };
      const { side: _s, ...p } = m;
      medlemmer.push({ ...p, bilde: c.bilder[k]?.bilde || (e.raad?.medlemmer || []).find((x) => x.navn.split(' ').pop() === m.navn.split(' ').pop())?.bilde });
    }
    e.raad = { organ: r.organ, kilde: r.kilde, medlemmer };
    logg(`Verv: ${r.organ}: ${medlemmer.length} medlemmer fra manuell kartlegging, ${medlemmer.filter((m) => m.bilde).length} med bilde`);
  }
  for (const [nr, nett] of Object.entries(FYLKESIDER)) {
    const kjente = manuelt.fylkesorganer?.[nr];
    if (!(c.organer[nr]?.v === (kjente ? 3 : 2) && naa - Date.parse(c.organer[nr].sjekket) < 7 * dag)) {
      try { c.organer[nr] = { v: kjente ? 3 : 2, organer: await fylkesorganer(nett, logg, kjente), sjekket: new Date().toISOString() }; }
      catch (e) { logg(`Verv: organer for ${nett} feilet (${e.message.slice(0, 60)})`); }
    }
    if (fylker[nr] && c.organer[nr]?.organer?.length) fylker[nr].organer = c.organer[nr].organer;
  }
  await writeFile(fil, JSON.stringify(c, null, 1));
}

// Portretter fra Wikipedia (sidebildet til artikkelen om personen), 50 titler per kall
async function wikiBilder(titler, logg) {
  const ut = {};
  const liste = [...new Set(titler.filter(Boolean))];
  for (let i = 0; i < liste.length; i += 50) {
    const del = liste.slice(i, i + 50);
    try {
      const j = await wiki(`https://no.wikipedia.org/w/api.php?format=json&formatversion=2&action=query&prop=pageimages&piprop=thumbnail&pithumbsize=160&redirects=1&titles=${encodeURIComponent(del.join('|'))}`);
      const tilbake = {};
      for (const x of [...(j.query?.normalized || []), ...(j.query?.redirects || [])]) tilbake[x.to] = [...(tilbake[x.to] || []), x.from, ...(tilbake[x.from] || [])];
      for (const side of j.query?.pages || []) {
        const src = side.thumbnail?.source?.replace(/\?utm_.*$/, '');
        if (!src) continue;
        for (const t of [side.title, ...(tilbake[side.title] || [])]) ut[t] = src;
      }
    } catch (e) { logg(`Lokal: bilder feilet (${e.message.slice(0, 50)})`); }
  }
  logg(`Lokal: portretter for ${Object.keys(ut).length} av ${liste.length} personer med Wikipedia-artikkel`);
  return ut;
}

// Fakta om kommunene og fylkene: administrasjonssenter, våpen og nettside (Wikidata), folketall og areal (SSB 11342)
async function hentFakta(logg) {
  const wd = async (q) => (await hent(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { Accept: 'application/sparql-results+json' } })).results.bindings;
  const ut = { kommuner: {}, fylker: {}, ssb: {} };
  const rad = (b) => ({ senter: /^Q\d+$/.test(b.senterLabel?.value || '') ? undefined : b.senterLabel?.value, vapen: b.vapen?.value?.replace('http://', 'https://'), nett: b.nett?.value });
  try {
    for (const b of await wd('SELECT ?nr ?senterLabel ?vapen ?nett WHERE { ?k wdt:P31 wd:Q755707; wdt:P2504 ?nr. FILTER NOT EXISTS { ?k wdt:P576 ?slutt } OPTIONAL{?k wdt:P36 ?senter} OPTIONAL{?k wdt:P94 ?vapen} OPTIONAL{?k wdt:P856 ?nett} SERVICE wikibase:label { bd:serviceParam wikibase:language "nb,nn". } }')) {
      const nr = b.nr?.value; if (nr && !ut.kommuner[nr]) ut.kommuner[nr] = rad(b);
    }
    for (const b of await wd('SELECT ?kLabel ?senterLabel ?vapen ?nett WHERE { ?k wdt:P31 wd:Q192299. FILTER NOT EXISTS { ?k wdt:P576 ?slutt } OPTIONAL{?k wdt:P36 ?senter} OPTIONAL{?k wdt:P94 ?vapen} OPTIONAL{?k wdt:P856 ?nett} SERVICE wikibase:label { bd:serviceParam wikibase:language "nb". } }')) {
      const n = b.kLabel?.value; if (n && !ut.fylker[n]) ut.fylker[n] = rad(b);
    }
  } catch (e) { logg(`ADVARSEL: fakta fra Wikidata feilet (${e.message.slice(0, 60)})`); }
  try {
    const r = await fetch('https://data.ssb.no/api/v0/no/table/11342', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60000), body: JSON.stringify({ query: [{ code: 'Region', selection: { filter: 'all', values: ['*'] } }, { code: 'ContentsCode', selection: { filter: 'item', values: ['Folkemengde', 'ArealKm2', 'LandArealKm2'] } }, { code: 'Tid', selection: { filter: 'top', values: ['1'] } }], response: { format: 'json-stat2' } }) });
    const j = await r.json();
    const idx = j.dimension.Region.category.index; const n = j.size[1];
    ut.ssbAar = Object.keys(j.dimension.Tid.category.index)[0];
    for (const [kode, i] of Object.entries(idx)) { const v = j.value.slice(i * n, i * n + n); if (v[0] != null) ut.ssb[kode] = { innb: v[0], areal: v[1], landareal: v[2] }; }
  } catch (e) { logg(`ADVARSEL: folketall fra SSB feilet (${e.message.slice(0, 60)})`); }
  logg(`Lokal: fakta for ${Object.keys(ut.kommuner).length} kommuner og ${Object.keys(ut.fylker).length} fylker fra Wikidata, folketall ${ut.ssbAar || '?'} for ${Object.keys(ut.ssb).length} regioner fra SSB`);
  return ut;
}

// Tidligere valg (kommunestyre og fylkesting 2019, stortingsvalget 2021). Endres ikke, så de hentes én gang og lagres.
async function valghistorikk(data, logg) {
  const { readFile } = await import('node:fs/promises');
  const fil = `${data}valghistorikk.json`;
  let h = {};
  try { h = JSON.parse(await readFile(fil, 'utf8')); } catch { /* første gang */ }
  const kort = (x) => ({ navn: x.navn, fylke: x.fylke, p: x.partier.filter((p) => p.pst > 0).map(({ k, pst }) => ({ k, pst })), fm: x.fm, sb: x.sb });
  let endret = false;
  for (const [nokkel, aar, type] of [['K2019', '2019', 'ko'], ['F2019', '2019', 'fy'], ['S2021', '2021', 'st']]) {
    if (h[nokkel]?.fylker && Object.keys(h[nokkel].fylker).length) continue;
    try {
      const v = await valgPerEnhet(aar, type, logg);
      h[nokkel] = { land: v.land.map(({ k, pst }) => ({ k, pst })), landFm: v.landFm, fylker: Object.fromEntries(Object.entries(v.fylker).map(([nr, x]) => [nr, kort(x)])), kommuner: Object.fromEntries(Object.entries(v.kommuner).map(([nr, x]) => [nr, kort(x)])) };
      endret = true;
      logg(`Lokal: historikk ${nokkel}: ${Object.keys(h[nokkel].kommuner).length} kommuner, ${Object.keys(h[nokkel].fylker).length} fylker`);
    } catch (e) { logg(`Lokal: historikk ${nokkel} feilet (${e.message.slice(0, 60)})`); }
  }
  if (endret) await writeFile(fil, JSON.stringify(h));
  return h;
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
    fylker[f.nr] = { navn: f.navn, fy: valgt?.partier, mandater: valgt?.mandater, sb: valgt?.sb, fm: valgt?.fm, st: st.fylker[f.nr]?.partier?.map(({ k, pst }) => ({ k, pst })), stFm: st.fylker[f.nr]?.fm, ordforer: o ? rensO(o) : undefined };
  }
  // Frammøte, fakta (senter, våpen, folketall, areal), tidligere valg, byråd/fylkesråd og portretter
  for (const [nr, x] of Object.entries(ko.kommuner)) { const ny = tilNytt(nr, x.navn); if (ny && kommuner[ny]) kommuner[ny].fm = x.fm; }
  for (const [nr, x] of Object.entries(st.kommuner)) { const ny = kommuner[nr] && likeNavn(kommuner[nr].navn, x.navn) ? nr : tilNytt(nr, x.navn); if (ny && kommuner[ny]) kommuner[ny].stFm = x.fm; }
  const fakta = await hentFakta(logg);
  const hist = await valghistorikk(data, logg);
  const raad = await hentRaad(logg);
  const rensF = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
  for (const [nr, k] of Object.entries(kommuner)) k.fakta = rensF({ ...(fakta.kommuner[nr] || {}), ...(fakta.ssb[nr] || {}) });
  for (const [nr, f] of Object.entries(fylker)) f.fakta = rensF({ ...(Object.entries(fakta.fylker).find(([n]) => likeNavn(n, f.navn))?.[1] || {}), ...(fakta.ssb[nr] || {}) });
  const tilHist = (x) => ({ p: x.p, fm: x.fm });
  for (const [nokkel, h] of Object.entries(hist)) {
    for (const [nr, x] of Object.entries(h.kommuner || {})) {
      const ny = kommuner[nr] && likeNavn(kommuner[nr].navn, x.navn) ? nr : tilNytt(nr, x.navn);
      if (ny && kommuner[ny] && x.p?.length) (kommuner[ny].hist ||= {})[nokkel] = tilHist(x);
    }
    for (const x of Object.values(h.fylker || {})) {
      const f = Object.values(fylker).find((y) => likeNavn(y.navn, x.navn));
      if (f && x.p?.length) (f.hist ||= {})[nokkel] = tilHist(x);
    }
  }
  for (const r of raad) { const e = (r.niva === 'kommuner' ? kommuner : fylker)[r.nr]; if (e) e.raad = { organ: r.organ, kilde: r.side, bareLeder: r.bareLeder, medlemmer: r.medlemmer }; }
  const titler = [];
  for (const e of [...Object.values(kommuner), ...Object.values(fylker)]) { titler.push(e.ordforer?.wiki, e.ordforer?.varaWiki); for (const m of e.raad?.medlemmer || []) titler.push(m.wiki); }
  const bilder = await wikiBilder(titler, logg);
  for (const e of [...Object.values(kommuner), ...Object.values(fylker)]) {
    if (e.ordforer?.wiki && bilder[e.ordforer.wiki]) e.ordforer.bilde = bilder[e.ordforer.wiki];
    if (e.ordforer?.varaWiki && bilder[e.ordforer.varaWiki]) e.ordforer.varaBilde = bilder[e.ordforer.varaWiki];
    for (const m of e.raad?.medlemmer || []) if (m.wiki && bilder[m.wiki]) m.bilde = bilder[m.wiki];
  }
  // Feilet Wikipedia denne gangen, beholdes byrådet og portrettene fra forrige kjøring
  let forrige = null;
  try { forrige = JSON.parse(await readFile(`${data}lokal.json`, 'utf8')); } catch { /* første kjøring */ }
  if (forrige) {
    let arvet = 0;
    for (const [niva, ny] of [['kommuner', kommuner], ['fylker', fylker]]) {
      for (const [nr, e] of Object.entries(ny)) {
        const g = forrige[niva]?.[nr];
        if (!g) continue;
        if (!e.raad && g.raad) { e.raad = g.raad; arvet++; }
        if (e.ordforer && g.ordforer) {
          if (!e.ordforer.wiki && g.ordforer.wiki && g.ordforer.navn === e.ordforer.navn) { e.ordforer.wiki = g.ordforer.wiki; }
          if (!e.ordforer.bilde && g.ordforer.bilde && g.ordforer.navn === e.ordforer.navn) { e.ordforer.bilde = g.ordforer.bilde; arvet++; }
          if (!e.ordforer.varaBilde && g.ordforer.varaBilde && g.ordforer.vara === e.ordforer.vara) e.ordforer.varaBilde = g.ordforer.varaBilde;
        }
      }
    }
    if (arvet) logg(`Lokal: ${arvet} byråd/portretter beholdt fra forrige kjøring`);
  }
  await vervFraNettsider({ kommuner, fylker, data, logg });
  const lokal = {
    oppdatert: new Date().toISOString(), land: { ko: ko.land, fy: fy.land, st: st.land, fm: { ko: ko.landFm, fy: fy.landFm, st: st.landFm } },
    landHist: Object.fromEntries(Object.entries(hist).map(([n, h]) => [n, { p: h.land, fm: h.landFm }])), ssbAar: fakta.ssbAar, kommuner, fylker,
  };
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
    const oslo = lokal.kommuner['0301'];
    Object.assign(lokal.fylker['03'], { fy: oslo.ko, mandater: oslo.mandater, bystyre: true, sb: lokal.fylker['03'].sb || oslo.sb, fm: lokal.fylker['03'].fm || oslo.fm, raad: oslo.raad, hist: { ...(oslo.hist || {}), ...(lokal.fylker['03'].hist || {}) } });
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
