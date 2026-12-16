// WA Public Affairs: selskapsuniverset (markedsregisteret). Henter virksomheter fra Enhetsregisteret ut fra
// næringskodene og størrelsesgrensene i config/pa/radar-sektorer.json, legger til selskapene som allerede finnes i
// WA Helse, WA Maritim og WA Kritisk infrastruktur, og henter regnskap fra Regnskapsregisteret.
//
// Bare offentlige foretaksopplysninger lagres (navn, orgnr, næringskode, ansatte, adresse-kommune, nettside,
// konserntilhørighet, regnskap). Telefonnummer, e-post og personopplysninger lagres ikke. Ledelsen hentes ved
// behov i selskapsprofilen. Å stå i registeret gjør ikke et selskap til prospekt.
//
//   node scripts/pa-selskaper.mjs [--maks=3000] [--regnskap-dager=30] [--bare-utvalg]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { hentLogo, domeneFra, gjettDomene } from './lib/selskaper.mjs';
import { hentSektorregistre } from './lib/sektorregistre.mjs';

const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=')[1] : process.argv.includes(`--${n}`) ? true : d; };
const MAKS = Number(arg('maks', 3400));
const REGNSKAP_DAGER = Number(arg('regnskap-dager', 30));
const BARE_UTVALG = !!arg('bare-utvalg', false);
const ROT = new URL('..', import.meta.url).pathname;
const FIL = ROT + 'data/pa/marked.json';
const BRREG = 'https://data.brreg.no';
const KURS = { NOK: 1, EUR: 11.6, USD: 10.6, SEK: 1.0, DKK: 1.55, GBP: 13.6, CHF: 12.4 };
// Offentlig forvaltning (departementer, direktorater, tilsyn, etater, kommuner, helseforetak) er ikke en del av
// markedsuniverset. Avgrensningen følger Brønnøysunds institusjonelle sektorkoder: 6100 statsforvaltningen og 6500
// kommuneforvaltningen tas ut, og næring 84 (offentlig administrasjon). Unntak: universiteter, høyskoler og
// forskningsinstitutter (næring 85.4 og 72), som er relevante oppdragsgivere selv når de er statlige.
// Offentlig eide kommersielle selskaper (Equinor, Norsk Tipping, Statkraft) har andre sektorkoder og beholdes.
const UTELAT_FORM = new Set(['KOMM', 'FYLK', 'KIRK', 'ESEK', 'BO', 'SAM', 'TVAM', 'PERS', 'ENK', 'ADOS', 'BBL']);
const UH = (kode) => /^(85\.4|72)/.test(kode || '');
const offentlig = (e) => {
  const kode = e.naeringskode1?.kode || '', inst = e.institusjonellSektorkode?.kode, form = e.organisasjonsform?.kode;
  if (UH(kode)) return false;
  if (kode.startsWith('84') || ['STAT', 'ORGL'].includes(form)) return true;
  if (['6100', '6500'].includes(inst)) return true;
  return /\b(R?HF|helseforetak)$/i.test(e.navn || '');
};
const FYLKE = { '03': 'Oslo', 11: 'Rogaland', 15: 'Møre og Romsdal', 18: 'Nordland', 31: 'Østfold', 32: 'Akershus', 33: 'Buskerud', 34: 'Innlandet', 39: 'Vestfold', 40: 'Telemark', 42: 'Agder', 46: 'Vestland', 50: 'Trøndelag', 55: 'Troms', 56: 'Finnmark', 21: 'Svalbard' };

