// Kvalitetstest for analysegrunnlaget i Overvåking. Kjøres med: npx tsx scripts/radar-kvalitetstest.ts
//
// Testene bruker ekte, daterte utdrag fra dokumentene radaren har lest (data/pa/radar/signaler), slik de sto i
// originaldokumentet på dokumentdatoen. Ingen fasit fra senere hendelser brukes i analysen; forventningen i hver test
// beskriver hva en rådgiver ville lest ut av teksten den dagen. I tillegg testes regelmotoren på noen korte setninger
// for negasjon, historiske referanser, avviste forslag og omtale uten endring (merket «konstruert»).
//
// Måler: (1) analysekvalitet: om signalet er riktig klassifisert (nivå, negasjon, aktør, sektor), og
// (2) koblingskvalitet: om selskapskoblingene er riktige (ingen feilkoblinger fra generelle ord eller omtale).
import { radarData } from '../lib/radar/data';
import { analyser } from '../lib/radar/analyse';
import { sektorerFor, hovedsektorerFor } from '../lib/radar/sektorer';
import { aktorType, stortingsstatus } from '../lib/radar/rens';
import { alleSelskaper } from '../lib/radar/selskaper';
import { koblinger, lagIndeks } from '../lib/radar/kobling';
import { prosess, historisk, tittelOk, tittelFraDok } from '../lib/radar/kvalitet';
import { bygg, muligheter, analyseFor } from '../lib/radar/visning';
import { byggSaker, type Sak } from '../lib/radar/sak';
import { tomRadar } from '../lib/radar/typer';
import { finnSignaler } from './lib/radar/signaler.mjs';
import { avsnittFraStortingXml } from './lib/radar/tekst.mjs';
import { rensSignal } from '../lib/radar/rens';
import { readFileSync } from 'node:fs';
import type { Signal } from '../lib/radar/typer';

type Sjekk = [string, boolean];
interface Test { navn: string; art: 'analyse' | 'kobling' | 'historisk' | 'saksmodell'; id?: string; sjekk: (s: Signal) => Sjekk[] }

const { signaler, dokumenter } = radarData();
const perId = new Map(signaler.map((s) => [s.id, s]));
const selskaper = await alleSelskaper({});
const indeks = lagIndeks(selskaper);
const kobl = (s: Signal) => koblinger(s, dokumenter[s.dok], indeks).liste;
const sterke = (s: Signal) => kobl(s).filter((k) => k.niva !== 'mulig');
const harSektor = (s: Signal, id: string) => sektorerFor(s).includes(id) || hovedsektorerFor(s).includes(id);

