// Kvalitetsregler som brukes når signalene vises (krever ingen ny analyse av dokumentene):
//  - kort, forståelig tittel som beskriver endringen (KI-tittel brukes når den finnes)
//  - historisk omtale: setningen viser til et eldre forslag eller dokument, og er ikke et nytt signal
//  - budsjettbevilgning: ordinære bevilgninger uten endring i regelverk eller ordning er ikke salgsmuligheter
//  - prosess: signaler om samme lov, forskrift eller ordning samles
//  - kategori: poengsummen vises som «Bør vurderes raskt», «Relevant for oppfølging» eller «Følg utviklingen»
import type { Signal } from './typer';

const MND: Record<string, string> = { januar: '01', februar: '02', mars: '03', april: '04', mai: '05', juni: '06', juli: '07', august: '08', september: '09', oktober: '10', november: '11', desember: '12' };

// Navngitt regelverk eller ordning i setningen (gir både tittel og prosess)
const OBJEKT = /(?<![\p{L}])((?:[\p{Lu}\p{Ll}][\p{L}-]{2,}(?:loven|lova|forskriften|forskrifta|ordningen|ordninga|avgiften|avgifta|skatten|skatta|direktivet|forordningen|regelverket|reglene|tilskuddet|tilskotet|støtten|programmet|modellen|systemet|kravene))|lov om [\p{L} -]{3,60}?(?=[,.;:(]| og | som | for å |$)|forskrift om [\p{L} -]{3,60}?(?=[,.;:(]| og | som |$))/u;
const RETNINGSORD: Record<string, string> = { innføre: 'innføre', endre: 'endre', utvide: 'utvide', begrense: 'stramme inn', avvikle: 'avvikle', harmonisere: 'gjennomføre EU-regler i', 'gjennomgå': 'gjennomgå' };
const SUBSTANTIV: Record<string, string> = { innføre: 'Ny regulering:', endre: 'Endring i', utvide: 'Utvidelse av', begrense: 'Innstramming i', avvikle: 'Avvikling av', harmonisere: 'Gjennomføring av EU-regler i', 'gjennomgå': 'Gjennomgang av' };
const stor = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const kutt = (t: string, n = 110) => (t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n) > n * 0.6 ? t.lastIndexOf(' ', n) : n).replace(/[,;:\s]+$/, '') + ' …');

export function objekt(s: Pick<Signal, 'utdrag'>): string | undefined {
  const m = OBJEKT.exec(s.utdrag);
  return m ? m[1].trim().replace(/\s+/g, ' ') : undefined;
}

const VERBRX: Record<string, RegExp> = {
  innføre: /innfør|etabler|nye? krav|plikt|forbud|ny ordning/i, endre: /endr|omlegg|legge om|revider|reform|moderniser/i, utvide: /utvid|øk|styrk|lemp|forenkl/i,
  begrense: /begrens|innskrenk|stramm|skjerp|forby|redusere|kutt/i, avvikle: /avvikl|fjern|opphev|utfas|avskaff/i, harmonisere: /gjennomfør|implementer|direktiv|forordning/i, gjennomgå: /gjennomg|evaluer|utred|vurder/i,
};
// Hvem som sier det: subjektet først i setningen når det er en myndighet eller et utvalg
const SUBJEKT = /^([\p{Lu}][\p{L}-]*(?:\s(?:og|for|i|fra|med|[\p{L}-]+)){0,5}?)\s(?:foreslår|anbefaler|vil|går inn for|tar sikte på|skal|legger opp til|har vedtatt)(?![\p{L}])/u;
const MYNDIG = /departement|regjering|stortinget|komite|flertall|mindretall|medlem|direktorat|tilsyn|utvalg|ekspertgruppe|arbeidsgruppe|panel|\bNVE\b|\bRME\b|\bNav\b|Kystverket|Enova|Statnett|Riksrevisjon|kommisjon|etaten|Statsforvalter|Forsvarsmateriell/iu;

