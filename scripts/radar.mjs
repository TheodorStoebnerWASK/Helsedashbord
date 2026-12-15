#!/usr/bin/env node
// Politisk radar for WA Public Affairs: henter nye og endrede dokumenter, analyserer fulltekst,
// finner politiske signaler og skriver dem til data/pa/radar/. Kjøres i GitHub Actions etter dataoppdateringen.
//   node scripts/radar.mjs                    vanlig kjøring (nye og endrede dokumenter)
//   node scripts/radar.mjs --pa-nytt=<id>     analyser ett dokument på nytt (eller --pa-nytt=feilet / --pa-nytt=alle-regler)
//   node scripts/radar.mjs --maks=40 --minutter=10 --kun=kudos,stortinget
// Ingenting her bruker kundedata: selskapskoblingen gjøres på serveren mot de private profilene.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { kudosListe, innstillinger, skriftligeSvar, representantforslag, horinger, einnsyn, horingsfristFraEinnsyn } from './lib/radar/kilder.mjs';
import { finnSignaler, prioriter, merkGjentakelser, kjerne, DIMENSJONER, BRANSJER, finnMilepael, finnHoringsfrist } from './lib/radar/signaler.mjs';
import { kortHash, pdfTilTekst } from './lib/radar/tekst.mjs';
import { nevnteSelskaper, selskaperISignal } from './lib/radar/selskapsnavn.mjs';
import { eksternPart } from './lib/radar/ekstern.mjs';
import { EKSTERNT, hent, vent } from './lib/radar/kilder.mjs';
import { prosesshistorikk } from './lib/radar/prosess.mjs';

const ROT = new URL('..', import.meta.url).pathname;
const MAPPE = ROT + 'data/pa/radar/';
const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const CFG = JSON.parse(await readFile(ROT + 'config/pa/radar.json', 'utf8'));
const MAKS = +arg('maks', CFG.maksDokumenterPerKjoring);
const MINUTTER = +arg('minutter', CFG.maksMinutter);
const KUN = arg('kun', '') ? new Set(arg('kun', '').split(',')) : null;
const PA_NYTT = arg('pa-nytt', '');
const start = Date.now();
const loggLinjer = [];
const logg = (...a) => { const l = a.join(' '); loggLinjer.push(l); console.log(l); };
const lesJson = async (f, d) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : d);
const iso = () => new Date().toISOString();

await mkdir(MAPPE + 'signaler', { recursive: true });
/** dokumentregister: id → { kilde, dokType, tittel, dato, url, avsender, versjon, versjonNr, hash, status, grunn, forsok, sistForsok, analysert, sider, avsnitt, signaler, fjernet } */
const dokumenter = await lesJson(MAPPE + 'dokumenter.json', {});
const kilder = await lesJson(MAPPE + 'kilder.json', {});
const kjøringer = await lesJson(MAPPE + 'logg.json', []);

// Alle lagrede signaler (delt per måned for å holde endringene i git små)
const signaler = new Map();
let fjernetEksterne = 0;
for (const f of existsSync(MAPPE + 'signaler') ? await readdir(MAPPE + 'signaler') : []) {
  if (!f.endsWith('.json')) continue;
  for (const s of JSON.parse(await readFile(MAPPE + 'signaler/' + f, 'utf8'))) {
    // Bare myndighetenes egne signaler: eldre signaler som gjengir høringsinstanser eller eksterne parter fjernes
    if (s.type === 'innspill' || eksternPart(s.utdrag) || (s.kilde === 'einnsyn' && EKSTERNT.test(s.utdrag))) { fjernetEksterne++; continue; }
    signaler.set(s.id, s);
  }
}
const perDok = new Map();
for (const s of signaler.values()) { if (!perDok.has(s.dok)) perDok.set(s.dok, []); perDok.get(s.dok).push(s.id); }
logg(`Radar: ${Object.keys(dokumenter).length} dokumenter og ${signaler.size} signaler fra før${fjernetEksterne ? ` (${fjernetEksterne} signaler fra eksterne parter fjernet)` : ''}`);