const logg = (...x) => console.log(...x);
const vent = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(url, forsok = 4) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(40000), headers: { Accept: 'application/json' } });
      if (res.status === 404) return null;
      if (res.status === 500) {
        // Regnskapsregisteret svarer 500 for oppstillingsplaner API-et ikke støtter (bank, forsikring, ideell). Det er varig.
        const t = await res.text(); const m = t.match(/oppstillingsplan som ikke er st.ttet \((\w+)\)/);
        if (m) throw Object.assign(new Error(`ikke støttet: ${m[1]}`), { ustottet: m[1] });
        if (i < forsok) { await vent(1500 * (i + 1)); continue; }
      }
      if ((res.status === 429 || res.status > 500) && i < forsok) { await vent(1500 * (i + 1)); continue; }
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.json();
    } catch (e) { if (e.ustottet || i >= forsok) throw e; await vent(1500 * (i + 1)); }
  }
}
async function parallell(liste, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < liste.length) { const x = liste[i++]; await f(x); } })); }
const lesJson = async (f, d) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : d);

const cfg = await lesJson(ROT + 'config/pa/radar-sektorer.json', { sektorer: [], hovedsektorer: [] });
const under = cfg.sektorer.filter((s) => s.nace?.length);
const hovedFor = Object.fromEntries(cfg.hovedsektorer.flatMap((h) => h.under.map((u) => [u, h.id])));
// Virksomheter rådgiverne har bedt om å ha med (små, men regulatorisk eksponerte), config/pa/univers-tillegg.json.
// De tas med også når organisasjonsformen ellers utelates (BBL, statsforetak), fordi de er kontrollert enkeltvis.
const tilleggListe = (await lesJson(ROT + 'config/pa/univers-tillegg.json', { orgnr: [] })).orgnr;
const tillegg = tilleggListe.map((x) => String(x.orgnr || x));
const TILLEGG = new Set(tillegg);
// Offentlige sektorregistre (Nkoms datasenteroperatører m.fl., scripts/lib/sektorregistre.mjs): virksomhetene tas
// alltid med, får registreringen som dokumentert regulatorisk eksponering og plasseres i registerets undersektor
const sr = await hentSektorregistre(ROT + 'data/pa/sektorregistre.json');
for (const l of sr.logg) logg(l);
const srPer = new Map();
for (const r of Object.values(sr.data)) for (const x of r.enheter) {
  srPer.set(x.orgnr, [...(srPer.get(x.orgnr) || []), { register: r.navn, under: r.under, alltidMed: r.alltidMed !== false, tekst: `${r.tekst || r.navn}${x.merknad ? ` (${x.merknad})` : ''}` }]);
  if (r.alltidMed !== false) TILLEGG.add(x.orgnr);
}
// Næringskoder som ikke sier hva virksomheten driver med; der får registerets undersektor forrang
const GENERELL_NACE = /^(62|63\.1|68|70|74|35\.3|82|64\.2)/;
// Undersektorene sorteres med det mest presise næringskodetreffet først; den første er virksomhetens primære
const treffUnder = (kode, inst) => under
  .map((s) => ({ id: s.id, l: Math.max(-1, ...s.nace.filter((p) => kode?.startsWith(p)).map((p) => p.length), inst && s.instsektor?.includes(inst) ? 0 : -1) }))
  .filter((x) => x.l >= 0).sort((a, b) => b.l - a.l).map((x) => x.id);

