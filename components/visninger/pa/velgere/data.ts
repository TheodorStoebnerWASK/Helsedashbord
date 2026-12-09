// Datalaget for fanen Velgerne: rapporttabellene (valgforskningen) og SSB-tabellene, med hjelpere som lager grafer av dem.
import { api } from '@/lib/sektor';
import { PARTIER, partiFarge } from '@/lib/parti';
import type { Datatype, GrafSpec } from '@/lib/graf';
import { useLat } from '../../Innspill';

// ---------- Typer ----------
export interface RapportTabell {
  id: string; kilde: string; nummer: string; tittel: string; originaltittel: string; side: number; trykktSide?: number | null;
  aar: (number | string)[]; datatype: string; datakilde?: string; sporsmal?: string | null; enhet: string; prosentuering: string;
  N?: string | null; usikkerhet?: string | null; tema: string; dimensjon?: string | null; politikkomrader: string[];
  rader: string[]; kolonner: string[]; data: (number | string | null)[][]; merknad?: string | null;
}
export interface Kilde { navn: string; ref: string; lisens: string; url?: string }
export interface Tabeller { kilder: Record<string, Kilde>; saksnokkel: Record<string, string>; tabeller: RapportTabell[] }
export interface Dim { kode: string; navn: string; verdier: [string, string][] }
export interface Kube { tabell: string; tittel: string; type: Datatype; dims: Dim[]; v: (number | null)[]; oppdatert?: string; merknad?: string[] }
export interface ValgSum { partier: Record<string, string>; aar: Record<string, { land: Record<string, number>; fylker: Record<string, Record<string, number>> }> }
export interface VelgerSsb {
  hentet?: string; kilde?: string; kuber: Record<string, Kube>;
  valg: { st?: ValgSum; ko?: ValgSum; fy?: ValgSum; fyLand?: Kube; stMandater?: Record<string, Record<string, number>>; stDeltakelse?: Kube; koDeltakelse?: Kube; fyDeltakelse?: Kube };
  fylkesnavn?: Record<string, string>;
}

export function useVelgerTabeller() {
  const { data, feil } = useLat<Tabeller>(api('velgertabeller'));
  return { t: data, feil };
}
export function useVelgerSsb() {
  const { data, feil } = useLat<VelgerSsb>(api('velgerssb'));
  return { s: data && data.kuber ? data : data ? ({ kuber: {}, valg: {} } as VelgerSsb) : undefined, feil };
}

// ---------- Partier ----------
export const PARTI_REKKE = ['R', 'SV', 'A', 'Sp', 'MDG', 'KrF', 'V', 'H', 'FrP'];
export const partiNavn = (k: string) => (k === 'A' ? 'Ap' : PARTIER[k]?.kort || ({ 'Andre partier': 'Andre', 'Ingen partier / vet ikke': 'Ingen/vet ikke' } as Record<string, string>)[k] || k);
export const partiFargeV = (k: string) => (k === 'Stemte ikke' || k === 'Ikke stemt' ? '#C9C5BB' : PARTIER[k] ? partiFarge(k) : '#8A877F');
export const erParti = (k: string) => !!PARTIER[k] || ['Andre', 'Andre partier', 'INP', 'FNB', 'PF'].includes(k);
// SSB sine partikoder (statistikkbanken) til dashbordets partier. Rød Valgallianse (11) regnes som Rødt, slik SSB selv gjør i velgertabellene.
export const SSB_PARTI: Record<string, string> = { '01': 'A', '02': 'FrP', '03': 'H', '04': 'KrF', '05': 'Sp', '06': 'SV', '07': 'V', '08': 'MDG', 55: 'R', 11: 'R', 92: 'Andre' };
export const ssbParti = (k: string) => SSB_PARTI[k.replace(/^[FT]/, '')] || (k === 'IS' ? 'Stemte ikke' : undefined);