// ── 1. Kandidater fra hver kilde ─────────────────────────────────────────────
const dash = await lesJson(ROT + 'data/pa/dashboard.json', { elementer: [] });
const arkiv = await lesJson(ROT + 'data/pa/regjeringen-arkiv.json', {});
const etater = await lesJson(ROT + 'config/pa/etater.json', { etater: [] });
const depNavn = Object.fromEntries(etater.etater.filter((e) => e.rss).map((e) => [e.rss, e.navn.replace(/\s*\(.*\)\s*/, '').trim()]));
const kjent = (id, v) => dokumenter[id]?.versjon === v && dokumenter[id]?.status === 'analysert';
const enheter = new Map(Object.entries(kilder._einnsynEnheter || {}));

const KILDER = [
  { id: 'kudos', navn: 'KUDOS (DFØ): proposisjoner, meldinger, NOU, tildelingsbrev, utredninger', frekvens: 'To ganger daglig', fulltekst: 'Ja (PDF)', hent: () => kudosListe({ fraAar: CFG.kudosFraAar, kjent, logg }) },
  { id: 'stortinget', navn: 'Stortinget: innstillinger med komitémerknader og tilråding', frekvens: 'To ganger daglig', fulltekst: 'Ja (XML)', hent: () => innstillinger({ sesjoner: CFG.sesjoner, logg }) },
  { id: 'svar', navn: 'Stortinget: skriftlige spørsmål og statsrådenes svar', frekvens: 'To ganger daglig', fulltekst: 'Ja (svarteksten)', hent: async () => skriftligeSvar(dash.elementer) },
  { id: 'dok8', navn: 'Stortinget: representantforslag (Dokument 8)', frekvens: 'To ganger daglig', fulltekst: 'Ja (nettsiden)', hent: async () => representantforslag(dash.elementer) },
  { id: 'horing', navn: 'Regjeringen: høringer (RSS, høringsnotat fra eInnsyn)', frekvens: 'To ganger daglig', fulltekst: 'Delvis: høringsnotatet hentes fra eInnsyn der en høringsinstans har publisert det (nytt forsøk hver uke). regjeringen.no stenger for automatisk henting', hent: async () => horinger(arkiv, depNavn, { dokumenter, logg }) },
  { id: 'einnsyn', navn: 'eInnsyn: departementenes journalposter (tidlige signaler)', frekvens: 'To ganger daglig', fulltekst: 'Nei, bare offentlig tittel', hent: () => einnsyn({ sokeord: CFG.einnsynSokeord, dager: CFG.einnsynDager, enheter, logg }) },
];
const kandidater = [];
for (const k of KILDER) {
  if (KUN && !KUN.has(k.id)) continue;
  const reg = (kilder[k.id] ||= { id: k.id });
  Object.assign(reg, { navn: k.navn, frekvens: k.frekvens, fulltekst: k.fulltekst });
  try {
    const liste = await k.hent();
    reg.sistForsok = iso(); reg.sistOk = iso(); reg.funnet = liste.length; reg.feil = undefined;
    kandidater.push(...liste);
    logg(`${k.id}: ${liste.length} dokumenter i kilden`);
  } catch (e) { reg.sistForsok = iso(); reg.feil = String(e.message || e).slice(0, 200); logg(`${k.id}: FEIL ${reg.feil}`); }
}
kilder._einnsynEnheter = Object.fromEntries(enheter);
// Kilder som er kartlagt, men ikke tatt i bruk (vises i kilderegisteret så det er tydelig hva som mangler)
kilder.finanstilsynet ||= {};
Object.assign(kilder.finanstilsynet, { id: 'finanstilsynet', navn: 'Finanstilsynets virksomhetsregister (konsesjoner)', frekvens: 'Ved oppslag i selskapsprofilen', fulltekst: 'Ikke aktuelt (registerdata)', merknad: 'Brukes til å berike selskapsprofilene med konsesjoner, ikke til signaler.' });
kilder.brreg ||= {};
Object.assign(kilder.brreg, { id: 'brreg', navn: 'Enhetsregisteret (data.brreg.no)', frekvens: 'Ved oppslag i selskapsprofilen', fulltekst: 'Ikke aktuelt (registerdata)', merknad: 'Næringskode, formål og organisasjonsform til selskapsprofilene.' });
kilder.ikkeTilgjengelig = {
  id: 'ikkeTilgjengelig', navn: 'Kartlagt, men ikke tilgjengelig for automatisk henting',
  merknad: 'regjeringen.no (høringsnotater, høringssvar, dokumentsider) svarer 403 på automatiske forespørsler og hentes ikke. Høringsnotatene hentes i stedet fra eInnsyn der en høringsinstans har publisert høringsbrevet med vedlegg. Proposisjoner, meldinger og NOU-er fås i stedet fra KUDOS. Direktoratenes egne nettsider har ikke felles åpent API; deres rapporter og veiledere kommer via KUDOS der de er registrert. EU/EØS-regulering (EUR-Lex) er ikke koblet på ennå. data.norge.no er en katalog over datasett, ikke en dokumentkilde.',
};