/** Kort tittel som beskriver endringen. Bruker KI-tittel når den finnes. */
export function lagTittel(s: Signal): string {
  if (s.ki?.tittel) return s.ki.tittel;
  if (s.metadata) return kutt(s.tittel, 130); // høringer og journalposter har allerede en tittel som beskriver saken
  // Uten nummerering og budsjettoverskrifter («3 », «Post 71 Næringsfremme, kan overføres, …»)
  const t = s.utdrag.replace(/^«|»$/g, '').replace(/\s+/g, ' ').replace(/^(?:\(?\d+(?:\.\d+)*\)?\.?\s+|[-•]\s*)/u, '')
    .replace(/^(?:Kap\.\s*\d+\s*)?Post\s*\d+\s+[^.]*?(?:kan (?:overføres|nyttes)[^,]*,\s*)+(?:kan nyttes under (?:kap\.\s*\d+,\s*)?post\s*\d+\s*)?/iu, '');
  // «Stortinget ber regjeringen …»: selve anmodningen er den beste tittelen
  const ber = /ber regjering(?:en|a) (?:om å )?(.{10,})/i.exec(t);
  if (ber) return kutt(`Stortinget ber regjeringen ${ber[1].replace(/[.»]+$/, '')}`, 120);
  // «… lovforslaget inneholder forslag til nedjustering av gebyret for …» → «Forslag om nedjustering av gebyret for …»
  const fs = /(?:^|\s)forslag (?:til|om) (?!lovendringer som|endringer i loven som)(.{12,})/iu.exec(t);
  if (fs) {
    const np = fs[1].split(/,|;| etter (?=[\p{L}-]+(?:loven|lova|forskriften))| som følge av | slik at | med sikte på |\.\s/u)[0].replace(/[.»]+$/, '').trim();
    if (np.length >= 12) return kutt(`Forslag om ${np}`, 110);
  }
  const sub = SUBJEKT.exec(t);
  const hvem = sub && MYNDIG.test(sub[1]) ? sub[1] : s.type === 'komitemerknad' ? 'Komiteen' : s.type === 'opposisjon' ? 'Opposisjonen' : s.type === 'vedtatt' ? 'Stortinget' : /departement|regjering/i.test(s.avsender || '') ? s.avsender.replace(/\s*\(.*\)$/, '') : s.type === 'utredning' || s.type === 'anbefaling' ? 'Utredningen' : 'Regjeringen';
  const obj = objekt(s);
  if (obj) {
    // Verbet brukes bare når det faktisk står i setningen før regelverket; ellers nøytralt «om»
    const foran = t.slice(Math.max(0, t.indexOf(obj) - 70), t.indexOf(obj));
    const r = (['avvikle', 'begrense', 'innføre', 'harmonisere', 'utvide', 'endre', 'gjennomgå'] as const).find((x) => s.retning.includes(x) && VERBRX[x].test(foran));
    const forslag = s.type === 'vedtatt' ? ' har vedtatt å' : /foreslår|forslag|vil|skal|tar sikte|går inn for|ber om/i.test(t) ? ( s.type === 'intensjon' || s.type === 'administrativ' ? ' vil' : ' foreslår å') : '';
    // Avsender og verb settes bare sammen når myndigheten faktisk er subjektet i setningen
    if (r && forslag && sub && MYNDIG.test(sub[1])) return kutt(stor(`${hvem}${forslag} ${RETNINGSORD[r]} ${obj}`), 120);
    // Uten tydelig forslagsverb: substantivform («Endring i kvalifikasjonsforskriften»), uten å legge ord i munnen på avsenderen
    if (r) return kutt(`${SUBSTANTIV[r]} ${obj}`, 120);
  }
  // Ellers: setningen selv, gjort aktiv der avsenderen er underforstått («Det foreslås at …» → «Regjeringen foreslår at …»)
  if (sub && MYNDIG.test(sub[1])) return kutt(stor(t), 120);
  const AKTIV: Record<string, string> = { 'foreslås': 'foreslår', anbefales: 'anbefaler', vurderes: 'vurderer', 'tas sikte på': 'tar sikte på', 'legges opp til': 'legger opp til' };
  const t2 = t.replace(/^Det (foreslås|anbefales|vurderes|tas sikte på|legges opp til)(?![\p{L}])(?: også)?/iu, (_, v: string) => `${hvem} ${AKTIV[v.toLowerCase()]}`)
    .replace(/^(?:Jeg|Vi) (vil|skal|foreslår|mener|har|tar sikte på|legger opp til)(?![\p{L}])/u, (_, v: string) => `${/svar|spørsmål/i.test(s.kilde) ? 'Statsråden' : hvem} ${v}`);
  return kutt(stor(t2), 120);
}