// ---------- Kilder og datatyper ----------
export const KILDEKORT: Record<string, string> = {
  KM2025: 'Bergh og Haugsgjerd (red.) 2026, Konflikt og mobilisering',
  LV2023: 'Saglie, Segaard og Christensen (red.) 2025, Lokalvalgene 2023',
  LVU2023: 'SSB Notater 2024/39, Lokalvalgundersøkelsen 2023',
  VU2021: 'SSB Rapporter 2024/27, Velgerundersøkelsen 2021',
  NV8921: 'Valgforskningsprogrammet, Nettovandringer 1989-2021',
  VKS2017: 'Valgkampstudien 2017',
};
export const tilDatatype = (d: string): Datatype => (({
  valgresultat: 'valgresultat', valgundersokelse: 'valgundersokelse', panel: 'panel', registerdata: 'registerdata', medieanalyse: 'medieanalyse',
  egen_beregning_i_rapporten: 'valgundersokelse',
} as Record<string, Datatype>)[d] || 'valgundersokelse');
export const kildeTekst = (t: RapportTabell) => `${KILDEKORT[t.kilde] || t.kilde}, ${t.nummer.toLowerCase()} (s. ${t.trykktSide ?? t.side})${t.datakilde ? `. Data: ${t.datakilde.replace(/\.$/, '')}` : ''}`;
const ENHET: Record<string, string> = { prosent: '%', prosentpoeng: 'pp' };
export const enhetKort = (e: string) => ENHET[e] || (/^prosent/.test(e) ? '%' : e.length < 12 ? e : '');
const kortMerknad = (t: RapportTabell) => {
  const deler = [t.N ? `N = ${t.N}.` : '', t.usikkerhet ? `${t.usikkerhet.replace(/\.$/, '')}.` : ''].filter(Boolean);
  return deler.join(' ') || undefined;
};
const AARSTALL = /^(1[89]|20)\d\d([-–]\d{2,4})?$/;
export const erTidsakse = (k: string[]) => k.length > 2 && k.filter((x) => AARSTALL.test(String(x))).length >= k.length - 1;
const tallEllerNull = (v: number | string | null | undefined) => (typeof v === 'number' ? v : null);

/**
 * Graf av en rapporttabell.
 * - Tidsserie (kolonner er år): linjer, én per valgt rad.
 * - Partier i kolonnene: «rad» viser én rad (f.eks. én gruppe) fordelt på partiene; «kolonne» viser ett parti fordelt på radene.
 * - Ellers: liggende stolper med valgte kolonner som serier.
 */
