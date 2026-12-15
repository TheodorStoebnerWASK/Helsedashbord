// Regelbasert identifisering av politiske signaler i fulltekst.
// Hvert signal knyttes til en eksakt setning i kilden (utdrag) med side/kapittel/avsnitt.
// Analysen (type, retning, dimensjoner, bransjer, prioritet) holdes adskilt fra det kilden faktisk sier.
import { readFileSync } from 'node:fs';
import { setninger, kortHash } from './tekst.mjs';
import { eksternPart } from './ekstern.mjs';

const ord = (s) => new RegExp(`(?<![\\p{L}\\d])(?:${s})`, 'iu');

// Hvem som uttaler seg i setningen
const AKTØR = [
  ['stortinget', /stortinget ber regjering(?:en|a)|stortinget vedtok|stortinget har vedtatt/i],
  ['komite', ord('komiteen|komiteens|komitéen|flertallet|et flertall|mindretallet|medlemmene fra|medlemmet fra')],
  ['regjeringen', ord('regjeringen|regjeringa|departementet|statsråden|jeg vil|vi vil|ministeren')],
  ['utvalg', ord('utvalget|utvalgets|ekspertgruppen|arbeidsgruppen|kommisjonen|utreder|utredningen|rapporten anbefaler')],
  ['direktorat', ord('direktoratet|tilsynet|etaten|virksomheten')],
  ['partene', ord('partene|avtalepartene|samarbeidspartiene')],
  ['riksrevisjonen', ord('riksrevisjonen')],
];