const TESTER: Test[] = [
  // ---------- Historiske saker (positive) ----------
  { navn: 'Melk: felles produksjonstak for melkeforetak (anmodningsforslag)', art: 'analyse', id: '99c73d9a579d', sjekk: (s) => [
    ['politisk eller kommersielt signal', analyser(s).niva !== 'ratreff'], ['landbruk som sektor', harSektor(s, 'landbruk') || harSektor(s, 'mat')], ['ikke nektende', !s.negert && !s.avvist]] },
  { navn: 'Melk: overproduksjonsavgift på økologisk melk', art: 'analyse', id: '83c1abd4f399', sjekk: (s) => [
    ['politisk eller kommersielt signal', analyser(s).niva !== 'ratreff'], ['landbruk som sektor', harSektor(s, 'landbruk') || harSektor(s, 'mat')]] },
  { navn: 'Gjeldsopplysninger: komplett gjeldsregister (representantforslag)', art: 'analyse', id: '95841be405a4', sjekk: (s) => [
    ['politisk eller kommersielt signal', analyser(s).niva !== 'ratreff'], ['aktør er representantforslag', /Representantforslag|mindretall/i.test(aktorType(s, dokumenter[s.dok]?.dokType))],
    ['status kontrollert mot Stortinget', !!stortingsstatus(s.dok)], ['finans eller fintech som sektor', harSektor(s, 'fintech') || harSektor(s, 'finans') || harSektor(s, 'bank')]] },
  { navn: 'CO₂-kompensasjon: høring om endringer for fiskeflåten', art: 'analyse', id: '47602f1da1eb', sjekk: (s) => [
    ['politisk eller kommersielt signal', analyser(s).niva !== 'ratreff'], ['tilskudd/kompensasjon som dimensjon', s.dimensjoner.includes('tilskudd') || /kompensasjon/i.test(s.utdrag)]] },
  { navn: 'Refusjon: vaksine mot helvetesild', art: 'analyse', id: 'a23599327de0', sjekk: (s) => [
    ['politisk eller kommersielt signal', analyser(s).niva !== 'ratreff'], ['legemidler som sektor', harSektor(s, 'legemidler') || harSektor(s, 'helse')]] },
  { navn: 'Konsesjon: 26. konsesjonsrunde', art: 'analyse', id: '48fb323aad18', sjekk: (s) => [
    ['politisk eller kommersielt signal', analyser(s).niva !== 'ratreff'], ['energi eller petroleum som sektor', harSektor(s, 'energi') || harSektor(s, 'petroleum')]] },
  { navn: 'Elavgift for datasentre gir konkret kobling', art: 'kobling', id: '8bcd831b1d42', sjekk: (s) => [
    ['minst én begrunnet kobling', sterke(s).length > 0], ['koblingene gjelder datasentre/IKT', sterke(s).every((k) => /datasent|ikt|drift|data/i.test(k.grunn.join(' ')))]] },

  // ---------- Negative og vanskelige tilfeller ----------
  { navn: 'Melk: metanhemmere vil ikke bli innført (negasjon)', art: 'analyse', id: 'c23e8f18d955', sjekk: (s) => [
    ['merket nektende eller avvist', !!(s.negert || s.avvist)], ['ingen «innføre»-retning', !s.retning.includes('innføre')]] },
  { navn: 'NATO-refusjoner gir ikke legemiddelkobling', art: 'kobling', id: 'badd3cf36b0c', sjekk: (s) => [
    ['ikke legemidler som sektor', !harSektor(s, 'legemidler')], ['ingen legemiddelselskap koblet', !kobl(s).some((k) => /legemid|refusjon/i.test(k.grunn.join(' ')))],
    ['ikke kommersielt nivå', analyser(s).niva !== 'kommersiell']] },
  { navn: 'Strømmetjenester i bokloven er ikke energi', art: 'analyse', id: '292663d0ab67', sjekk: (s) => [
    ['ikke energi som sektor', !harSektor(s, 'energi')], ['merket nektende/avvist', !!(s.negert || s.avvist)], ['ingen «utvide»-retning', !s.retning.includes('utvide')]] },
  { navn: '«Anbefaler ikke å utvide forbudet» vises ikke som utvidelse', art: 'analyse', id: '4ce239c35672', sjekk: (s) => [
    ['merket nektende/avvist', !!(s.negert || s.avvist)], ['ingen «utvide»-retning', !s.retning.includes('utvide')]] },
  { navn: 'Generell elavgift gir ikke datasenterkobling', art: 'kobling', id: '13b2b00c3f1e', sjekk: (s) => [
    ['ingen grunnprofilkobling på elavgift', !sterke(s).some((k) => /elavgift/i.test(k.grunn.join(' ')))]] },
  { navn: 'Historisk referanse (høring i april 2025) er ikke nytt signal', art: 'analyse', id: 'b1dc2ed420b0', sjekk: (s) => [
    ['ikke kommersielt nivå', analyser(s).niva !== 'kommersiell']] },
  { navn: 'Budsjettpostlinje (kap. 1760) er ikke nytt signal', art: 'analyse', id: '9befab2045c7', sjekk: (s) => [
    ['råtreff', analyser(s).niva === 'ratreff']] },
  { navn: 'Riksrevisjonsrapporter: omtale gir ikke dokumentert kobling', art: 'kobling', sjekk: () => {
    const rr = signaler.filter((s) => /Riksrevisjon/i.test(dokumenter[s.dok]?.dokType || ''));
    const feil = rr.filter((s) => kobl(s).some((k) => k.niva === 'dokumentert'));
    return [[`ingen dokumenterte koblinger i ${rr.length} signaler`, feil.length === 0]];
  } },
  { navn: '«Tilskuddsordningen» alene grupperer ikke ulike saker', art: 'analyse', sjekk: () => {
    const x = { utdrag: 'Regjeringen vil endre tilskuddsordningen.' } as Signal;
    const y = { utdrag: 'Regjeringen vil endre produksjonstilskuddet i jordbruket.' } as Signal;
    return [['generelt ord gir ingen prosess', prosess(x) === undefined], ['konkret ordning gir prosess', !!prosess(y)]];
  } },
];