export function tabellSpec(t: RapportTabell, valg: { rad?: string; kolonne?: string; rader?: string[]; kolonner?: string[]; visning?: 'rad' | 'kolonne' } = {}): GrafSpec {
  const enhet = enhetKort(t.enhet);
  const felles = {
    kilde: kildeTekst(t), datatype: tilDatatype(t.datatype), enhet, merknad: kortMerknad(t),
    desimaler: t.data.flat().some((v) => typeof v === 'number' && !Number.isInteger(v)) ? 1 : undefined,
  };
  const aar = t.aar?.length ? (t.aar.length > 2 ? `${t.aar[0]}-${t.aar[t.aar.length - 1]}` : t.aar.join(' og ')) : '';
  const enhetTekst = t.enhet.charAt(0).toUpperCase() + t.enhet.slice(1);
  if (erTidsakse(t.kolonner)) {
    const rader = (valg.rader?.length ? valg.rader : t.rader.slice(0, 8)).filter((r) => t.rader.includes(r));
    const aarKol = t.kolonner.map((k, i) => [k, i] as const).filter(([k]) => AARSTALL.test(String(k)));
    return {
      id: `vt-${t.id}-${rader.join('|').slice(0, 60)}`, tittel: t.tittel, undertittel: `${enhetTekst}. ${aar}`.trim(), form: 'linje', kategorier: aarKol.map(([k]) => String(k)),
      serier: rader.map((r, i) => ({ navn: partiNavn(r), farge: erParti(r) ? partiFargeV(r) : FARGER[i % FARGER.length], data: aarKol.map(([, ki]) => tallEllerNull(t.data[t.rader.indexOf(r)][ki])) })),
      skraEtiketter: aarKol.length > 14, utenEndeEtikett: rader.length > 3 || rader.some((r) => partiNavn(r).length > 18),
      ...felles,
    };
  }
  const partiKol = t.kolonner.filter(erParti).length >= 3;
  if (partiKol) {
    const visning = valg.visning || 'rad';
    if (visning === 'rad') {
      const rad = valg.rad && t.rader.includes(valg.rad) ? valg.rad : t.rader[0];
      const ri = t.rader.indexOf(rad);
      const kol = t.kolonner.filter((k) => k !== 'Alle');
      return {
        id: `vt-${t.id}-r-${rad}`, tittel: t.rader.length > 1 ? `${t.tittel}: ${rad}` : t.tittel, undertittel: `${enhetTekst}. ${aar}`.trim(), form: 'stolpe',
        kategorier: kol.map(partiNavn), serier: [{ navn: rad, data: kol.map((k) => tallEllerNull(t.data[ri][t.kolonner.indexOf(k)])), fargerPerPunkt: kol.map(partiFargeV) }],
        ...felles,
      };
    }
    const kolonne = valg.kolonne && t.kolonner.includes(valg.kolonne) ? valg.kolonne : t.kolonner.find(erParti)!;
    const ki = t.kolonner.indexOf(kolonne);
    return {
      id: `vt-${t.id}-k-${kolonne}`, tittel: `${t.tittel}: ${partiNavn(kolonne)}`, undertittel: `${enhetTekst}. ${aar}`.trim(), form: 'liggende',
      kategorier: t.rader, serier: [{ navn: partiNavn(kolonne), data: t.rader.map((_, ri) => tallEllerNull(t.data[ri][ki])), farge: partiFargeV(kolonne) }],
      ...felles,
    };
  }
  // Partier i radene: stolper per parti for én kolonne, ellers liggende med flere kolonner
  const partiRad = t.rader.filter(erParti).length >= 3;
  // Holdningstabeller med opinionsbalanse: vis balansen (enig minus uenig) som standard, ikke svarfordelingen
  const balanse = t.kolonner.filter((k) => /^Opinionsbalanse/.test(k));
  const kolonner = (valg.kolonner?.length ? valg.kolonner : balanse.length ? balanse : t.kolonner.filter((k) => !/^(Sum|N|Standardavvik)$/.test(k)).slice(0, partiRad ? 1 : 4)).filter((k) => t.kolonner.includes(k));
  if (partiRad && kolonner.length === 1) {
    const ki = t.kolonner.indexOf(kolonner[0]);
    return {
      id: `vt-${t.id}-pk-${kolonner[0]}`, tittel: t.kolonner.length > 1 ? `${t.tittel}: ${kolonner[0]}` : t.tittel, undertittel: `${enhetTekst}. ${aar}`.trim(), form: 'stolpe',
      kategorier: t.rader.map(partiNavn), serier: [{ navn: kolonner[0], data: t.rader.map((_, ri) => tallEllerNull(t.data[ri][ki])), fargerPerPunkt: t.rader.map(partiFargeV) }],
      ...felles,
    };
  }
  return {
    id: `vt-${t.id}-${kolonner.join('|').slice(0, 60)}`, tittel: t.tittel, undertittel: `${enhetTekst}. ${aar}`.trim(), form: 'liggende',
    kategorier: t.rader.map((r) => (erParti(r) ? partiNavn(r) : r)),
    serier: kolonner.map((k, i) => ({ navn: erParti(k) ? partiNavn(k) : k, farge: erParti(k) ? partiFargeV(k) : FARGER[i % FARGER.length], data: t.rader.map((_, ri) => tallEllerNull(t.data[ri][t.kolonner.indexOf(k)])) })),
    ...felles,
  };
}
export const FARGER = ['#0A0A0A', '#3D99C7', '#E5402A', '#2E9E6E', '#DDA21A', '#8A5AB0', '#B5651D', '#7D7A74', '#C2185B', '#5D8C3A'];