// ── 2. Kø: nye, endrede og tidligere feilede dokumenter ─────────────────────
const nå = Date.now();
function skalBehandles(k) {
  const d = dokumenter[k.id];
  if (PA_NYTT === k.id || PA_NYTT === 'alle-regler' || (PA_NYTT === 'feilet' && d?.status === 'feilet')) return true;
  if (!d) return true;
  if (d.status === 'analysert' && d.versjon === k.versjon) return false;
  if (d.status === 'analysert' && d.versjon !== k.versjon) return true; // ny versjon
  if (d.status === 'venter') return nå - new Date(d.sistForsok || 0) > 10 * 36e5 && nå - new Date(k.dato) < 60 * 864e5;
  if (d.status === 'feilet') return (d.forsok || 0) < 4 && nå - new Date(d.sistForsok || 0) > 11 * 36e5;
  return true;
}
const kø = kandidater.filter(skalBehandles).sort((a, b) => (a.rang - b.rang) || String(b.dato).localeCompare(String(a.dato)));
logg(`Kø: ${kø.length} dokumenter (behandler inntil ${MAKS} på ${MINUTTER} min)`);

// Indeks for gjentakelser: ord → signal-id
const indeks = new Map();
const leggIIndeks = (s) => { for (const w of s.k || []) { let l = indeks.get(w); if (!l) indeks.set(w, (l = [])); l.push(s.id); } };
for (const s of signaler.values()) leggIIndeks(s);
const tidligereFor = (s) => {
  const tell = new Map();
  for (const w of s.k) for (const id of indeks.get(w) || []) tell.set(id, (tell.get(id) || 0) + 1);
  return [...tell].filter(([, n]) => n >= 3).map(([id]) => signaler.get(id)).filter(Boolean);
};

/** Ett signal for dokumenter der bare tittelen er kjent (høringer, journalposter). */
function metaSignal(k, avsnitt) {
  const tekst = avsnitt.map((a) => a.tekst).join(' ');
  const l = tekst.toLowerCase();
  return [{
    id: kortHash(`${k.id}|meta`), dok: k.id, sted: { avsnitt: 1, kapittel: avsnitt[0]?.kapittel }, utdrag: k.tittel, kontekst: k.ingress && k.ingress !== k.tittel ? k.ingress.slice(0, 600) : undefined,
    tittel: k.tittel.slice(0, 140), regel: k.kilde, handling: k.kilde === 'horing' ? 'sendt på høring' : 'journalført', type: k.kilde === 'horing' ? 'horing' : 'tidlig',
    avsender: k.kilde === 'horing' ? 'Regjeringen (høringsforslag)' : 'Forvaltningen (journalpost)',
    endring: k.ingress?.slice(0, 240), retning: [], dimensjoner: DIMENSJONER.filter(([, , rx]) => rx.test(l)).map(([id]) => id),
    bransjer: BRANSJER.filter(([, , , rx]) => rx.test(tekst)).map(([id]) => id), milepael: finnMilepael(tekst), k: kjerne(tekst), metadata: true,
  }];
}