// Formuleringer som signaliserer mulig endring. type = foreløpig signaltype før dokumenttypen vurderes.
export const REGLER = [
  { id: 'vurdere', type: 'utredning', rx: ord('vil (?:nå |også |derfor )?(?:vurdere|utrede|se nærmere på|se på|gjennomgå|evaluere|kartlegge|kvalitetssikre)|skal (?:vurderes|utredes|gjennomgås|evalueres)|vil bli (?:vurdert|utredet|gjennomgått|evaluert)|tar initiativ til en (?:gjennomgang|evaluering|utredning)') },
  { id: 'utvalg', type: 'utredning', rx: ord('(?:nedsette|nedsettes|nedsatt|oppnevne|oppnevnes|oppnevnt|sette ned) (?:et |en |ei )?(?:offentlig |nytt |ny )?(?:utvalg|ekspertgruppe|arbeidsgruppe|referansegruppe|ekspertutvalg|lovutvalg|partssammensatt)') },
  { id: 'oppdrag', type: 'utredning', rx: ord('(?:gis|gitt|gi|få|får|fått|fikk) (?:i )?oppdrag|i oppdrag (?:å|om)|oppdrag om å|oppdraget (?:er|innebærer)|mandat(?:et)? (?:for|til|er)|bes om å (?:utrede|vurdere|kartlegge|utarbeide|foreslå)') },
  { id: 'evaluering', type: 'utredning', rx: ord('(?:det )?skal gjennomføres en (?:evaluering|gjennomgang|utredning)|(?:igangsette|igangsetter|starte|starter) (?:en )?(?:evaluering|gjennomgang|utredning)') },
  { id: 'intensjon', type: 'intensjon', rx: ord('(?:regjeringen|regjeringa|departementet|vi|jeg) (?:vil|skal|ønsker å|tar sikte på|går inn for|har som mål å|legger opp til|planlegger å|vil arbeide for|vil sørge for|vil ta initiativ til|vil komme tilbake|vil fremme|vil legge fram|vil legge frem)|tar sikte på|tas sikte på|partene er enige om|er enige om å') },
  { id: 'anbefaling', type: 'anbefaling', rx: ord('(?:utvalget|utvalgets flertall|ekspertgruppen|arbeidsgruppen|direktoratet|riksrevisjonen|vi|kommisjonen|rapporten) (?:anbefaler|foreslår|tilrår|mener det bør|går inn for)|det anbefales|anbefalingen er|vi anbefaler|bør (?:innføres|avvikles|endres|vurderes|utredes|begrenses|utvides|skjerpes|oppheves)') },
  { id: 'forslag', type: 'forslag', rx: ord('(?:departementet|regjeringen) foreslår|det foreslås|foreslås (?:det )?(?:avviklet|endret|innført|opphevet|begrenset|utvidet|skjerpet|økt|redusert|videreført|fjernet|presisert)|lovforslaget|forslaget innebærer|forslaget går ut på|forslag til (?:ny |nye |endring|endringer)|foreslår (?:å |at )') },
  { id: 'vedtatt', type: 'vedtatt', rx: ord('stortinget har vedtatt|er nå vedtatt|ble vedtatt (?:av stortinget )?(?:den |i )|(?:skal|vil) tre i kraft|trer i kraft (?:fra |den )?\\d|endringene trer i kraft|loven trer i kraft|forskriften trer i kraft|er fastsatt og trer') },
  { id: 'anmodning', type: 'komitemerknad', rx: /stortinget ber regjering(?:en|a)/i },
  { id: 'komite', type: 'komitemerknad', rx: ord('(?:komiteen|komitéen|flertallet|komiteens flertall|mindretallet|disse medlemmer|dette medlem|(?:komiteens )?medlemmene? fra [^,.]{3,80}?|komiteens medlemmer fra [^,.]{3,80}?) (?:viser til|mener|ber|merker seg|understreker|støtter|er enig|vil peke på|vil påpeke|forutsetter|er bekymret|foreslår|fremmer)') },
  // Vedtatte eller avtalte endringer i passiv form («Målprisen på melk økes med 3 øre», «Kraftig økning av driftstilskudd til melk»),
  // typisk i jordbruksoppgjør og budsjettavtaler. Bare når et konkret virkemiddel er subjekt.
  { id: 'endringsvedtak', type: 'forslag', rx: ord('\\p{L}*(?:tilskudd|tilskuddet|tilskuddene|målpris|målprisen|sats|satsen|satsene|avgift|avgiften|kvote|kvoten|kvotene|refusjon|refusjonen|fradrag|fradraget|egenandel|egenandelen)(?:\\s+[^.]{0,60}?)?\\s+(?:økes|reduseres|innføres|avvikles|fjernes|heves|senkes|trappes opp|kuttes|halveres|dobles)(?![\\p{L}])|(?:økes|reduseres|heves|senkes|kuttes|trappes opp) (?:\\p{L}+ ){0,2}?\\p{L}*(?:tilskudd|målpris|sats|avgift|kvote|refusjon|fradrag|egenandel)|(?:kraftig |betydelig )?(?:økning|reduksjon|kutt) (?:av|i) \\p{L}*(?:tilskudd|målpris|sats|avgift|kvote|refusjon|fradrag|egenandel)') },
  // Indirekte formuleringer: endringen står ikke som «vil»/«foreslår», men som en vurdering, en presisering eller en utfasing.
  // Fanger blant annet «finner grunn til å vurdere om praksisen bør stanses eller begrenses» (gjeldsinformasjon) og
  // punktlister i politiske plattformer («Bevare …, men gradvis fase ut dei konkurransepolitiske tiltaka»), også på nynorsk.
  { id: 'indirekte', type: 'intensjon', rx: ord('finner grunn til å (?:vurdere|se nærmere på|gjennomgå)|vurdere om (?:[\\p{L}-]+ ){1,5}(?:bør|skal|kan) (?:stanses|begrenses|avvikles|oppheves|endres|strammes inn|forbys|fases ut)|(?:det )?bes om en (?:gjennomgang|vurdering) av|vurderes å (?:avvikle|avskaffe|begrense|oppheve|innføre|fase ut)|foreslås å (?:begrense|avvikle|oppheve|forby|stanse|fase ut|innskrenke)|går (?:etter dette |derfor |på denne bakgrunn )?inn for å (?:presisere|begrense|stanse|avvikle|oppheve|forby|innføre|innskrenke)|gradvis (?:fase|fases|fasast|fasa) ut|(?:skal|vil|bør) (?:fases|fasast) ut|ta initiativ til å (?:avvikle|endre|begrense|gjennomgå)|vil komme tilbake (?:til|med)') },
  { id: 'administrativ', type: 'administrativ', rx: ord('(?:direktoratet|tilsynet|etaten|virksomheten|[a-zæøå]+direktoratet) skal (?:i \\d{4} )?(?:utrede|vurdere|kartlegge|levere|rapportere|utarbeide|følge opp|gjennomføre|etablere|innføre|bidra)|oppdrag(?:et)?:|rapporteres (?:til departementet )?innen') },
];