// ---------- SSB-kuber ----------
/** Verdien i kuben for et valg av koder per dimensjon (alle dimensjoner må ha én kode). */
export function kubeVerdi(k: Kube, valg: Record<string, string>) {
  let idx = 0;
  for (const d of k.dims) {
    const i = d.verdier.findIndex(([kode]) => kode === valg[d.kode]);
    if (i < 0) return null;
    idx = idx * d.verdier.length + i;
  }
  return k.v[idx] ?? null;
}
export const dimNavn = (k: Kube, dim: string, kode: string) => k.dims.find((d) => d.kode === dim)?.verdier.find(([x]) => x === kode)?.[1] || kode;
/** Kodene i en dimensjon som har minst én verdi gitt de øvrige valgene (så tomme alternativer ikke vises i filtrene). */
export function kodeMedData(k: Kube, dim: string, valg: Record<string, string>, fri: string[] = []) {
  const d = k.dims.find((x) => x.kode === dim)!;
  return d.verdier.filter(([kode]) => {
    const andre = k.dims.filter((x) => x.kode !== dim && !fri.includes(x.kode));
    const frie = k.dims.filter((x) => fri.includes(x.kode) && x.kode !== dim);
    const kombiner = (i: number, v: Record<string, string>): boolean => {
      if (i === frie.length) return kubeVerdi(k, { ...valg, ...v, [dim]: kode }) != null;
      return frie[i].verdier.some(([fk]) => kombiner(i + 1, { ...v, [frie[i].kode]: fk }));
    };
    void andre;
    return kombiner(0, {});
  }).map(([kode, navn]) => ({ id: kode, navn }));
}
export const SSB_LISENS = 'Statistisk sentralbyrå, statistikkbanken (CC BY 4.0)';
export const ssbKilde = (k: Kube) => `SSB, statistikkbanken, tabell ${k.tabell}${k.type === 'valgundersokelse' ? ' (Valgundersøkelsen, ISF og SSB)' : k.type === 'registerdata' ? ' (valgdeltakelsesundersøkelsen, registerdata)' : ''}`;

// ---------- Politikkområder ----------
export const OMRADER: { id: string; navn: string; ssb?: string[]; ord: RegExp }[] = [
  { id: 'helse', navn: 'Helse', ssb: ['01'], ord: /helse|sykehus/i },
  { id: 'skatt', navn: 'Skatt og avgifter', ssb: ['05'], ord: /skatt|avgift/i },
  { id: 'okonomi', navn: 'Økonomi og arbeid', ssb: ['09'], ord: /økonomi|industri|sysselsett|arbeid|prisvekst|levekostnad/i },
  { id: 'energi', navn: 'Energi', ssb: ['15'], ord: /energi|strøm|kraft/i },
  { id: 'klima', navn: 'Miljø og klima', ssb: ['04'], ord: /miljø|klima/i },
  { id: 'forsvar', navn: 'Forsvar og utenriks', ssb: ['17'], ord: /forsvar|utenriks|sikkerhet|krig|nato/i },
  { id: 'innvandring', navn: 'Innvandring', ssb: ['07'], ord: /innvandr|integrer|asyl/i },
  { id: 'skole', navn: 'Skole og utdanning', ssb: ['02'], ord: /skole|utdanning/i },
  { id: 'eldre', navn: 'Eldre og pensjon', ssb: ['06'], ord: /eldre|pensjon/i },
  { id: 'distrikt', navn: 'Distrikt', ssb: ['10'], ord: /distrikt|sentralitet|periferi/i },
  { id: 'samferdsel', navn: 'Samferdsel', ssb: ['03'], ord: /samferdsel|vei|bompeng/i },
  { id: 'velferd', navn: 'Velferd og fordeling', ssb: ['13', '18'], ord: /velferd|fordeling|fattig|utjevning|ulikhet/i },
  { id: 'familie', navn: 'Familie og barn', ssb: ['08'], ord: /familie|barn|kontantstøtte/i },
  { id: 'kriminalitet', navn: 'Kriminalitet og justis', ssb: ['16'], ord: /kriminal|politi|justis/i },
];
/** Hører en saksetikett til området? Bruker saksnøkkelen fra rapportene og deretter nøkkelord. */
export const iOmrade = (etikett: string, omrade: string, nokkel: Record<string, string>) => {
  if (!omrade) return true;
  const o = OMRADER.find((x) => x.id === omrade);
  const n = nokkel[etikett];
  if (n && (n === omrade || (omrade === 'okonomi' && n === 'arbeid') || (omrade === 'forsvar' && n === 'utenriks'))) return true;
  return !!o?.ord.test(etikett);
};