/** Setningen viser til et eldre dokument eller forslag (f.eks. «høringsnotat av 25. mai 2007»). Lovhenvisninger («lov 29. juni 2007 nr. 75») teller ikke. */
export function historisk(s: Pick<Signal, 'utdrag' | 'dato' | 'funnet'>): { aar: number; dato?: string } | null {
  const dokAar = Number((s.dato || s.funnet || '').slice(0, 4)) || new Date().getFullYear();
  const t = s.utdrag.replace(/(?:lov|forskrift)(?:en)? (?:av )?\d{1,2}\. \p{L}+ (?:19|20)\d{2} nr\.? ?\d+/giu, '');
  const rx = /(høringsnotat|høringsbrev|høring|forslag|proposisjon|prop\.|stortingsmelding|melding|NOU|rapport|utredning|brev|vedtak|avtale|anmodningsvedtak|innstilling)\w*[^.]{0,40}?(?:av|fra|i|datert) (?:(\d{1,2})\. (\p{L}+) )?((?:19|20)\d{2})/iu;
  const m = rx.exec(t);
  if (m) {
    const aar = Number(m[4]);
    if (aar <= dokAar - 2) return { aar, dato: m[2] && MND[m[3]?.toLowerCase()] ? `${aar}-${MND[m[3].toLowerCase()]}-${m[2].padStart(2, '0')}` : String(aar) };
  }
  // «Vedtak nr. 726, 2. mars 2021», «Stortinget vedtok i forbindelse med statsbudsjettet for 2024 …»
  const v = /vedtak nr\.?\s*\d+,?\s*(\d{1,2})\. (\p{L}+) ((?:19|20)\d{2})/iu.exec(t);
  if (v && Number(v[3]) <= dokAar - 2) return { aar: Number(v[3]), dato: MND[v[2].toLowerCase()] ? `${v[3]}-${MND[v[2].toLowerCase()]}-${v[1].padStart(2, '0')}` : v[3] };
  const v2 = /Stortinget vedtok[^.]{0,60}?(?:for|i) ((?:19|20)\d{2})/u.exec(t);
  if (v2 && Number(v2[1]) <= dokAar - 2) return { aar: Number(v2[1]), dato: v2[1] };
  const i = /(?:^|[,;] |\bog )i ((?:19|20)\d{2}) (?:ble|vedtok|innførte|foreslo|la|kom|fikk|bestemte)/iu.exec(t) || /(?:sendte|la fram|la frem|fremmet|varslet|vedtok|innførte|foreslo|behandlet)\s+(?:\S+\s+){0,3}?i ((?:19|20)\d{2})/iu.exec(t) || /\b(?:daværende|den gang|tidligere regjering)\b[^.]{0,60}?((?:19|20)\d{2})/iu.exec(t);
  if (i && Number(i[1]) <= dokAar - 2) return { aar: Number(i[1]), dato: i[1] };
  // Beskrivelse av noe som skjedde tidligere: «siden de ble vedtatt i 1917», «høsten 2017 … ble det gjennomført en runde»
  const g = /(?:ble|har blitt|var|er blitt) (?:\S+\s+){0,2}?(?:gjennomført|benyttet|innført|vedtatt|etablert|tildelt|endret)\s+(?:\S+\s+){0,3}?(?:i|høsten|våren|sommeren|vinteren) ((?:18|19|20)\d{2})/iu.exec(t)
    || /(?:i|høsten|våren|sommeren|vinteren) ((?:18|19|20)\d{2})[^.]{0,60}?(?:ble|var) (?:\S+\s+){0,3}?(?:gjennomført|benyttet|innført|vedtatt|tildelt)/iu.exec(t);
  if (g && Number(g[1]) <= dokAar - 2) return { aar: Number(g[1]), dato: g[1] };
  return null;
}