// Retningen på endringen (hva som kan skje med rammevilkåret)
const RETNING = [
  ['avvikle', ord('avvikl|fjerne|fjernes|oppheve|opphev|utfas|legge ned|nedlegg|avskaff|stanse|terminere|ikke (?:å )?(?:igangsette|iverksette|sette i gang)')],
  ['begrense', ord('begrens|innskrenk|stramme inn|innstramm|strengere|skjerp|forby|forbud|reduser|kutt|tak på|grense for|senkes|halveres')],
  ['innføre', ord('innføre|innføring|etablere|etablering|nye krav|nytt krav|krav om|krav til|ny ordning|nye ordning|ny lov|påbud|plikt til|registreringsplikt|lisensplikt|konsesjonsplikt')],
  ['utvide', ord('utvid|øke |økes|heves|trappes opp|dobles|økning|økt |styrke|lempe|lemping|forenkl|liberaliser|åpne for|åpne opp')],
  ['endre', ord('endre|endring|omlegging|legge om|reform|revider|moderniser|ny modell|ny finansieringsmodell|omstrukturer|samordn|sentraliser|desentraliser')],
  ['harmonisere', ord('harmoniser|implementer|gjennomføre direktiv|gjennomføring av direktiv|eøs-|eu-direktiv|forordning|tilpasse til eu')],
  ['gjennomgå', ord('gjennomgå|gjennomgang|evaluer|vurder|utred|kartlegg|se nærmere')],
];

// Kommersielle dimensjoner (punkt 7) og bransjer med NACE-prefikser: felles med serveren (config/pa/radar-taksonomi.json)
const TAKS = JSON.parse(readFileSync(new URL('../../../config/pa/radar-taksonomi.json', import.meta.url), 'utf8'));
export const DIMENSJONER = TAKS.dimensjoner.map((d) => [d.id, d.navn, ord(d.ord)]);
export const BRANSJER = TAKS.bransjer.map((b) => [b.id, b.navn, b.nace, ord(b.ord)]);

// Partiene (for å skille regjeringspartiets merknader fra opposisjonens). Regjeringspartiet hentes fra politisk ledelse.
const PARTIER = [['Ap', /arbeiderpartiet/i], ['H', /høyre/i], ['FrP', /fremskrittspartiet/i], ['SV', /sosialistisk venstreparti/i], ['Sp', /senterpartiet/i], ['R', /\brødt\b/i], ['MDG', /miljøpartiet de grønne/i], ['KrF', /kristelig folkeparti/i], ['V', /\bvenstre\b(?! ?parti)/i]];
const KODE = { A: 'Ap', H: 'H', FRP: 'FrP', SV: 'SV', SP: 'Sp', R: 'R', MDG: 'MDG', KRF: 'KrF', V: 'V' };
let REGJERINGSPARTIER = ['Ap'];
try { const pl = JSON.parse(readFileSync(new URL('../../../config/pa/politisk-ledelse.json', import.meta.url), 'utf8')); const p = [...new Set((pl.personer || []).filter((x) => x.statsraad !== false).map((x) => KODE[String(x.parti || '').toUpperCase()]).filter(Boolean))]; if (p.length) REGJERINGSPARTIER = p; } catch { /* standard */ }

// Nektelser: verbet kan ha inntil to småord før «ikke» («anbefaler derfor ikke nå å utvide»)
const SMÅ = '(?:\\s+(?:derfor|nå|heller|likevel|foreløpig|lenger|per i dag|på nåværende tidspunkt|i denne omgang|på det nåværende tidspunkt)){0,2}';
const NEGASJON = new RegExp(`(?<![\\p{L}\\d])(?:(?:vil|går|støtter|foreslår|anbefaler|tilrår|ønsker|mener|ser|finner|kan|bør|skal)${SMÅ}\\s+ikke|ikke aktuelt|ikke grunnlag for|ikke hensiktsmessig|ikke vil|avvis|fraråd|går imot|ble forkastet|ikke flertall|ikke ønsker|ikke prioriter|verken|(?:vil være|er) galt å|ikke (?:er )?riktig å|ingen planer|ikke(?:\\s+(?:nå|derfor))?\\s+(?:å\\s+)?(?:utvide|innføre|endre|fjerne|avvikle|oppheve|skjerpe|begrense))`, 'iu');
const AVVIST = new RegExp(`(?<![\\p{L}\\d])(?:avvis|fraråd|ikke aktuelt|forkastet|går imot|ikke flertall|ikke vil gå videre|ingen planer|(?:vil være|er) galt å|(?:går|støtter|anbefaler|tilrår|foreslår)${SMÅ}\\s+ikke|ikke(?:\\s+(?:nå|derfor))?\\s+(?:å\\s+)?(?:utvide|innføre|endre))`, 'iu');
const FORBEHOLD = [
  ['dersom', ord('dersom|hvis det|forutsatt|under forutsetning')],
  ['innenfor rammer', ord('innenfor (?:gjeldende |eksisterende |de )?(?:budsjett)?rammer|når det er (?:økonomisk )?handlingsrom|i lys av den økonomiske situasjonen')],
  ['på sikt', ord('på sikt|på lengre sikt|etter hvert')],
  ['foreløpig', ord('foreløpig|i første omgang|som en start')],
  ['vil komme tilbake', ord('vil komme tilbake|kommer tilbake til')],
];