// ── 1. Utvalg fra Enhetsregisteret ──────────────────────────────────────────
const kandidater = new Map();
const legg = (e, kilde) => {
  // Norges Bank (sentralbanken) er en myndighet, ikke et marked
  if (!e?.organisasjonsnummer || (!TILLEGG.has(e.organisasjonsnummer) && (UTELAT_FORM.has(e.organisasjonsform?.kode) || offentlig(e))) || e.institusjonellSektorkode?.kode === '3100' || e.konkurs || e.underAvvikling || e.underTvangsavviklingEllerTvangsopplosning || e.slettedato) return;
  const kode = e.naeringskode1?.kode;
  const u = treffUnder(kode, e.institusjonellSektorkode?.kode);
  const før = kandidater.get(e.organisasjonsnummer);
  if (før) { før.kilder.add(kilde); return; }
  kandidater.set(e.organisasjonsnummer, { e, under: u, kilder: new Set([kilde]) });
};
// Én spørring per tosifret næringskode og laveste grense i den koden; finere koder filtreres her
const sporringer = new Map();
for (const s of under) for (const p of s.nace) { const k = p.slice(0, 2); sporringer.set(k, Math.min(sporringer.get(k) ?? 1e9, s.minAnsatte || 0)); }
// Brønnøysund gir høyst 10 000 treff per søk (10 sider à 1000). Har en næringskode flere, deles søket i intervaller
// av antall ansatte til hvert intervall er under grensen, så også de minste virksomhetene over grensen kommer med.
const MAKS_TREFF = 10000;
async function sokIntervall(kode, fra, til, behandle) {
  const url = (side) => `${BRREG}/enhetsregisteret/api/enheter?naeringskode=${kode}&fraAntallAnsatte=${fra}${til != null ? `&tilAntallAnsatte=${til}` : ''}&size=1000&page=${side}&sort=antallAnsatte,desc`;
  const forste = await json(url(0));
  const totalt = forste?.page?.totalElements || 0;
  if (totalt > MAKS_TREFF && (til == null || til > fra)) {
    // Del ved et punkt der det store intervallet er smalt: de små virksomhetene er flest
    const midt = til == null ? Math.max(fra, Math.min(fra * 4, fra + 200)) : Math.floor((fra + til) / 2);
    const a = await sokIntervall(kode, fra, midt, behandle);
    const b = await sokIntervall(kode, midt + 1, til, behandle);
    return { totalt: a.totalt + b.totalt, avkortet: a.avkortet + b.avkortet };
  }
  let d = forste;
  for (let side = 0; ; ) {
    const liste = d?._embedded?.enheter || [];
    for (const e of liste) behandle(e);
    side++;
    if (!liste.length || side >= (d?.page?.totalPages || 0) || side >= MAKS_TREFF / 1000) break;
    await vent(150);
    d = await json(url(side));
  }
  return { totalt, avkortet: Math.max(0, totalt - MAKS_TREFF) };
}
for (const [kode, min0] of sporringer) {
  const min = Math.max(5, min0); // Brønnøysund tillater ikke søk på 1–4 ansatte (personvern)
  let beholdt = 0;
  const { totalt, avkortet } = await sokIntervall(kode, min, null, (e) => {
    if (!e.naeringskode1?.kode?.startsWith(kode)) return;
    // Grensen gjelder undersektoren selskapet hører til
    const u = treffUnder(e.naeringskode1.kode, e.institusjonellSektorkode?.kode);
    const grense = Math.min(...u.map((id) => under.find((s) => s.id === id).minAnsatte ?? 0));
    if (!u.length || (e.antallAnsatte ?? 0) < grense) return;
    legg(e, 'nace'); beholdt++;
  });
  logg(`NACE ${kode} (minst ${min} ansatte): ${totalt} i registeret, ${beholdt} beholdt${avkortet ? `, ADVARSEL: ${avkortet} utenfor søkegrensen` : ''}`);
  await vent(150);
}
// Banker og forsikring etter institusjonell sektor uansett størrelse (sparebanker med få ansatte er også relevante)
for (const inst of [...new Set(under.flatMap((s) => s.instsektor || []))]) {
  const d = await json(`${BRREG}/enhetsregisteret/api/enheter?institusjonellSektorkode=${inst}&size=1000&sort=antallAnsatte,desc`).catch(() => null);
  const liste = d?._embedded?.enheter || [];
  // Banker tas med uansett størrelse; øvrige finansforetak (pensjonskasser, forsikring) bare med minst 5 ansatte
  for (const e of liste) if (inst === '3200' || (e.antallAnsatte ?? 0) >= 5) legg(e, inst === '3200' ? 'bank' : 'instsektor');
  logg(`Institusjonell sektor ${inst}: ${liste.length}`);
}