const BEVILGNING = /(?<![\p{L}])(?:bevilg\w*|løyving\w*|kap\.\s*\d{3,4}|post\s*\d{2}(?!\p{L})|(?:mill(?:ioner|\.)?|mrd\.?|milliarder) kroner)/iu;
const REGELVERK = /(?<![\p{L}])(?:lov(?:en|endring)?|forskrift|regelverk|krav|konsesjon|tilskuddsordning|ordning(?:en)? for|kriterier|vilkår|avgift|skatt|forbud|plikt)/iu;
/** Ordinær budsjettbevilgning uten endring i regelverk, krav eller ordning */
export function budsjett(s: Pick<Signal, 'utdrag'> & { regel?: string }): boolean {
  // «Distriktstilskuddene til melk økes innenfor en ramme på 30 mill. kroner» er en endring i en ordning, ikke en bevilgningslinje
  if (s.regel === 'endringsvedtak') return false;
  if (!BEVILGNING.test(s.utdrag)) return false;
  const uten = s.utdrag.replace(BEVILGNING, '');
  return !REGELVERK.test(uten) || /^[^.]*(?:foreslår|bevilger|øker|reduserer|viderefører)[^.]*(?:bevilgning|løyving|mill|mrd)/iu.test(s.utdrag) && !/(?:endring|ny|nytt|innføre|avvikle)\s+(?:i\s+)?(?:lov|forskrift|ordning|krav|vilkår)/iu.test(s.utdrag);
}

/** Nøkkel for politisk prosess: samme navngitte regelverk eller ordning */
// Generelle ord som ikke peker ut ett konkret tiltak. To signaler om «tilskuddsordningen» kan gjelde helt ulike ordninger,
// så de grupperes ikke på ordet alene.
const GENERELL = /^(?:tilskudds?ordning|støtteordning|kompensasjonsordning|ordning|tilskudd|tilskot|støtte|program|system|modell|regelverk|regle|krav|avgift|skatt|direktiv|forordning|lov|forskrift|finansieringsordning|refusjonsordning|søknadsordning|ny ordning|denne ordning|dagens ordning|nåværende ordning|eksisterende ordning)$/;
export function prosess(s: Signal): string | undefined {
  const o = objekt(s);
  if (!o) return undefined;
  const n = o.toLowerCase().replace(/^lov om /, 'lov om ').replace(/(?:en|a|et)$/, '');
  return GENERELL.test(n) ? undefined : n;
}

/** Kategoriene i grensesnittet. «Venter på analyse» brukes for signaler som kan være viktige, men der den
 *  kontekstuelle analysen ikke er gjort: de skal ikke merkes «Bør vurderes raskt» på regelgrunnlag alene. */
export type Kategori = 'raskt' | 'oppfolging' | 'folg' | 'venter';
export const KATEGORINAVN: Record<Kategori, string> = { raskt: 'Bør vurderes raskt', oppfolging: 'Relevant for oppfølging', folg: 'Følg utviklingen', venter: 'Venter på analyse' };