// ---------- Eldre historiske originaldokumenter (data/pa/radar/test/historisk.json, hentet med scripts/radar-historisk.mjs) ----------
// Regelmotoren kjøres på avsnittene slik de sto i innstillingen, med innstillingens egen dato som «i dag». Forventningene
// beskriver hva en rådgiver ville lest ut av teksten den dagen, ikke hva som skjedde senere.
const HIST = JSON.parse(readFileSync('data/pa/radar/test/historisk.json', 'utf8')) as { dokumenter: { id: string; tittel: string; dato: string; avsnitt: { n: number; kapittel: string; tekst: string; del?: string }[] }[] };
const histSig = new Map<string, Signal[]>();
for (const d of HIST.dokumenter) {
  const liste = finnSignaler({ id: d.id, kilde: 'stortinget', dokType: 'Innstilling', tittel: d.tittel, dato: d.dato }, d.avsnitt, { maks: 200 }) as Signal[];
  for (const s of liste) { s.dato = d.dato; s.prioritet = { total: 0 } as Signal['prioritet']; rensSignal(s); }
  histSig.set(d.id, liste);
}
const hDato = (s: Signal) => new Date(s.dato || Date.now());
const hNiva = (s: Signal) => analyser(s, [], hDato(s)).niva;
const hFinn = (dok: string, rx: RegExp) => (histSig.get(dok) || []).find((s) => rx.test(s.utdrag));
const H = (navn: string, dok: string, rx: RegExp, sjekk: (s: Signal) => Sjekk[], forventIngen = false): Test => ({ navn: `${navn} (${dok})`, art: 'historisk', sjekk: () => {
  const s = hFinn(dok, rx);
  if (forventIngen) return [['ikke registrert som signal', !s]];
  if (!s) return [['setningen er funnet som signal', false]];
  return [['setningen er funnet som signal', true], ...sjekk(s)];
} });
const sek = (s: Signal) => [...sektorerFor(s), ...hovedsektorerFor(s)];
TESTER.push(
  // Melkeordninger: jordbruksoppgjøret 2017
  H('Melk: «Målprisen på melk økes» (passiv form)', 'inns-201617-445s', /Målprisen på melk økes/, (s) => [
    ['landbruk eller mat som sektor', sek(s).some((x) => /landbruk|mat/.test(x))], ['tilskudd som dimensjon', s.dimensjoner.includes('tilskudd')], ['retning utvide', s.retning.includes('utvide')], ['ikke råtreff', hNiva(s) !== 'ratreff']]),
  H('Melk: anmodning om å ikke igangsette oppkjøpsordning for geitemelkkvoter', 'inns-201617-445s', /ber regjeringen om å ikke igangsette en oppkjøpsordning/, (s) => [
    ['anmodningsvedtak', /anmodning/i.test(aktorType(s, 'Innstilling'))], ['ikke merket nektende (Stortinget ber om stans)', !s.negert && !s.avvist], ['landbruk som sektor', sek(s).includes('landbruk')], ['ikke råtreff', hNiva(s) !== 'ratreff']]),
  H('Melk: distriktstilskudd økes innenfor ramme er ikke ordinær bevilgning', 'inns-201617-445s', /økes distriktstilskuddene til melk/, (s) => [['ikke råtreff', hNiva(s) !== 'ratreff']]),
  { navn: 'Melk: kvoteregioner for melk er ikke sjømat (inns-201617-445s)', art: 'historisk', sjekk: () => {
    const l = (histSig.get('inns-201617-445s') || []).filter((s) => /melk/i.test(s.utdrag));
    return [[`ingen av ${l.length} melkesignaler har sjømat`, l.length > 0 && !l.some((s) => sek(s).includes('sjomat'))]];
  } },
  // Tredjeparts tilgang til gjeldsopplysninger
  H('Gjeld: plikt for finansforetak å gjøre gjeldsopplysninger tilgjengelige', 'inns-201617-356l', /plikt til å gjøre gjeldsopplysninger tilgjengelige/, (s) => [
    ['kommersielt nivå', hNiva(s) === 'kommersiell'], ['finans eller fintech', sek(s).some((x) => /fintech|finans|bank/.test(x))], ['data som dimensjon', s.dimensjoner.includes('data')]]),
  H('Gjeld: «vil være galt å forby» er avvisning', 'inns-201617-356l', /galt å forby/, (s) => [['merket nektende/avvist', !!(s.negert || s.avvist)], ['ingen retning', !s.retning.length]]),
  H('Gjeld: utvide Gjeldsregisteret med pantsikret gjeld', 'inns-202122-361s', /utvide Gjeldsregisteret til å inkludere pantsikret gjeld/, (s) => [
    ['anmodningsvedtak', /anmodning/i.test(aktorType(s, 'Innstilling'))], ['ikke bygg som sektor («bolig- og billån»)', !sek(s).includes('bygg')], ['kommersielt nivå', hNiva(s) === 'kommersiell']]),
  H('Gjeld: kontrafaktisk «Om lovforslaget hadde blitt vedtatt»', 'inns-202122-361s', /hadde blitt vedtatt, ville/, () => [], true),
  // Refusjons- og finansieringsordninger
  H('Refusjon: refusjonskontrakt for legemidler', 'inns-201516-311', /kan inngå en refusjonskontrakt/, (s) => [
    ['legemidler som sektor', sek(s).includes('legemidler')], ['finansiering som dimensjon', s.dimensjoner.includes('finansiering')], ['kommersielt nivå', hNiva(s) === 'kommersiell']]),
  H('Refusjon: oppheve innstramming av individuell refusjon for CGRP-hemmere', 'inns-202223-037s', /ber regjeringen oppheve vedtaket om innstramming/, (s) => [
    ['legemidler som sektor', sek(s).includes('legemidler')], ['retning avvikle/oppheve', s.retning.includes('avvikle')], ['ikke råtreff', hNiva(s) !== 'ratreff']]),
  // Regulatoriske krav og konsesjonsvilkår
  H('Konsesjon: endring i akvakulturloven § 9', 'inns-201819-350l', /foreslår å endre lov 17\. juni 2005 nr\. 79/, (s) => [
    ['sjømat som sektor', sek(s).includes('sjomat')], ['konsesjon som dimensjon', s.dimensjoner.includes('konsesjon')], ['ikke råtreff', hNiva(s) !== 'ratreff']]),
  H('Konsesjon: første trafikklysrunde høsten 2017 er historisk', 'inns-201819-350l', /ble benyttet høsten 2017/, (s) => [['ikke kommersielt nivå', hNiva(s) !== 'kommersiell'], ['historisk henvisning', !!historisk(s)]]),
  H('Konsesjon: industrikonsesjonsloven gir energisektor', 'inns-201617-438l', /begrenset lovrevisjon av industrikonsesjonsloven/, (s) => [['energi som sektor', sek(s).includes('energi')]]),
  H('Konsesjon: ny lovtittel er lovteknisk', 'inns-201617-438l', /lovens tittel skal lyde/, () => [], true),
  H('Konsesjon: «fjerne ordet erverv fra lovens tittel» er lovteknisk', 'inns-201617-438l', /fjerne ordet «erverv»/, () => [], true),
  H('Konsesjon: «siden de ble vedtatt i 1917» er ikke ny endring', 'inns-201617-438l', /siden de ble vedtatt i 1917/, (s) => [['råtreff', hNiva(s) === 'ratreff']]),
  H('Konsesjon: forskrift for tildeling av havvindkonsesjoner', 'inns-201718-322s', /utarbeide detaljert forskrift for åpning og tildeling av konsesjoner/, (s) => [
    ['energi som sektor', sek(s).includes('energi')], ['konsesjon som dimensjon', s.dimensjoner.includes('konsesjon')], ['kommersielt nivå', hNiva(s) === 'kommersiell']]),
  // CO₂-kompensasjon (merknad under et budsjettkapittel)
  H('CO₂-kompensasjon: «usikkerhet om CO2-kompensasjon for industrien»', 'inns-202021-009s', /usikkerhet om CO2-kompensasjon/, (s) => [
    ['tilskudd/kompensasjon som dimensjon', s.dimensjoner.includes('tilskudd')], ['ikke utelatt som budsjettpost', !s.utelatt], ['ikke råtreff', hNiva(s) !== 'ratreff']]),
);