// Rent lovtekniske endringer (tittel, kapittelinndeling, nummerering, språk) er ikke rammevilkårsendringer
const LOVTEKNISK = /lovteknisk|paragrafinndeling|nummerering|lovens tittel|fra lovens tittel|deles inn i kapitler|språklige (?:endringer|justeringer|oppdateringer)|redaksjonelle endringer|språklig modernisering/i;

const ORDNING = /(?<![\p{L}])\p{L}*(?:kompensasjon|ordning|tilskudd|refusjon|avgift|konsesjon|fradrag)\p{L}*/iu;
const STERK = new Set(['tilskudd', 'finansiering', 'konsesjon', 'skatt', 'markedstilgang']);
const navngittOrdning = (t, dims) => ORDNING.test(t) && dims.some((d) => STERK.has(d)) && !/bevilg|løyving|mill\.|millioner|mrd|milliard|kroner/i.test(t);

const BESKRIVENDE = /viser til|merker seg|registrerer|tar til orientering|har ingen merknader/i;

const MÅNED = { januar: '01', februar: '02', mars: '03', april: '04', mai: '05', juni: '06', juli: '07', august: '08', september: '09', oktober: '10', november: '11', desember: '12' };
const MND = 'januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember';
const UKEDAG = '(?:(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?: den)?\\s+)?(?:den\\s+)?';
const HORINGSFRIST = [
  new RegExp(`h[øo]y?ringsfrist(?:en)?\\s*(?:er|blir|:|settes til|er satt til)?\\s*${UKEDAG}(\\d{1,2})\\.\\s*(${MND})\\s*(\\d{4})`, 'iu'),
  new RegExp(`(?:h[øo]y?ringsuttalelse\\p{L}*|h[øo]y?ringsinnspill\\p{L}*|h[øo]y?ringssvar\\p{L}*|h[øo]yringsfråsegn\\p{L}*|uttalelse\\p{L}*|innspill\\p{L}*|merknade\\p{L}*)[^.]{0,120}?(?:innen|seinast|senest|før|frist)\\s+${UKEDAG}(\\d{1,2})\\.\\s*(${MND})\\s*(\\d{4})`, 'iu'),
  new RegExp(`frist(?:en)? for (?:å (?:sende|gi|avgi|komme med) )?(?:h[øo]y?rings)?(?:uttalelse|svar|innspill|merknader)\\p{L}*[^.]{0,40}?${UKEDAG}(\\d{1,2})\\.\\s*(${MND})\\s*(\\d{4})`, 'iu'),
];
/** Høringsfristen slik den står i høringsbrevet eller høringsnotatet. Aldri en ikrafttredelse, og aldri før dokumentdatoen. */
export function finnHoringsfrist(tekst, dokDato = '') {
  const t = String(tekst || '').replace(/\s+/g, ' ');
  const funn = [];
  for (const rx of HORINGSFRIST) {
    const g = new RegExp(rx.source, 'giu');
    for (const m of t.matchAll(g)) {
      const før = t.slice(Math.max(0, m.index - 80), m.index).split(/[.!?]\s/).pop();
      if (/i kraft|ikrafttred|gikk ut|utløp|tidligere|forrige/iu.test(før + m[0].slice(0, 40))) continue;
      const dato = `${m[3]}-${MÅNED[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`;
      if (dokDato && dato < dokDato.slice(0, 10)) continue;
      funn.push({ dato, tekst: `Høringsfrist ${+m[1]}. ${m[2].toLowerCase()} ${m[3]}`, sitat: m[0].slice(0, 200) });
    }
    if (funn.length) break;
  }
  return funn.sort((a, b) => a.dato.localeCompare(b.dato))[0];
}
/** Milepæler som faktisk står i teksten (ikke konstruerte). */
export function finnMilepael(tekst) {
  const t = tekst;
  let m;
  if ((m = /(?:trer|tre) i kraft (?:fra )?(\d{1,2})\. ?(januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember) (\d{4})/i.exec(t))) return { tekst: `Ikrafttredelse ${m[1]}. ${m[2]} ${m[3]}`, dato: `${m[3]}-${MÅNED[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}` };
  if ((m = /(?:frist|innen|senest)(?: for [a-zæøå ]{3,30})? (?:den )?(\d{1,2})\. ?(januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember) (\d{4})/i.exec(t))) return { tekst: `Frist ${m[1]}. ${m[2]} ${m[3]}`, dato: `${m[3]}-${MÅNED[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}` };
  if ((m = /(?:fra|med virkning fra) 1\. ?(januar|juli) (\d{4})/i.exec(t))) return { tekst: `Fra 1. ${m[1]} ${m[2]}`, dato: `${m[2]}-${MÅNED[m[1].toLowerCase()]}-01` };
  // Varslede tidsperioder får ingen konstruert dato («høsten 2026» er ikke 15. desember)
  if ((m = /(?:innen|i løpet av|før) (?:utgangen av )?(\d{4})/i.exec(t)) && +m[1] > 2000 && +m[1] < 2100) return { tekst: `Innen ${m[1]}`, periode: m[1], omtrentlig: true };
  if ((m = /(våren|sommeren|høsten|vinteren) (\d{4})/i.exec(t))) return { tekst: `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}`, periode: m[2], omtrentlig: true };
  if (/legges? (?:fram|frem) for stortinget|fremme (?:en )?(?:lov)?proposisjon|fremme forslag for stortinget/i.test(t)) return { tekst: 'Varslet framlegg for Stortinget (uten dato)' };
  if (/sendes på høring|sende på høring|høringsnotat/i.test(t)) return { tekst: 'Varslet høring (uten dato)' };
  return undefined;
}