// ── 3. Analyse ───────────────────────────────────────────────────────────────
const nyeSignaler = [];
let behandlet = 0, feilet = 0, venter = 0;
let påbegynt = 0, stoppet = false;
const PARALLELT = +arg('parallelt', 4);
async function behandle(k) {
  const før = dokumenter[k.id];
  const reg = { kilde: k.kilde, dokType: k.dokType, tittel: k.tittel, dato: k.dato, url: k.url, avsender: k.avsender, avsenderType: k.avsenderType, versjon: k.versjon, fulltekst: k.fulltekst, sistForsok: iso(), ingress: k.ingress?.slice(0, 600) };
  try {
    const r = await k.hent();
    if (r.avsender) reg.avsender = r.avsender;
    if (r.ingress) reg.ingress = r.ingress.slice(0, 600);
    // Høringsfristen hentes fra selve høringsbrevet eller høringsnotatet (aldri fra en ikrafttredelse)
    if (k.kilde === 'horing' && r.fulltekst) { const f = finnHoringsfrist(r.avsnitt.map((a) => a.tekst).join(' '), k.dato); reg.horingsfrist = f || null; }
    else if (før?.horingsfrist !== undefined) reg.horingsfrist = før.horingsfrist;
    // Samme innhold som før (f.eks. ny metadata, men lik PDF): ingen ny analyse
    if (før?.hash === r.hash && før.status === 'analysert' && PA_NYTT !== k.id && PA_NYTT !== 'alle-regler') {
      dokumenter[k.id] = { ...før, ...reg, status: 'analysert', versjon: k.versjon };
      behandlet++; return;
    }
    // Kilder som kan finne fulltekst underveis (høringer via eInnsyn) sier fra i svaret
    if (r.fulltekst != null) { reg.fulltekst = r.fulltekst; if (r.grunn) k.grunn = r.grunn; if (r.filUrl) reg.fulltekstUrl = r.filUrl; if (r.dokTittel) reg.fulltekstTittel = r.dokTittel; }
    const full = r.fulltekst ?? k.fulltekst;
    const dok = { ...reg, id: k.id };
    let funn = full ? finnSignaler(dok, r.avsnitt) : metaSignal(k, r.avsnitt);
    // Høringen er alltid et signal i seg selv, også når fulltekstanalysen ikke finner noe over terskelen
    if (full && k.kilde === 'horing' && !funn.some((s) => s.type === 'horing')) funn.push(...metaSignal(k, [{ n: 1, kapittel: 'Tittel og ingress', tekst: `${k.tittel}. ${k.ingress || ''}` }]));
    if (full && !funn.length && (k.kilde === 'dok8')) funn = metaSignal({ ...k, kilde: 'dok8' }, r.avsnitt).map((s) => ({ ...s, type: 'opposisjon', avsender: 'Stortingsrepresentanter (forslag)', handling: 'representantforslag' }));
    for (const s of funn) {
      s.dato = k.dato; s.kilde = k.kilde;
      s.tidligere = undefined;
    }
    // Selskaper fra de offentlige listene som nevnes i signalteksten eller i dokumentet (dokumentert kobling)
    for (const s of funn) { const o = selskaperISignal(s); if (o.length) s.selskaper = o; }
    const nevnte = full ? nevnteSelskaper(r.avsnitt) : [];
    // Gjentakelser av kjente intensjoner fra andre dokumenter
    for (const s of funn) merkGjentakelser([s], tidligereFor(s), k.dato);
    for (const s of funn) s.prioritet = prioriter(s, { dokDato: k.dato });
    funn.sort((a, b) => b.prioritet.total - a.prioritet.total);
    const beholdt = funn.filter((s, i) => s.metadata || (i < CFG.maksSignalerPerDokument && (s.prioritet.total >= CFG.minstePrioritet || ['forslag', 'vedtatt', 'opposisjon', 'horing'].includes(s.type))));
    // Versjonssammenligning: hva er nytt og hva er borte siden forrige versjon
    const gamle = (perDok.get(k.id) || []).map((id) => signaler.get(id)).filter(Boolean);
    const nyeIder = new Set(beholdt.map((s) => s.id));
    const versjonNr = før?.hash && før.hash !== r.hash ? (før.versjonNr || 1) + 1 : før?.versjonNr || 1;
    if (versjonNr > 1) for (const s of beholdt) if (!gamle.some((g) => g.id === s.id)) s.nyIVersjon = versjonNr;
    for (const g of gamle) if (!nyeIder.has(g.id)) signaler.delete(g.id);
    for (const s of beholdt) {
      const g = signaler.get(s.id);
      if (g) { s.forste = g.forste || g.dato; if (g.ki) s.ki = g.ki; }
      s.funnet = g?.funnet || iso().slice(0, 10);
      signaler.set(s.id, s); leggIIndeks(s);
    }
    perDok.set(k.id, beholdt.map((s) => s.id));
    nyeSignaler.push(...beholdt.filter((s) => !gamle.some((g) => g.id === s.id)));
    dokumenter[k.id] = { ...reg, hash: r.hash, status: 'analysert', analysert: iso(), sider: r.sider, avsnitt: r.avsnitt.length, signaler: beholdt.length, kandidater: funn.length, versjonNr, nevnte: nevnte.length ? nevnte : undefined, fjernet: versjonNr > 1 ? gamle.filter((g) => !nyeIder.has(g.id)).map((g) => g.utdrag.slice(0, 200)) : undefined, grunn: k.grunn, forsok: 0 };
    behandlet++;
  } catch (e) {
    const msg = String(e.message || e);
    if (msg.startsWith('VENTER')) { dokumenter[k.id] = { ...reg, status: 'venter', grunn: 'Ikke besvart ennå', forsok: 0 }; venter++; return; }
    dokumenter[k.id] = { ...(før || {}), ...reg, status: 'feilet', grunn: msg.slice(0, 240), forsok: (før?.forsok || 0) + 1 };
    feilet++;
    logg(`  feil ${k.id}: ${msg.slice(0, 160)}`);
  }
  if ((behandlet + feilet) % 20 === 0) logg(`  ${behandlet + feilet} behandlet, ${nyeSignaler.length} nye signaler`);
}
let neste = 0;
await Promise.all(Array.from({ length: PARALLELT }, async () => {
  while (neste < kø.length) {
    if (påbegynt >= MAKS || Date.now() - start > MINUTTER * 6e4) { if (!stoppet) { stoppet = true; logg('Stopper: grensen for denne kjøringen er nådd, resten tas neste gang'); } return; }
    const k = kø[neste++]; påbegynt++;
    await behandle(k);
  }
}));
// Kandidater som ikke ble behandlet i denne kjøringen registreres som ventende (synlig i kilderegisteret)
let iKø = 0;
for (const k of kø) if (!dokumenter[k.id]) { dokumenter[k.id] = { kilde: k.kilde, dokType: k.dokType, tittel: k.tittel, dato: k.dato, url: k.url, avsender: k.avsender, versjon: k.versjon, status: 'i kø', fulltekst: k.fulltekst }; iKø++; }