// Selskaper som allerede er i de andre dashbordene beholdes alltid
const andre = new Map();
const helse = await lesJson(ROT + 'data/marked.json', { selskaper: [] });
for (const s of helse.selskaper || []) if (s.orgnr) andre.set(s.orgnr, [...(andre.get(s.orgnr) || []), 'WA Helse']);
for (const sek of ['maritim', 'kritisk']) {
  const c = await lesJson(`${ROT}config/${sek}/selskaper.json`, { selskaper: [] });
  for (const s of c.selskaper || []) if (s.orgnr) andre.set(s.orgnr, [...(andre.get(s.orgnr) || []), sek === 'maritim' ? 'WA Maritim' : 'WA Kritisk infrastruktur']);
}
// Selskaper radaren nevner ved navn i myndighetenes dokumenter
const nevnt = new Set();
try { for (const l of (await readFile(ROT + 'data/pa/radar/dokumenter.json', 'utf8')).split('\n')) { const m = l.match(/"orgnr":"(\d{9})"/g); if (m) for (const x of m) nevnt.add(x.slice(9, 18)); } } catch { /* ok */ }
// Sektor satt av rådgiverne legges først (næringskoden sier ikke alltid hva virksomheten driver med)
const tilleggSektor = new Map(tilleggListe.filter((x) => x.sektor).map((x) => [String(x.orgnr), x.sektor]));
for (const o of tillegg) andre.set(o, [...(andre.get(o) || []), 'Lagt til i markedsregisteret']);
for (const [o, l] of srPer) { const m = l.filter((x) => x.alltidMed); if (m.length) andre.set(o, [...new Set([...(andre.get(o) || []), ...m.map((x) => x.register)])]); }
// Virksomheter som allerede er i registeret, hentes enkeltvis når søket per næringskode ikke fant dem (søket gir
// høyst 10 000 treff per kode, og rekkefølgen ved like mange ansatte varierer). De beholdes hvis de fortsatt er aktive
// og oppfyller størrelsesgrensen.
const gammel = await lesJson(FIL, { selskaper: [] });
const tidligere = new Set((gammel.selskaper || []).map((s) => s.orgnr));
const underGrense = [];
const mangler = [...new Set([...andre.keys(), ...nevnt, ...tidligere])].filter((o) => !kandidater.has(o));
await parallell(mangler, 6, async (o) => {
  const e = await json(`${BRREG}/enhetsregisteret/api/enheter/${o}`).catch(() => null);
  if (!e) return;
  if (andre.has(o) || nevnt.has(o)) { legg(e, andre.has(o) ? 'register' : 'radar'); return; }
  // Virksomheter som allerede er i registeret, fjernes aldri i stillhet. Er de fortsatt aktive, beholdes de selv om
  // antall ansatte har falt under størrelsesgrensen. Slettede, konkursrammede og avviklede virksomheter faller ut i legg().
  const u = treffUnder(e.naeringskode1?.kode, e.institusjonellSektorkode?.kode);
  const grense = u.length ? Math.min(...u.map((id) => under.find((x) => x.id === id).minAnsatte ?? 0)) : Infinity;
  if ((e.antallAnsatte ?? 0) < grense) underGrense.push(`${e.navn} (${o})`);
  legg(e, 'tidligere');
});
if (underGrense.length) logg(`Beholdt under størrelsesgrensen: ${underGrense.length} (${underGrense.slice(0, 10).join(', ')})`);
for (const [o, x] of kandidater) { if (andre.has(o)) x.kilder.add('register'); if (nevnt.has(o)) x.kilder.add('radar'); }
logg(`Kandidater: ${kandidater.size} (${mangler.length} hentet fra andre registre og radaren)`);