// Ord som ikke sier noe om innholdet (for gjentakelsessjekk)
const STOPP = new Set('og i å det som er en et til av på for med at den de ikke om har vil skal kan bør fra eller også ved seg sin sine sitt etter blir være var ble nå så mer enn alle andre denne dette disse hvor når hvordan regjeringen departementet stortinget komiteen utvalget vurdere vurderes utrede gjennomgå arbeide sørge mål ønsker sikte tar legger opp gjennom innenfor mellom slik samt både bare under over mot uten hvis dersom fordi'.split(' '));
export const kjerne = (s) => [...new Set(s.toLowerCase().replace(/[^\p{L}\d ]/gu, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOPP.has(w)).map((w) => w.slice(0, 6)))].sort();
export function likhet(a, b) {
  if (!a.length || !b.length) return 0;
  const B = new Set(b); let felles = 0;
  for (const x of a) if (B.has(x)) felles++;
  return felles / (a.length + b.length - felles);
}

const KONKRET = { vedtatt: 20, forslag: 17, horing: 15, komitemerknad: 12, anbefaling: 11, administrativ: 10, utredning: 9, opposisjon: 8, intensjon: 8, tidlig: 6 };
export const TYPENAVN = {
  intensjon: 'Politisk intensjon', utredning: 'Bestilt utredning', anbefaling: 'Faglig anbefaling', opposisjon: 'Forslag fra opposisjonen',
  komitemerknad: 'Komitémerknad', horing: 'Høringsforslag', forslag: 'Regjeringens formelle forslag', vedtatt: 'Vedtatt endring',
  administrativ: 'Administrativ gjennomføring', tidlig: 'Tidlig signal (journalpost)', innspill: 'Synspunkt fra høringsinstans',
};

