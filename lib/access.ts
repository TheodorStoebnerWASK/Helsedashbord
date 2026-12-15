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
        ? `Forventet ferdigdato (${mnd(a.dato)}) er passert. Resultat ikke registrert. Følg resultatpublisering og eventuell EMA-søknad.`
        : `Resultatet ventes ${mnd(a.dato)}. Avklar norske tilgangsplaner før eventuell søknad og bestilling.`,
      tilbud: ['Kartlegging av norsk klinisk praksis', 'KOL-kartlegging', 'Kjernebudskap om sykdom og pasientbehov'] };
  }
  if (t === 'Positiv CHMP-opinion') {
    // CHMP er en anbefaling, ikke markedsføringstillatelse. Etter ca. 67 dager er EU-vedtaket normalt fattet.
    const fersk = siden <= 90;
    const kontakt = a.vekt >= 2 && fersk;
    return { fase: 'pre', kategori: kontakt ? 'kontakt' : 'folg', tilgangslop: 'Positiv CHMP-anbefaling, ikke markedsføringstillatelse ennå',
      hvorforNa: a.vekt < 2
        ? 'Saken er allerede i Nye metoder. Avklar behov for bistand i vurderingsløpet.'
        : fersk
          ? 'Positiv CHMP-anbefaling. Ingen registrert sak i Nye metoder. Avklar norsk tilgangsløp og behov for tidlig forarbeid.'
          : 'CHMP-anbefalingen er over tre måneder gammel. EU-vedtak og norsk tilgangsstatus må kontrolleres.',
      tilbud: a.vekt >= 2 ? ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Interessentkartlegging', 'Saksmonitorering'] : ['Saksmonitorering'] };
  }
  if (t === 'Ny EU-godkjenning') {
    const fersk = siden <= 120;
    return { fase: 'pre', kategori: a.vekt >= 2 && fersk ? 'kontakt' : 'folg', tilgangslop: 'Markedsføringstillatelse i EU, norsk tilgangsløp ikke kjent',
      hvorforNa: a.vekt >= 2
        ? `Godkjent i EU${fersk ? ' nylig' : ''}. Ingen sak registrert i Nye metoder. Norsk tilgangsløp må avklares.`
        : 'Saken ligger allerede i Nye metoder.',
      tilbud: a.vekt >= 2 ? ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Interessentkartlegging', 'Koordinering med market access-teamet'] : ['Saksmonitorering'] };
  }
  if (t.startsWith('På sakslisten')) {
    const bf = /Beslutningsforum/.test(t);
    return { fase: 'under', kategori: 'kontakt', tilgangslop: 'Sykehuslegemiddel i Nye metoder',
      hvorforNa: bf ? `Beslutningsforum behandler saken ${new Date(a.dato).toLocaleDateString('nb-NO')}. Avklar beredskap for utfallet.` : `Saken er på sakslisten i Bestillerforum ${new Date(a.dato).toLocaleDateString('nb-NO')}. Avklar planlagt vurderingsløp.`,
      tilbud: bf ? ['Kommunikasjonsberedskap og politisk plan ved avslag', 'Kronikker og medieinnsalg', 'Dialog med pasientorganisasjoner'] : ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Saksmonitorering', 'Koordinering med market access-teamet'] };
  }
  if (t === 'Venter på beslutning') {
    return { fase: 'under', kategori: 'folg', tilgangslop: 'Sykehuslegemiddel i Nye metoder',
      hvorforNa: 'Metodevurderingen pågår. Avklar om norsk klinisk praksis og pasientbehov er tilstrekkelig belyst.',
      tilbud: ['Kjernebudskap om sykdom og pasientbehov', 'Roundtable', 'Saksmonitorering'] };
  }
  if (t === 'Blå resept under behandling') {
    return { fase: 'under', kategori: 'folg', tilgangslop: 'Blå resept (DMP)',
      hvorforNa: 'Refusjonsvurdering pågår hos DMP. Klokkestopp alene gir ikke grunnlag for kontakt. Vurder finansieringsløpet og eventuelt politisk behov.',
      tilbud: ['Saksmonitorering', 'Politisk analyse'] };
  }
  if (t === 'Ikke innført') {
    const fersk = siden <= 120;
    return { fase: 'etter', kategori: fersk ? 'kontakt' : 'folg', tilgangslop: 'Sykehuslegemiddel i Nye metoder',
      hvorforNa: fersk
        ? 'Legemiddelet er ikke innført for den aktuelle indikasjonen. Avklar avslagsgrunnlaget og planene videre. Vurder behov for avslagsanalyse og kommunikasjonsberedskap.'
        : 'Avslaget er over fire måneder gammelt. Følg eventuell ny pris, indikasjon eller behandling.',
      tilbud: ['Analyse av tidligere metodevurderinger og avslagsbegrunnelser', 'Pasienthistorier', 'Kommunikasjonsberedskap og politisk plan ved avslag'] };
  }
  if (t === 'Avslag blå resept') {
    const fersk = siden <= 180;
    return { fase: 'etter', kategori: fersk ? 'politisk' : 'folg', tilgangslop: 'Blå resept (DMP)',
      hvorforNa: fersk
        ? 'Avslag på blå resept. Avklar grunnlaget og eventuell ny søknad eller politisk finansieringsprosess.'
        : 'Eldre avslag. Følg eventuell ny søknad eller politisk utvikling.',
      tilbud: ['Politisk analyse', 'Budsjettinnspill', 'Pasienthistorier'] };
  }
  if (t === 'Blå resept avgjort') return { fase: 'etter', kategori: 'folg', tilgangslop: 'Blå resept (DMP)', hvorforNa: 'Avgjort. Til orientering.', tilbud: [] };
  if (t === 'Politisk sak') return { fase: 'politisk', kategori: 'politisk', tilgangslop: 'Politisk og budsjettmessig', hvorforNa: a.tekst, tilbud: ['Politisk strategi', 'Høringsinnspill', 'Møter med beslutningstakere'] };
  return { fase: 'under', kategori: 'folg', tilgangslop: '', hvorforNa: '', tilbud: [] };
}

/** Rekkefølge for en anledning: kategori først, deretter regelvekten og hvor aktuell den er */
export function accessPoeng(a: Anledning, v: AccessVurdering) {
  const d = dager(a.dato);
  const aktuell = Number.isNaN(d) ? 1 : d >= 0 ? (d <= 60 ? 1.3 : 1) : (-d <= 30 ? 1.3 : -d <= 180 ? 1 : 0.7);
  return KATEGORI_VEKT[v.kategori] * 2 + a.vekt * aktuell;
}