// ── 2. Avgrensning: alltid med fra registre/radar og organisasjoner; ellers de største per undersektor ──
// Virksomheter som allerede er i registeret og fortsatt oppfyller kravene, beholder plassen. Nye virksomheter får bare
// ledige plasser, slik at kuraterte og eksisterende virksomheter aldri fortrenges når registeret utvides.
const alltid = [...kandidater.values()].filter((x) => x.kilder.has('register') || x.kilder.has('radar') || x.kilder.has('bank') || tidligere.has(x.e.organisasjonsnummer));
const rest = [...kandidater.values()].filter((x) => !alltid.includes(x));
const plass = Math.max(0, MAKS - alltid.length);
let valgt = rest;
if (rest.length > plass) {
  // Fordel plassene på undersektorene etter kvadratroten av utvalget, slik at små, politisk eksponerte
  // undersektorer (fintech, havn, forsvar) ikke drukner i de store (handel, utdanning)
  const per = new Map();
  for (const x of rest) for (const u of x.under.slice(0, 1)) per.set(u, [...(per.get(u) || []), x]);
  const sum = [...per.values()].reduce((a, l) => a + Math.sqrt(l.length), 0);
  valgt = [];
  for (const [u, l] of per) {
    const n = Math.round((Math.sqrt(l.length) / sum) * plass);
    valgt.push(...l.sort((a, b) => (b.e.antallAnsatte || 0) - (a.e.antallAnsatte || 0)).slice(0, n));
  }
  valgt = valgt.sort((a, b) => (b.e.antallAnsatte || 0) - (a.e.antallAnsatte || 0)).slice(0, plass);
}
const utvalg = [...alltid, ...valgt];
const telling = {};
for (const x of utvalg) for (const u of x.under) telling[u] = (telling[u] || 0) + 1;
logg(`Utvalg: ${utvalg.length} virksomheter`, JSON.stringify(telling));
if (BARE_UTVALG) process.exit(0);