// Høringer som er lest i fulltekst før fristuttrekket fantes: hent originalfilen på nytt (høyst 20 per kjøring)
let fristHentet = 0;
for (const [id, d] of Object.entries(dokumenter)) {
  if (fristHentet >= 20 || Date.now() - start > (MINUTTER + 3) * 6e4) break;
  if (d.kilde !== 'horing' || !d.fulltekst) continue;
  // Notatet uten frist: høringsbrevet sjekkes én gang (fristen står som regel der)
  const brev = d.horingsfrist === null && !d.horingsbrevSjekket && Date.now() - new Date(d.dato || 0) < 120 * 864e5;
  if (!(d.horingsfrist === undefined && d.fulltekstUrl) && !brev) continue;
  fristHentet++;
  try {
    if (brev) { d.horingsfrist = (await horingsfristFraEinnsyn(d.tittel, d.dato, finnHoringsfrist, { logg })) || null; d.horingsbrevSjekket = iso().slice(0, 10); }
    else {
      const buf = await hent(d.fulltekstUrl.replace('https://einnsyn.no/dokumentobjekt/', 'https://api.einnsyn.no/dokumentobjekt/'), { type: 'buf', tid: 90000 });
      if (buf.subarray(0, 5).toString() !== '%PDF-') continue;
      d.horingsfrist = finnHoringsfrist(await pdfTilTekst(buf, { maksSider: 300 }), d.dato) || null;
    }
  } catch (e) { logg(`  høringsfrist ${id}: ${String(e.message).slice(0, 100)}`); }
  await vent(300);
}
if (fristHentet) logg(`Høringsfrist: sjekket ${fristHentet} høringsdokumenter`);