/** Signaltypen avhenger både av formuleringen og av hva slags dokument den står i. */
function bestemType(regel, dok, aktør, del) {
  const dt = dok.dokType || '';
  if (regel.id === 'anmodning') return dok.kilde === 'dok8' ? 'opposisjon' : dt === 'Lovvedtak' || dt === 'Vedtak' ? 'vedtatt' : 'komitemerknad';
  if (dok.kilde === 'dok8') return 'opposisjon';
  if (dok.kilde === 'innspill') return 'innspill';
  if (dt === 'Innstilling') {
    if (regel.type === 'vedtatt') return 'vedtatt';
    // Merknader og forslag fra et mindretall som ikke omfatter regjeringspartiet(e) regnes som opposisjonens forslag
    if (regel.mindretall && !regel.regjeringsparti) return 'opposisjon';
    return 'komitemerknad';
  }
  if (dt === 'Høringsnotat' || dok.kilde === 'horing') return regel.type === 'vedtatt' ? 'vedtatt' : 'horing';
  if (['NOU', 'Forhåndsutredning', 'Evaluering', 'Studie', 'Kartlegging', 'Kunnskapsoppsummering', 'KVU/KS1/KS2', 'Områdegjennomgang', 'Riksrevisjonsrapport'].includes(dt)) {
    if (aktør === 'regjeringen' && regel.type === 'intensjon') return 'intensjon';
    return regel.type === 'utredning' && /oppdrag|mandat/.test(regel.id) ? 'utredning' : 'anbefaling';
  }
  if (['Tildelingsbrev', 'Instruks', 'Tilskuddsbrev'].includes(dt)) return regel.type === 'utredning' ? 'utredning' : 'administrativ';
  if (['Veileder', 'Retningslinjer'].includes(dt)) return 'administrativ';
  if (dt === 'Proposisjon til Stortinget' || dt === 'Proposisjon') return regel.type === 'komitemerknad' ? 'komitemerknad' : regel.type === 'anbefaling' && aktør === 'utvalg' ? 'anbefaling' : regel.type;
  if (regel.type === 'komitemerknad' && dt !== 'Innstilling') return aktør === 'utvalg' ? 'anbefaling' : 'intensjon';
  return regel.type;
}

/** Hvem som står bak utsagnet, beskrevet for leseren. Skiller regjeringens politikk, utvalg, Stortinget og eksterne. */
function avsenderRolle(dok, aktør, type) {
  if (type === 'innspill') return 'Høringsinstans (ekstern)';
  if (type === 'opposisjon') return 'Stortingsrepresentanter (forslag)';
  if (type === 'komitemerknad') return 'Stortingskomité';
  if (type === 'tidlig') return 'Forvaltningen (journalpost)';
  if (aktør === 'utvalg' || ['NOU', 'Forhåndsutredning', 'Evaluering', 'Studie', 'Kartlegging', 'Kunnskapsoppsummering', 'KVU/KS1/KS2'].includes(dok.dokType)) return aktør === 'regjeringen' ? 'Regjeringen' : 'Utvalg eller utreder (ikke regjeringens politikk)';
  if (aktør === 'riksrevisjonen' || dok.dokType === 'Riksrevisjonsrapport') return 'Riksrevisjonen';
  if (aktør === 'direktorat' || dok.avsenderType === 'direktorat') return 'Direktorat eller tilsyn';
  if (aktør === 'partene') return 'Avtaleparter';
  return 'Regjeringen';
}

const lc = (s) => s.toLowerCase();
const kutt = (s, n) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n) > n * 0.6 ? s.lastIndexOf(' ', n) : n).replace(/[,;:\s]+$/, '') + ' …');

