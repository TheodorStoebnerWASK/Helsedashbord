// Access-vurdering av én anledning (WA Helse): fase i tilgangsløpet, kategori for salgsoppfølging, hvorfor kontakte nå og
// hva WA konkret kan tilby (høyst tre tjenester fra Access-modellen, config/ki/access-modell.json). Ren regelkode: brukes
// på hver sidevisning uten KI. KI-agenten kan senere skrive mer presise formuleringer for de viktigste selskapene, men
// regelvurderingen står alltid som grunnlag.
import modell from '@/config/ki/access-modell.json';
import type { Anledning } from './selskapsanalyse';

export type AccessFase = 'pre' | 'under' | 'etter' | 'politisk';
export type Kategori = 'kontakt' | 'tidlig' | 'politisk' | 'folg';
export const FASE_NAVN: Record<AccessFase, string> = modell.faser as Record<AccessFase, string>;
export const KATEGORI_NAVN: Record<Kategori, string> = modell.kategorier as Record<Kategori, string>;
/** Rekkefølge i rangeringen: tidlige muligheter kan gå foran gamle avslag */
export const KATEGORI_VEKT: Record<Kategori, number> = { kontakt: 4, tidlig: 3, politisk: 3, folg: 1 };

/** Alle tjenestenavn i katalogen, for validering av forslag fra KI-agenten */
export const TJENESTER = new Set(Object.values(modell.tjenester).flatMap((t) => t.liste));

export interface AccessVurdering { fase: AccessFase; kategori: Kategori; hvorforNa: string; tilbud: string[]; tilgangslop: string }

const DAG = 864e5;
const dager = (iso: string) => (iso ? Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(new Date().toISOString().slice(0, 10))) / DAG) : NaN);
const mnd = (iso: string) => new Date(iso).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });

export function accessVurdering(a: Anledning): AccessVurdering {
  const d = dager(a.dato);
  const siden = -d;
  const t = a.type;
  if (t === 'Fase 3-resultat snart') {
    const passert = d < 0;
    return { fase: 'pre', kategori: passert ? 'folg' : 'tidlig', tilgangslop: 'Før markedsføringstillatelse',
      hvorforNa: passert
        ? `Forventet ferdigdato (${mnd(a.dato)}) er passert uten kjent resultat i registeret. Følg med på publisering og EMA-søknad.`
        : `Resultatet ventes ${mnd(a.dato)}. Handlingsrommet er størst før søknad og bestilling, mens posisjonene i fagmiljøet ennå ikke er låst.`,
      tilbud: ['Kartlegging av norsk klinisk praksis', 'KOL-kartlegging', 'Kjernebudskap om sykdom og pasientbehov'] };
  }
  if (t === 'Positiv CHMP-opinion') {
    // CHMP er en anbefaling, ikke markedsføringstillatelse. Etter ca. 67 dager er EU-vedtaket normalt fattet.
    const fersk = siden <= 90;
    const kontakt = a.vekt >= 2 && fersk;
    return { fase: 'pre', kategori: kontakt ? 'kontakt' : 'folg', tilgangslop: 'Positiv CHMP-anbefaling, ikke markedsføringstillatelse ennå',
      hvorforNa: a.vekt < 2
        ? 'Saken ligger allerede i Nye metoder. Anbefalingen gir en inngang til å følge opp vurderingsløpet.'
        : fersk
          ? 'Markedsføringstillatelse i EU ventes normalt innen et par måneder, og ingen sak finnes i Nye metoder ennå. Bestillingen er første flaskehals, og forarbeidet bør starte før den.'
          : 'Anbefalingen er over tre måneder gammel, og EU-vedtaket er trolig fattet uten at det er registrert her. Ingen sak er funnet i Nye metoder; det sier ikke at selskapet ikke har startet.',
      tilbud: a.vekt >= 2 ? ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Interessentkartlegging', 'Saksmonitorering'] : ['Saksmonitorering'] };
  }
  if (t === 'Ny EU-godkjenning') {
    const fersk = siden <= 120;
    return { fase: 'pre', kategori: a.vekt >= 2 && fersk ? 'kontakt' : 'folg', tilgangslop: 'Markedsføringstillatelse i EU, norsk tilgangsløp ikke kjent',
      hvorforNa: a.vekt >= 2
        ? `Godkjent i EU${fersk ? ' nylig' : ''}, men ingen sak er funnet i Nye metoder. Det sier ikke at selskapet ikke har startet; riktig tilgangsløp (sykehus eller blå resept) må avklares.`
        : 'Saken ligger allerede i Nye metoder.',
      tilbud: a.vekt >= 2 ? ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Interessentkartlegging', 'Koordinering med market access-teamet'] : ['Saksmonitorering'] };
  }
  if (t.startsWith('På sakslisten')) {
    const bf = /Beslutningsforum/.test(t);
    return { fase: 'under', kategori: 'kontakt', tilgangslop: 'Sykehuslegemiddel i Nye metoder',
      hvorforNa: bf ? `Saken skal behandles i Beslutningsforum ${new Date(a.dato).toLocaleDateString('nb-NO')}. Beslutningen kan gi behov for kommunikasjon uansett utfall.` : `Saken er på sakslisten i Bestillerforum ${new Date(a.dato).toLocaleDateString('nb-NO')}. Bestillingen avgjør løpet videre.`,
      tilbud: bf ? ['Kommunikasjonsberedskap og politisk plan ved avslag', 'Kronikker og medieinnsalg', 'Dialog med pasientorganisasjoner'] : ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Saksmonitorering', 'Koordinering med market access-teamet'] };
  }
  if (t === 'Venter på beslutning') {
    return { fase: 'under', kategori: 'folg', tilgangslop: 'Sykehuslegemiddel i Nye metoder',
      hvorforNa: 'Metodevurderingen pågår. Arbeid mot fagmiljø og pasienter har størst effekt før vurderingen er ferdig og prisforhandlingene starter.',
      tilbud: ['Kjernebudskap om sykdom og pasientbehov', 'Roundtable', 'Saksmonitorering'] };
  }
  if (t === 'Blå resept under behandling') {
    return { fase: 'under', kategori: 'folg', tilgangslop: 'Blå resept (DMP)',
      hvorforNa: 'Refusjonssaken er under behandling hos DMP. Klokkestopp er vanlig og ikke i seg selv et problem; saken blir aktuell for oss ved avslag eller dersom den krever budsjettmessig prioritering.',
      tilbud: ['Saksmonitorering', 'Politisk analyse'] };
  }
  if (t === 'Ikke innført') {
    const fersk = siden <= 120;
    return { fase: 'etter', kategori: fersk ? 'kontakt' : 'folg', tilgangslop: 'Sykehuslegemiddel i Nye metoder',
      hvorforNa: fersk
        ? 'Avslag i Beslutningsforum begrunnes med pris, og et nytt pristilbud gir en ny runde. Perioden fram til ny behandling er inngangen til å løfte sykdomsbyrde og pasientbehov.'
        : 'Avslaget er over fire måneder gammelt. Aktuelt igjen ved nytt pristilbud, ny indikasjon eller ny behandling.',
      tilbud: ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Pasienthistorier', 'Kommunikasjonsberedskap og politisk plan ved avslag'] };
  }
  if (t === 'Avslag blå resept') {
    const fersk = siden <= 180;
    return { fase: 'etter', kategori: fersk ? 'politisk' : 'folg', tilgangslop: 'Blå resept (DMP)',
      hvorforNa: fersk
        ? 'Avslag på blå resept kan følges opp med ny søknad eller som politisk sak dersom refusjonen krever budsjettmessig prioritering.'
        : 'Avslaget er eldre. Aktuelt igjen ved ny søknad eller politisk initiativ.',
      tilbud: ['Politisk analyse', 'Budsjettinnspill', 'Pasienthistorier'] };
  }
  if (t === 'Blå resept avgjort') return { fase: 'etter', kategori: 'folg', tilgangslop: 'Blå resept (DMP)', hvorforNa: 'Saken er avgjort. Til orientering.', tilbud: [] };
  if (t === 'Politisk sak') return { fase: 'politisk', kategori: 'politisk', tilgangslop: 'Politisk og budsjettmessig', hvorforNa: a.tekst, tilbud: ['Politisk strategi', 'Høringsinnspill', 'Møter med beslutningstakere'] };
  return { fase: 'under', kategori: 'folg', tilgangslop: '', hvorforNa: '', tilbud: [] };
}

/** Rekkefølge for en anledning: kategori først, deretter regelvekten og hvor aktuell den er */
export function accessPoeng(a: Anledning, v: AccessVurdering) {
  const d = dager(a.dato);
  const aktuell = Number.isNaN(d) ? 1 : d >= 0 ? (d <= 60 ? 1.3 : 1) : (-d <= 30 ? 1.3 : -d <= 180 ? 1 : 0.7);
  return KATEGORI_VEKT[v.kategori] * 2 + a.vekt * aktuell;
}
