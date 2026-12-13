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
import { prosess } from '../lib/radar/kvalitet';
import { finnSignaler } from './lib/radar/signaler.mjs';
import type { Signal } from '../lib/radar/typer';

type Sjekk = [string, boolean];
interface Test { navn: string; art: 'analyse' | 'kobling'; id?: string; sjekk: (s: Signal) => Sjekk[] }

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

// Konstruerte setninger for regelmotoren (finnSignaler), kjørt som egne små dokumenter
const SETNINGER: { tekst: string; forvent: 'ingen' | 'negert' | 'signal'; navn: string }[] = [
  { navn: 'Komiteen viser til (omtale)', tekst: 'Komiteen viser til at dette omfatter refusjoner fra NATO knyttet til investeringsprogrammet.', forvent: 'ingen' },
  { navn: 'Anbefaler derfor ikke nå', tekst: 'Vi anbefaler derfor ikke nå å utvide forbudet mot forskjellsbehandling til strømmetjenestene.', forvent: 'negert' },
  { navn: 'Foreslår ikke å innføre', tekst: 'Departementet foreslår ikke å innføre en ny avgift på emballasje.', forvent: 'negert' },
  { navn: 'Nytt forslag', tekst: 'Departementet foreslår å innføre en ny avgift på emballasje fra 1. januar 2027.', forvent: 'signal' },
];

let ok = 0, tot = 0;
const per: Record<string, [number, number]> = { analyse: [0, 0], kobling: [0, 0], regelmotor: [0, 0] };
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