/** Finner signaler i ett dokument. dok: { id, kilde, dokType, tittel, dato, url, avsender, avsenderType }. avsnitt: [{n, side?, kapittel, tekst, del?}] */
export function finnSignaler(dok, avsnitt, { maks = 40 } = {}) {
  const funn = [];
  if (dok.kilde === 'innspill') return funn; // eksterne innspill er ikke myndighetssignaler
  for (const a of avsnitt) {
    const ss = setninger(a.tekst);
    ss.forEach((s, si) => {
      if (s.length > 900) s = s.slice(0, 900);
      const l = lc(s);
      let regel = null, treff = '';
      for (const r of REGLER) { const m = r.rx.exec(s); if (m) { regel = r; treff = m[0]; break; } }
      if (!regel) return;
      // Bare myndighetenes egne signaler: setninger som gjengir høringsinstanser, organisasjoner eller selskaper hoppes over
      if (eksternPart(s)) return;
      const retninger = RETNING.filter(([, rx]) => rx.test(l)).map(([id]) => id);
      const dims = DIMENSJONER.filter(([, , rx]) => rx.test(l)).map(([id]) => id);
      // En intensjon uten noe som endres og uten kommersiell dimensjon er bare politisk prosa
      const endringsord = retninger.filter((r) => r !== 'gjennomgå');
      // Et anmodningsvedtak («Stortinget ber regjeringen …») er alltid et konkret signal fra Stortinget
      if (!dims.length && !endringsord.length && regel.id !== 'anmodning') return;
      if (LOVTEKNISK.test(s)) return;
      // Kontrafaktiske setninger («Om lovforslaget hadde blitt vedtatt, ville …») beskriver ikke en endring
      if (/^(?:om|hvis|dersom) [^,]{0,120}?hadde (?:blitt )?/i.test(s)) return;
      if (regel.type === 'intensjon' && !dims.length && endringsord.every((r) => r === 'utvide')) return; // «vil styrke …» uten konkret virkemiddel
      // Komiteen som bare refererer («viser til at posten omfatter …», «merker seg at …») uten noe som endres
      if (regel.id === 'komite' && !endringsord.length && BESKRIVENDE.test(treff)) return;
      // Ordinære budsjettposter (kapittel «Post 48 …») uten endring i regelverk eller ordning
      // (merknader om en konkret ordning, f.eks. CO2-kompensasjon under kap. 1800, beholdes når de ikke handler om beløp)
      if (/^(?:kap\.?|post)\s*\d/i.test(a.kapittel || '') && !endringsord.length && regel.id !== 'anmodning' && !navngittOrdning(s, dims)) return;
      const kontekst = [ss[si - 1], s, ss[si + 1]].filter(Boolean).join(' ');
      const aktør = (AKTØR.find(([, rx]) => rx.test(s)) || [])[0] || (dok.kilde === 'svar' ? 'regjeringen' : undefined);
      const partier = PARTIER.filter(([, rx]) => rx.test(a.kapittel || '') || rx.test(s.slice(0, 160))).map(([p]) => p);
      const mindretall = /^(?:disse medlemmer|dette medlem|medlemmene fra|medlemmet fra|mindretallet|et mindretall)/i.test(s) || /^(?:merknader fra|forslag fra)/i.test(a.kapittel || '') && !/komiteens|flertall/i.test(a.kapittel || '');
      const regjeringsparti = partier.some((p) => REGJERINGSPARTIER.includes(p));
      const type = bestemType({ ...regel, treff, mindretall, regjeringsparti }, dok, aktør, a.del);
      const negert = NEGASJON.test(s);
      const avvist = negert && AVVIST.test(s);
      const forbehold = FORBEHOLD.filter(([, rx]) => rx.test(s)).map(([n]) => n);
      // Bransje bare fra selve signalsetningen (nabosetninger og dokumenttittel ga altfor brede bransjer)
      const bransjer = BRANSJER.filter(([, , , rx]) => rx.test(s)).map(([id]) => id);
      const dimsKontekst = [...new Set([...dims, ...DIMENSJONER.filter(([, , rx]) => rx.test(lc(kontekst))).map(([id]) => id)])];
      const etter = s.slice(s.toLowerCase().indexOf(treff.toLowerCase()) + treff.length).replace(/^[\s,:–-]+/, '');
      const iDag = a.tekst !== s ? setninger(a.tekst).find((x) => x !== s && /(?<![\p{L}])(i dag|gjeldende|dagens|etter gjeldende rett|nåværende)(?![\p{L}])/iu.test(x)) : undefined;
      const milepael = finnMilepael(s) || finnMilepael(kontekst);
      funn.push({
        id: kortHash(`${dok.id}|${kjerne(s).join(' ')}|${s.length}`),
        dok: dok.id,
        sted: { side: a.side, kapittel: a.kapittel || undefined, avsnitt: a.n, del: a.del },
        utdrag: s,
        kontekst: kontekst !== s ? kutt(kontekst, 900) : undefined,
        tittel: kutt(s.replace(/^(?:[Dd]et er |[Ss]om (?:et )?ledd i )/, ''), 140),
        regel: regel.id, handling: treff.trim(), type, avsender: avsenderRolle(dok, aktør, type) + (dok.dokType === 'Innstilling' && partier.length && partier.length < 8 ? `: ${partier.join(', ')}` : ''),
        endring: etter ? kutt(etter, 240) : undefined,
        dagens: iDag ? kutt(iDag, 300) : undefined,
        nytt: ['forslag', 'horing', 'anbefaling', 'vedtatt'].includes(type) && !negert && !avvist ? kutt(s, 300) : undefined,
        retning: avvist || negert ? [] : [...new Set(retninger)], dimensjoner: dimsKontekst, bransjer,
        negert: negert || undefined, avvist: avvist || undefined, forbehold: forbehold.length ? forbehold : undefined,
        milepael, k: kjerne(s),
      });
    });
  }
  // Samme setning flere steder i samme dokument (sammendrag + kapittel) regnes én gang
  const sett = new Map();
  for (const f of funn) { const n = f.k.join(' '); const før = sett.get(n); if (!før || (før.sted.side || 0) > (f.sted.side || 0)) sett.set(n, f); }
  return [...sett.values()];
}