// Prioriteten avhenger av dagens dato (tid til milepæl, alder) og av reglene: regnes på nytt for alle signaler
for (const s of signaler.values()) s.prioritet = prioriter(s, { dokDato: s.dato });

// ── 4. KI-analyse ────────────────────────────────────────────────────────────
// Gjøres ikke her lenger. KI-agenten (scripts/ki-agent.ts) kjøres som eget steg etter radaren, per sak og gjennom det
// felles budsjettet for WA Helse og WA Public Affairs. Eldre signalvurderinger (s.ki) beholdes.
const kiStatus = { kjørt: false, grunn: 'KI kjøres i eget steg (scripts/ki-agent.ts)' };

// ── 5. Skriv ─────────────────────────────────────────────────────────────────
const perMåned = new Map();
for (const s of signaler.values()) {
  const m = String(s.dato || '0000-00').slice(0, 7);
  if (!perMåned.has(m)) perMåned.set(m, []);
  perMåned.get(m).push(s);
}
const eksisterende = existsSync(MAPPE + 'signaler') ? await readdir(MAPPE + 'signaler') : [];
for (const f of eksisterende) if (f.endsWith('.json') && !perMåned.has(f.slice(0, 7))) await writeFile(MAPPE + 'signaler/' + f, '[]');
for (const [m, liste] of perMåned) {
  liste.sort((a, b) => (a.dok + a.id).localeCompare(b.dok + b.id));
  // Ett signal per linje: små og lesbare endringer i git
  await writeFile(`${MAPPE}signaler/${m}.json`, `[\n${liste.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
}
for (const k of Object.keys(kilder)) if (kilder[k] && typeof kilder[k] === 'object' && !k.startsWith('_') && KILDER.some((x) => x.id === k)) {
  const docs = Object.values(dokumenter).filter((d) => d.kilde === k);
  Object.assign(kilder[k], { dokumenter: docs.length, analysert: docs.filter((d) => d.status === 'analysert').length, feilet: docs.filter((d) => d.status === 'feilet').length, iKo: docs.filter((d) => d.status === 'i kø').length, venter: docs.filter((d) => d.status === 'venter').length, signaler: [...signaler.values()].filter((s) => s.kilde === k).length });
}
await writeFile(MAPPE + 'dokumenter.json', `{\n${Object.keys(dokumenter).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(dokumenter[k])}`).join(',\n')}\n}\n`);
await writeFile(MAPPE + 'kilder.json', JSON.stringify(kilder, null, 1));
// Saksgangen bak høringene (eInnsyn): tidligere dokumenter, myndighetsdialog og høringssvar. Strukturert, uten KI.
if (!KUN || KUN.has('prosess')) {
  try {
    const gml = await lesJson(MAPPE + 'prosess.json', {});
    const ny = await prosesshistorikk({ dokumenter, gammel: gml, hent, vent, logg, maks: +arg('prosess-maks', 25) });
    await writeFile(MAPPE + 'prosess.json', `{\n${Object.keys(ny).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(ny[k])}`).join(',\n')}\n}\n`);
  } catch (e) { logg(`Saksgang fra eInnsyn feilet: ${e.message}`); }
}
kjøringer.unshift({ tid: iso(), sekunder: Math.round((Date.now() - start) / 1000), kandidater: kandidater.length, ko: kø.length, behandlet, feilet, venter, iKo: iKø, nyeSignaler: nyeSignaler.length, signaler: signaler.size, ki: kiStatus.kjørt ? { billig: kiStatus.billig, grundig: kiStatus.grundig, kostnad: kiStatus.kostnad, feil: kiStatus.feil.slice(0, 3) } : { grunn: kiStatus.grunn }, paNytt: PA_NYTT || undefined });
await writeFile(MAPPE + 'logg.json', JSON.stringify(kjøringer.slice(0, 60), null, 1));
logg(`Ferdig: ${behandlet} analysert, ${feilet} feilet, ${venter} venter på svar, ${nyeSignaler.length} nye signaler, ${signaler.size} totalt (${Math.round((Date.now() - start) / 1000)} s)`);