// ── 3. Regnskap (Regnskapsregisteret). Hentes på nytt etter REGNSKAP_DAGER dager ─────
const cache = new Map((gammel.selskaper || []).map((s) => [s.orgnr, s]));
const grense = new Date(Date.now() - REGNSKAP_DAGER * 864e5).toISOString();
const lesRegnskap = (r) => {
  const res = r.resultatregnskapResultat || {}; const drift = res.driftsresultat || {};
  return { aar: Number(r.regnskapsperiode?.tilDato?.slice(0, 4)), valuta: r.valuta || 'NOK', type: r.regnskapstype === 'KONSERN' ? 'konsern' : 'selskap',
    omsetning: drift.driftsinntekter?.sumDriftsinntekter ?? null, driftsresultat: drift.driftsresultat ?? null, resultat: res.aarsresultat ?? null };
};
// Logoer som allerede finnes: egen fil per orgnr, ellers samme selskap i WA Helse, Maritim eller Kritisk infrastruktur
const andreLogoer = new Map();
for (const f of ['data/marked.json', 'data/maritim/marked.json', 'data/kritisk/marked.json']) {
  const d = await lesJson(ROT + f, { selskaper: [] });
  for (const x of d.selskaper || []) if (x.orgnr && x.logo && existsSync(`${ROT}public${x.logo}`)) andreLogoer.set(String(x.orgnr), x.logo);
}
const finnLogo = (o) => ['svg', 'png', 'ico', 'webp', 'jpg'].map((x) => `/logo/${o}.${x}`).find((f) => existsSync(`${ROT}public${f}`)) || andreLogoer.get(o);
let hentet = 0, feil = 0, ustottet = 0, lisensHentet = 0;
const ut = [];
await parallell(utvalg, 6, async ({ e, under: u, kilder }) => {
  // Reserve: virksomheter fra de andre dashbordene uten treff på næringskoden (se «reserve» i radar-sektorer.json)
  if (!u.length) { const r = cfg.reserve; const kode = e.naeringskode1?.kode || ''; const p = r && Object.keys(r.nace).filter((k) => kode.startsWith(k)).sort((x, y) => y.length - x.length)[0]; const ru = r?.orgnr[e.organisasjonsnummer] || (p && r.nace[p]); if (ru) u = [ru]; }
  const o = e.organisasjonsnummer;
  const ts = tilleggSektor.get(o); if (ts) u = [ts, ...u.filter((x) => x !== ts)];
  for (const r of srPer.get(o) || []) {
    if (!r.under || u.includes(r.under)) continue;
    u = !ts && (!u.length || GENERELL_NACE.test(e.naeringskode1?.kode || '')) ? [r.under, ...u] : [...u, r.under];
  }
  const før = cache.get(o);
  let regnskap = før?.regnskap, konsernRegnskap = før?.konsernRegnskap, regnskapHentet = før?.regnskapHentet, regnskapUstottet = før?.regnskapUstottet;
  if (!regnskapHentet || regnskapHentet < grense) {
    try {
      const r = await json(`${BRREG}/regnskapsregisteret/regnskap/${o}`);
      const alle = (r || []).map(lesRegnskap).filter((y) => y.aar);
      const slå = (gml, nye) => [...new Map([...(gml || []), ...nye].map((y) => [y.aar, y])).values()].sort((a, b) => b.aar - a.aar).slice(0, 5).map(({ type: _t, ...y }) => y);
      regnskap = slå(før?.regnskap, alle.filter((y) => y.type === 'selskap'));
      konsernRegnskap = slå(før?.konsernRegnskap, alle.filter((y) => y.type === 'konsern'));
      if (!konsernRegnskap.length) konsernRegnskap = undefined;
      regnskapHentet = new Date().toISOString(); hentet++; regnskapUstottet = undefined;
    } catch (e) {
      if (e.ustottet) { regnskapUstottet = e.ustottet; regnskapHentet = new Date().toISOString(); ustottet++; } else feil++;
    }
  }
  // Konsesjoner og registreringer hos Finanstilsynet (finansforetak og tilleggene). Grunnlag for eksponeringsprofilen.
  let lisenser = før?.lisenser, lisenserHentet = før?.lisenserHentet;
  const hovedTmp = u.map((x) => hovedFor[x]);
  if ((hovedTmp.includes('finans') || tillegg.includes(o)) && (!lisenserHentet || lisenserHentet < grense)) {
    try {
      const sok = await json(`https://api.finanstilsynet.no/registry/v2/legal-entities/search?query=${o}&pageSize=5`);
      const ids = (sok?.legalEntities || []).filter((x) => x.organisationNumber === o).map((x) => x.legalEntityId);
      const d = ids.length ? await json(`https://api.finanstilsynet.no/registry/v2/legal-entities?ids=${ids.join(',')}`) : null;
      lisenser = [...new Set((d?.legalEntities || []).flatMap((x) => (x.licences || []).filter((l) => !l.serviceProviderType || l.serviceProviderType === 'Licensee' || l.serviceProviderType === 'Licensed').map((l) => l.licenceType?.name?.norwegian)).filter(Boolean))].slice(0, 12);
      if (!lisenser.length) lisenser = undefined;
      lisenserHentet = new Date().toISOString(); lisensHentet++;
    } catch { /* prøves igjen neste gang */ }
  }
  const siste = regnskap?.[0];
  const kommunenr = e.forretningsadresse?.kommunenummer || e.beliggenhetsadresse?.kommunenummer;
  const hoved = [...new Set(u.map((x) => hovedFor[x]).filter(Boolean))];
  ut.push({
    orgnr: o, navn: e.navn, form: e.organisasjonsform?.kode, nace: e.naeringskode1?.kode, naceTekst: e.naeringskode1?.beskrivelse,
    nace2: e.naeringskode2?.kode, instsektor: e.institusjonellSektorkode?.kode, ansatte: e.antallAnsatte ?? null,
    kommune: e.forretningsadresse?.kommune || e.beliggenhetsadresse?.kommune, fylke: kommunenr ? FYLKE[kommunenr.slice(0, 2)] : undefined,
    hjemmeside: e.hjemmeside, stiftet: e.stiftelsesdato, konsern: e.erIKonsern || undefined,
    formaal: (e.vedtektsfestetFormaal || e.aktivitet || []).join(' ').replace(/\s+/g, ' ').trim().slice(0, 400) || undefined,
    under: u, hoved, registre: [...new Set([...(andre.get(o) || []), ...(kilder.has('radar') ? ['Nevnt i myndighetsdokumenter'] : [])])],
    regnskap, konsernRegnskap, regnskapHentet, regnskapUstottet, lisenser, lisenserHentet,
    sektorregistre: srPer.get(o)?.map((x) => x.tekst),
    omsetningNok: siste?.omsetning != null ? Math.round(siste.omsetning * (KURS[siste.valuta] || 1)) : null,
    logo: finnLogo(o), logoForsok: før?.logoForsok, logoV: før?.logoV, logoDomene: før?.logoDomene,
  });
});
// ---------- Logoer ----------
// Fra selskapets eget nettsted (største ikon: apple-touch-icon eller favicon), lagret som public/logo/<orgnr>.<ext>.
// Samme nettdomene deler logo. Et forsøk som ikke ga logo prøves igjen etter 60 dager. Tidsbudsjett per kjøring,
// slik at jobben blir ferdig; resten hentes neste gang.
{
  const LOGO_MIN = Number(arg('logo-minutter', 25));
  const stopp = Date.now() + LOGO_MIN * 60_000;
  const igjen = new Date(Date.now() - 60 * 864e5).toISOString();
  const perDomene = new Map();
  for (const x of ut) { const d = domeneFra(x.hjemmeside); if (d && x.logo) perDomene.set(d, x.logo); }
  for (const x of ut) { const d = domeneFra(x.hjemmeside); if (!x.logo && d && perDomene.has(d)) x.logo = perDomene.get(d); }
  // Versjon 2 av logohentingen prøver flere faste ikonstier, og finner domenet ut fra navnet når nettside mangler.
  // Forsøk gjort med en eldre versjon prøves på nytt med en gang.
  const LOGO_V = 2;
  const dom = (x) => domeneFra(x.hjemmeside) || x.logoDomene;
  const kø = ut.filter((x) => !x.logo && (!x.logoForsok || x.logoForsok < igjen || (x.logoV || 1) < LOGO_V))
    .sort((a, b) => Number(!!b.hjemmeside) - Number(!!a.hjemmeside) || (b.omsetningNok ?? -1) - (a.omsetningNok ?? -1));
  let nye = 0, forsøkt = 0, gjettet = 0;
  await parallell(kø, 8, async (x) => {
    if (Date.now() > stopp) return;
    let d = dom(x);
    if (!d) { d = await gjettDomene(x.navn).catch(() => null); if (d) { x.logoDomene = d; gjettet++; } }
    if (!d) { x.logoForsok = new Date().toISOString(); x.logoV = LOGO_V; return; }
    if (perDomene.has(d)) { x.logo = perDomene.get(d); return; }
    forsøkt++;
    const l = await hentLogo({ nokkel: x.orgnr, navn: x.navn, domene: d }, `${ROT}public/logo`, null).catch(() => null);
    if (l) { x.logo = l; perDomene.set(d, l); nye++; delete x.logoForsok; delete x.logoV; } else { x.logoForsok = new Date().toISOString(); x.logoV = LOGO_V; }
  });
  logg(`Logoer: ${nye} nye av ${forsøkt} forsøkt, ${gjettet} domener funnet fra navnet (${kø.length} i kø), ${ut.filter((x) => x.logo).length} av ${ut.length} har logo`);
}
ut.sort((a, b) => (b.omsetningNok ?? -1) - (a.omsetningNok ?? -1) || (b.ansatte ?? 0) - (a.ansatte ?? 0));
await mkdir(ROT + 'data/pa', { recursive: true });
// Én virksomhet per linje holder endringene i git små
const kjoring = { regnskapHentet: hentet, regnskapFeil: feil, regnskapUstottet: ustottet, medRegnskap: ut.filter((s) => s.regnskap?.length).length, virksomheter: ut.length };
await writeFile(FIL, `{"oppdatert":${JSON.stringify(new Date().toISOString())},"kjoring":${JSON.stringify(kjoring)},"selskaper":[\n${ut.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`);
logg(`Ferdig: ${ut.length} virksomheter, regnskap hentet for ${hentet} (${feil} feil, ${ustottet} med oppstilling Brreg ikke leverer), konsesjoner hentet for ${lisensHentet}, ${ut.filter((s) => s.regnskap?.length).length} med regnskap`);