// Tekstuttrekk fra Stortingets XML: senket skrift (CO<Sub>2</Sub>) og eldre format med små tagger (<a>, <tit>)
{
  const ny = avsnittFraStortingXml('<Kapittel><Tittel>Kap. 1 Test</Tittel><A>Regjeringen vil endre CO<Sub>2</Sub>-kompensasjonen for industrien.</A></Kapittel>').avsnitt;
  const gml = avsnittFraStortingXml('<kapittel><tit>Merknader fra komiteen</tit><a>Komiteen viser til at departementet foreslår endringer i legemiddelloven.</a></kapittel>').avsnitt;
  TESTER.push({ navn: 'Tekstuttrekk: CO<Sub>2</Sub> blir «CO2»', art: 'historisk', sjekk: () => [['CO2 uten mellomrom', /CO2-kompensasjonen/.test(ny[0]?.tekst || '')]] });
  TESTER.push({ navn: 'Tekstuttrekk: eldre XML-format (<a>, <tit>) gir avsnitt med kapittel', art: 'historisk', sjekk: () => [['avsnitt funnet', gml.length === 1], ['kapittel funnet', gml[0]?.kapittel === 'Merknader fra komiteen']] });
}

// ---------- Saksmodell: overskrifter, fase, koblingsnivåer og prioritet ----------
// Historiske prosesser: ville systemet fanget saken ved første publisering, hvilke selskaper ville det koblet, og
// gir saken en salgsmulighet bare når koblingen er begrunnet?
{
  for (const [t, forvent] of [['Departementet mener at ordningen bør endres', false], ['Et sentralt punkt i proposisjonen er at dagens', false], ['Jens Stoltenberg: Finansdepartementet ga 26', false],
    ['Utvidelse av kompetansekravene', false], ['Behov for å støtte kommunenes arbeid med å etablere flere utleieboliger til …', false], ['Forslag om endringer i CO2-kompensasjonsordningen for fiskeflåten', true],
    ['Forslag om endringer i gjeldsinformasjonsloven og gjeldsinformasjonsforskriften', true]] as const) {
    TESTER.push({ navn: `Overskrift: «${t}»`, art: 'saksmodell', sjekk: () => [[forvent ? 'godkjent som saksoverskrift' : 'avvist som saksoverskrift', tittelOk(t) === forvent]] });
  }
  const co2 = dokumenter['horing-3180079'];
  if (co2) TESTER.push({ navn: 'Overskrift fra høringstittel (CO2-kompensasjon)', art: 'saksmodell', sjekk: () => [['redaksjonell form', /^Forslag om endringer i CO2-kompensasjonsordningen for fiskeflåten$/.test(tittelFraDok(co2) || '')]] });
  const radar = tomRadar();
  const data = await bygg(radar);
  const saker = byggSaker(data.aktuelle, data.koblinger, data.dokumenter, radar, muligheter(data.aktuelle, data.koblinger, radar), [], { iDag: new Date('2026-12-13') });
  // Temasaker (config/pa/saksgrupper.json) finnes også på id, siden KI-agenten kan gi dem en ny overskrift
  const finn = (rx: RegExp) => saker.find((x) => rx.test(x.tittel)) || saker.find((x) => rx.test(x.id));
  const sak = (navn: string, rx: RegExp, f: (x: Sak) => Sjekk[]) => TESTER.push({ navn, art: 'saksmodell', sjekk: () => { const x = finn(rx); return x ? f(x) : [['saken finnes', false]]; } });
  sak('Gjeldsinformasjon (tredjepartstilgang): høring 4. desember', /gjeldsinformasjonsloven og gjeldsinformasjonsforskriften|^gjeldsinformasjon$/, (x) => [
    ['fanget og prioritert', x.prioritert], ['høringen er ikke et tidlig signal', x.fase === 'forslag'],
    ['tidlig varsel: utkast til høringsnotat i eInnsyn før høringen', x.hendelser[0].type === 'Utkast til høring' && (x.hendelser[0].dato || '') <= '2026-11-19'],
    // Etter KI-vurderingen kobles mindre långivere som Horde og Hayon (referansecasen); uten KI er de bransjetreff
    ['KI-forslag utenfor registeret finnes ikke allerede i registeret', !(x.ki?.foreslatteSelskaper || []).some((f) => /Kredittbanken/i.test(f.navn))],
    ['långivere: bransjetreff, eller Horde koblet etter KI-vurdering', x.selskaper.every((y) => y.status === 'uavklart') || x.selskaper.some((y) => /Horde/.test(y.navn) && y.status !== 'uavklart')]]);
  sak('Melk: innfraktordningen og prisutjevningen', /innfraktordningen for melk|^innfrakt-melk$/, (x) => [
    ['tidlig fase (utredning)', x.fase === 'tidlig'], ['statusverb for en rapport («vurderer», ikke «vil»)', !/\bvil\b/u.test(x.tittel)], ['Tine koblet med begrunnelse', x.selskaper.some((y) => /Tine/.test(y.navn) && y.status !== 'uavklart')],
    ['bare meierier koblet', x.selskaper.filter((y) => y.status !== 'uavklart').every((y) => /meieri|Tine|Kavli|Synnøve|Q-/i.test(y.navn))]]);
  sak('Legemidler: tidlig tilgang (godkjenningsfritak), ingen salgsmulighet fra bransjetreff', /tidlig tilgang til legemidler for alvorlig syke/i, (x) => [
    ['ingen salgsmulighet', !x.salg], ['legemiddelselskapene er bransjetreff', x.selskaper.length > 0 && x.selskaper.every((y) => y.status === 'uavklart')]]);
  sak('Byggesaker: lovproposisjon er ikke et tidlig signal', /plan- og bygningsloven$/, (x) => [['fase forslag', x.fase === 'forslag'], ['type lovforslag', x.type === 'Lovforslag']]);
  // Kontrollpunktene fra gjennomgangen av de 14 salgsmulighetene (desember 2026)
  sak('CO2 fiskeflåten: høring, anmodningsvedtak, svar og budsjettmerknader er én sak', /CO2-kompensasjonsordningen for fiskeflåten/, (x) => [
    ['samlet sak', x.id === 'co2-fiskeflaten' && x.hendelser.length >= 3], ['høring og svar fra statsråd i saksgangen', x.hendelser.some((h) => h.type === 'Høringsforslag') && saker.filter((y) => y.salg && /co[2₂]/iu.test(y.tittel)).length === 1],
    ['ikrafttredelse er ikke høringsfrist', !/ikraft/iu.test(x.frist?.tekst || '')], ['ikke høringssvar etter avsluttet høring', !/^Høringssvar/u.test(x.behov || '')]]);
  sak('RME sektoravgift: omsetningskonsesjonærene koblet fra RMEs register', /sektoravgift for omsetningskonsesjon|^horing-3193444$/, (x) => [
    ['ansvarlig er Energidepartementet', /Energidepartementet/.test(x.avsender)], ['høringsfrist 6. januar 2027', x.frist?.dato === '2027-01-06'],
    ['minst én konsesjonær koblet via registeret', x.selskaper.some((y) => /omsetningskonsesjonær hos RME/.test(y.grunn))]]);
  // Samleproposisjonen kan få overskrift fra hvilken som helst av delendringene
  sak('Oslo Børs er bare nevnt i omnibusproposisjonen (tjenestepensjonsdirektivet)', /tjenestepensjonsdirektivet|verdipapirhandelloven § 9-39/, (x) => [['ingen salgsmulighet', !x.salg], ['ikrafttredelse før proposisjonen brukes ikke', x.ikraft?.tekst !== '6. desember 2025']]);
  sak('Sikkerhetsloven: statsrådens beskrivelse av praksis er ikke lovendring', /^Mulige endringer i sikkerhetsloven$/, (x) => [['ingen salgsmulighet', !x.salg], ['lav prioritet', x.prioritet === 'lav']]);
  sak('Petroleumsloven: søknad om samtykke er en enkeltsak', /petroleumsloven$/, (x) => [['ingen salgsmulighet', !x.salg], ['enkeltsak', /Enkeltsak/.test(x.merknad || '')]]);
  sak('Deltakerloven: utkast til svar på skriftlig spørsmål er ikke en intensjon', /deltakerloven/, (x) => [['ingen salgsmulighet', !x.salg], ['type svar fra statsråd', x.type === 'Svar fra statsråd']]);
  sak('Høringsinstans er ikke berørt virksomhet (Finans Norge)', /verdipapirhandelloven$/, (x) => [['ingen salgsmulighet', !x.salg], ['Finans Norge ikke berørt', x.selskaper.filter((y) => /Finans Norge/.test(y.navn)).every((y) => y.status === 'uavklart')]]);
  TESTER.push({ navn: 'Mineralloven: rapporteringskrav er ikke offentlige anskaffelser', art: 'saksmodell', sjekk: () => {
    const s = data.aktuelle.find((y) => /rapporteringskravet skal vurderes nærmere/.test(y.utdrag));
    return s ? [['betydning nevner ikke anskaffelser', !/anskaffelse/iu.test(analyseFor(s).betydning || '')]] : [['signalet finnes', false]]; } });
  // Høringer der originaldokumentet ikke kan hentes: begrenset kildegrunnlag, ingen oppdiktede tall eller frister,
  // saksgang fra offentlig journal og koblinger gruppert etter hvordan virksomheten er knyttet til saken
  sak('Forsvarsindustri: tilskuddsordning for produksjonskapasitet', /tilskud+s?ordning for økt produksjonskapasitet i norsk forsvarsindustri/i, (x) => [
    ['begrenset kildegrunnlag, eller nøkkeltall når fulltekst er lest', x.kildegrunnlag.status === 'begrenset' || !!x.nokkeltall?.length],
    ['ingen frist uten fulltekst', x.kildegrunnlag.status === 'fulltekst' || !x.frist?.dato],
    ['saksgang fra eInnsyn med tidligere myndighetsdialog', (x.saksgang?.poster.length || 0) > 0 && x.selskaper.some((y) => y.kategori === 'dialog')],
    ['anmodningsvedtaket er et tidligere steg', !!x.relaterte?.some((y) => /Verbalforslag|Anmodningsvedtak/.test(y.type))],
    ['Kongsberg, Nammo og Kitron er med, ikke som generelle bransjetreff', ['Kongsberg', 'Nammo', 'Kitron'].every((n) => x.selskaper.some((y) => y.navn.includes(n) && y.kategori !== 'bransje'))],
    ['myndighetsdialog er ikke dokumentert berøring', x.selskaper.filter((y) => y.kategori === 'dialog').every((y) => y.status !== 'bekreftet')],
    ['vektere er ikke forsvarsindustri', !x.selskaper.some((y) => /Securitas|Nokas|Avarn|G4S|vakt/i.test(y.navn))]]);
  sak('Petroleumsskatt: lovteknisk revisjon prioriteres ikke', /lovteknisk revisjon av petroleumsskatt/i, (x) => [['lav prioritet', x.prioritet === 'lav'], ['ingen salgsmulighet', !x.salg]]);
  TESTER.push({ navn: 'Prioritering: høy prioritet er sjelden', art: 'saksmodell', sjekk: () => {
    const p = saker.filter((x) => x.prioritert);
    return [['under 15 % av de prioriterte sakene har høy prioritet', p.filter((x) => x.prioritet === 'høy').length <= p.length * 0.15], ['alle prioriterte saker har godkjent overskrift', p.every((x) => tittelOk(x.tittel))]];
  } });
}