/** Prioritet (0–100) med forklaring. Tidlige signaler nedprioriteres ikke automatisk: konkrethet teller bare 20 av 100. */
export function prioriter(s, { iDag = new Date(), dokDato } = {}) {
  const sterke = /avvikl|fase ut|fasast ut|forbud|forby|krav|avgift|refusjon|konsesjon|anskaff|prisutjamning|konkurransepolitiske|samtykkebasert|monopol|enerett|tak på|begrens|prisutjevning|tilskuddssats|finansieringsmodell/i.test(s.utdrag);
  // Endring i en navngitt lov eller forskrift er kommersielt relevant selv når teksten ikke sier hvilket område den berører
  const regelverk = /(?<![\p{L}])(?:\p{L}+loven|\p{L}+lova|\p{L}+forskriften|forskrift om|lovforslag|lovendring|høringsnotat|regelverk)/iu.test(s.utdrag);
  let kommersiell = Math.min(40, Math.min(24, s.dimensjoner.length * 8) + (sterke ? 8 : 0) + (s.bransjer.length ? 8 : 0) + (regelverk ? (s.metadata ? 12 : 4) : 0));
  if (s.avvist) kommersiell = Math.round(kommersiell * 0.5);
  // Tidlige signaler nedprioriteres ikke automatisk: et utkast til høringsnotat er et konkret steg i en prosess
  const konkrethet = s.type === 'tidlig' && /utkast til (?:høringsnotat|lov|forskrift|proposisjon)|departementsforeleggelse|lovforslag|høringsbrev/i.test(s.utdrag) ? 14 : (KONKRET[s.type] ?? 8);
  let tid = 0;
  if (s.milepael?.dato) {
    const d = (new Date(s.milepael.dato) - iDag) / 864e5;
    tid = d < -30 ? 2 : d <= 90 ? 20 : d <= 365 ? 12 : 6;
  } else if (s.milepael) tid = 6;
  let nyhet = s.gjentakelse ? (s.gjentakelse.art === 'videreført' ? 10 : 0) : 20;
  if (dokDato) { const alder = (iDag - new Date(dokDato)) / 864e5; if (alder > 365) nyhet = Math.round(nyhet * 0.4); else if (alder > 120) nyhet = Math.round(nyhet * 0.7); }
  const total = Math.min(100, kommersiell + konkrethet + tid + nyhet);
  return { total, kommersiell, konkrethet, tid, nyhet };
}

/** Markerer signaler som gjentar en kjent intensjon (fra tidligere dokumenter) i stedet for å telle dem som nye. */
export function merkGjentakelser(nye, tidligere, dokDato) {
  const ut = [];
  for (const s of nye) {
    let best = null, bestL = 0;
    for (const t of tidligere) {
      if (t.dok === s.dok) continue;
      if (t.dato && dokDato && t.dato > dokDato) continue; // bare det som var kjent før
      const l = likhet(s.k, t.k);
      if (l > bestL) { bestL = l; best = t; }
    }
    if (best && bestL >= 0.5) {
      const mer = (KONKRET[s.type] ?? 0) > (KONKRET[best.type] ?? 0) + 2;
      s.gjentakelse = { av: best.id, dok: best.dok, dato: best.dato, art: mer ? 'videreført' : 'gjentatt', likhet: Math.round(bestL * 100) / 100 };
    }
    ut.push(s);
  }
  return ut;
}