// Konstruerte setninger for regelmotoren (finnSignaler), kjørt som egne små dokumenter
const SETNINGER: { tekst: string; forvent: 'ingen' | 'negert' | 'signal'; navn: string }[] = [
  { navn: 'Komiteen viser til (omtale)', tekst: 'Komiteen viser til at dette omfatter refusjoner fra NATO knyttet til investeringsprogrammet.', forvent: 'ingen' },
  { navn: 'Anbefaler derfor ikke nå', tekst: 'Vi anbefaler derfor ikke nå å utvide forbudet mot forskjellsbehandling til strømmetjenestene.', forvent: 'negert' },
  { navn: 'Foreslår ikke å innføre', tekst: 'Departementet foreslår ikke å innføre en ny avgift på emballasje.', forvent: 'negert' },
  { navn: 'Nytt forslag', tekst: 'Departementet foreslår å innføre en ny avgift på emballasje fra 1. januar 2027.', forvent: 'signal' },
];

let ok = 0, tot = 0;
const per: Record<string, [number, number]> = { analyse: [0, 0], kobling: [0, 0], historisk: [0, 0], saksmodell: [0, 0], regelmotor: [0, 0] };
for (const t of TESTER) {
  const s = t.id ? perId.get(t.id) : ({} as Signal);
  if (t.id && !s) { console.log(`?  ${t.navn}: signalet ${t.id} finnes ikke lenger i korpuset`); continue; }
  for (const [navn, bestått] of t.sjekk(s!)) {
    tot++; per[t.art][1]++; if (bestått) { ok++; per[t.art][0]++; }
    console.log(`${bestått ? 'OK' : 'FEIL'}  ${t.navn}: ${navn}`);
  }
}
for (const x of SETNINGER) {
  const funn = finnSignaler({ id: 'test', kilde: 'stortinget', dokType: 'Innstilling', tittel: 'Test', dato: new Date().toISOString() }, [{ tekst: x.tekst, kapittel: '1 Merknader', side: 1 }]);
  const f = funn[0];
  const fikk = !f ? 'ingen' : (f.negert || f.avvist) ? 'negert' : 'signal';
  const bestått = fikk === x.forvent || (x.forvent === 'ingen' && fikk === 'negert');
  tot++; per.regelmotor[1]++; if (bestått) { ok++; per.regelmotor[0]++; }
  console.log(`${bestått ? 'OK' : 'FEIL'}  Regelmotor (konstruert): ${x.navn}: forventet ${x.forvent}, fikk ${fikk}`);
}
console.log(`\nResultat: ${ok} av ${tot} sjekker bestått.`);
for (const [k, [a, b]] of Object.entries(per)) console.log(`  ${k}: ${a}/${b}`);
process.exit(ok === tot ? 0 : 1);
