export type ElementType = 'skriftlig' | 'muntlig' | 'interpellasjon' | 'sak' | 'horing' | 'regjering';

export interface Element {
  id: string;
  type: ElementType;
  tittel: string;
  sesjon: string;
  dato?: string;
  url?: string;
  direkte?: boolean;
  // spørsmål
  fra?: string;
  til?: string;
  tilId?: string;
  besvartDato?: string;
  besvartAv?: string;
  /** Statsråden som svarte (person-id hos Stortinget) */
  besvartAvId?: string;
  nr?: number;
  // sak
  fullTittel?: string;
  henvisning?: string;
  komite?: string;
  status?: string;
  sakType?: string;
  dokType?: string;
  /** Departementet (regjeringen.no-eier) når dashbordet følger flere */
  dep?: number;
  forslagstillere?: string[];
  saksordforere?: string[];
  emner?: string[];
  // høring
  frister?: { sendt?: string; horingsfrist?: string; horing?: string; avgivelsesfrist?: string; avgitt?: string };
  horingStatus?: string;
  skriftlig?: boolean;
  frist?: string;
  tider?: { tid: string; sted?: string }[];
  saker?: number[];
  // regjering
  beskrivelse?: string;
  // klassifisering
  kategori: string;
  temaer: string[];
  undertemaer?: string[];
  stikkord?: string[];
  storEndring?: boolean;
  begrunnelse?: string;
  kilde: 'ki' | 'regel';
}

export interface Person {
  navn: string;
  parti?: string;
  fylke?: string;
  kjonn?: string;
  vara?: boolean;
  komiteer?: string[];
  aktiv?: boolean;
  epost?: string;
}

/** Én personlig votering. p = partienes standpunkt: 1 for, -1 mot (mangler = ikke standpunkt). */
export interface Votering { s: number; id: number; t?: string; ty: 'innstilling' | 'forslag' | 'annet'; tema?: string; p: Record<string, 1 | -1>; /** 1 = vedtatt, 0 = forkastet (mangler i eldre data) */ v?: 0 | 1 }

export interface HodPerson { navn: string; rolle: string; id?: string; sortering?: number; parti?: string; fra?: string; bilde?: string; statsraad?: boolean; dep?: string; departement?: string; for?: string; url?: string; under?: string; radgiver?: boolean; merknad?: string }

export interface Kategori { id: string; navn: string; farge: string }
export interface Tema { id: string; navn: string; kategori: string; komite?: string; undertemaer?: { id: string; navn: string }[] }

export interface Data {
  meta: {
    oppdatert: string;
    sesjoner: string[];
    innevaerende: string;
    periode: string;
    perioder?: { id: string; navn: string; fra: string; til: string; start: string; historisk?: boolean }[];
    ki: string;
    kiAndel: number;
    antall: Record<ElementType, number>;
    /** WA Public Affairs: antall elementer fra tidligere perioder som hentes separat (/api/pa/data/eldre) */
    eldre?: number;
    /** Antall voteringer som hentes separat (/api/…/data/voteringer) */
    voteringer?: number;
  };
  taksonomi: { kategorier: Kategori[]; temaer: Tema[] };
  komite: { id: string; navn: string; medlemmer: string[]; roller: Record<string, string> };
  komiteNavn: Record<string, string>;
  /** WA Helse: alle verv i komiteen med datoer (fra Stortingets kodede biografier) */
  komiteHistorikk?: { p: string; v: string; f?: string; t?: string; per?: string }[];
  /** WA Helse: komitéverv (og regjeringsfravær, k = 'REGJ') per person */
  verv?: Record<string, { k: string; v: string; f?: string; t?: string }[]>;
  /** WA Helse: parti per stortingsperiode */
  partiPer?: Record<string, Record<string, string>>;
  /** WA Helse: statsrådene som har svart på helsespørsmål, med tittel og første og siste svardato */
  statsrader?: { id: string; navn: string; tittel: string; fra: string; til: string; antall: number }[];
  voteringSaker?: Record<string, { tittel: string; sesjon: string; komite?: string; helse?: boolean; kategori?: string; temaer?: string[] }>;
  voteringer?: Votering[];
  kalender?: { salen: { dato: string; sakId?: number; tekst: string; henvisning?: string; komite?: string; nr?: string }[]; faste?: FastProsess[] };
  overvaking?: Overvakingsliste[];
  nyhetskilder?: Nyhetskilde[];
  hod?: { personer: HodPerson[]; kilde?: string; sistKontrollert?: string };
  personer: Record<string, Person>;
  elementer: Element[];
}

export const SPORSMAL_TYPER: ElementType[] = ['skriftlig', 'muntlig', 'interpellasjon'];

export const TYPE_NAVN: Record<ElementType, string> = {
  skriftlig: 'Skriftlig spørsmål',
  muntlig: 'Spørretime',
  interpellasjon: 'Interpellasjon',
  sak: 'Sak',
  horing: 'Høring',
  regjering: 'Regjeringen',
};

// ---------- Høringsinnspill (data/innspill.json) ----------
export interface Innspill { id: string; org: string; tittel: string; dato: string; tekst: string; lengde: number }
export interface Deltaker { org: string; tid: string; personer: string[] }
export type InnspillData = Record<string, { status?: string; innspill: Innspill[]; deltakere: Deltaker[]; utilgjengelig?: boolean }>;

// ---------- Debatter (data/debatter.json) ----------
export interface Innlegg { p?: string; navn: string; parti?: string; tid?: string; type: 'innlegg' | 'replikk'; tekst: string; lengde: number }
export interface Debattdel { type: 'sak' | 'spørretime'; sakId?: number; tittel: string; innlegg: Innlegg[]; kategori?: string; temaer?: string[]; undertemaer?: string[] }
export type DebattData = Record<string, { sesjon: string; dato?: string; tittel: string; komplett: boolean; deler: Debattdel[] }>;

export interface Overvakingsliste { id: string; navn: string; kunde?: string; beskrivelse?: string; ord: string[] }

// Nyhetsstrøm: url → artikkel (korte nøkler for å holde filen liten)
export interface Nyhet { k: string; t: string; i?: string; d: string; s?: string; p?: boolean; kat?: string | null; tem?: string[]; und?: string[]; se?: boolean; om?: 'norsk' | 'internasjonal' | 'ovrige' }
export type NyhetData = Record<string, Nyhet>;
export interface Nyhetskilde { id: string; navn: string; type: 'medie' | 'etat'; status?: { ok: boolean; funnet?: number; nye?: number; feil?: string } }

// Access
export interface MetodeSak { sak?: string; ider: string[]; tittel: string; beslutning: string; status: string }
export interface ForumMote { dato: string; skannet?: boolean; sakslisteSaker?: { ider: string[]; tittel: string }[]; dokumenter: { saksliste?: string; sakspapirer?: string; protokoll?: string }; saker?: MetodeSak[] }
export interface EmaHendelse {
  navn: string; virkestoff?: string; url?: string; omrade: string[]; innehaver?: string; atc?: string; indikasjon?: string;
  orphan?: boolean; prime?: boolean; betinget?: boolean; biotilsvarende?: boolean; generisk?: boolean; atmp?: boolean;
  type: 'opinion' | 'godkjent' | 'avslag' | 'trukket'; dato: string; status: string; nm?: string[];
}
export interface Metode { tittel: string; selskap?: string; legemiddel?: string; h: { f: 'bf' | 'bsf'; d: string; s: string; b: string; u?: string }[] }
/** KI-vurdering av en beslutning i Beslutningsforum (WA Helse), laget i radarkjøringen */
export interface AccessKi { ingenFunn: boolean; grunn?: string; overskrift: string; konsekvenser: string; behov: string; tidspunkt: string; prioritet: 'høy' | 'middels' | 'lav'; prioritetGrunn: string; sikkerhet: string; usikkerhet: { fakta: string; mulig: string; vurdering: string }; dato: string; varsle: boolean }
export interface AccessData {
  ki?: Record<string, AccessKi>;
  oppdatert?: string; ema?: EmaHendelse[]; emaRegister?: { n: string; v?: string; i?: string; s?: string; u?: string }[]; beslutningsforum?: ForumMote[]; bestillerforum?: ForumMote[]; moteplan?: { beslutningsforum: string[]; kilde: string; hentet: string };
  blaresept?: BlaResept; metoder?: Record<string, Metode>;
}

// Marked: selskaper fra Brønnøysund, studier fra ClinicalTrials.gov
export interface Regnskap { aar: number; valuta: string; omsetning: number | null; driftsresultat: number | null; resultat: number | null }
export interface Studie { id: string; t: string; tilstand: string[]; legemiddel: string[]; status: string; ferdig?: string; norge?: boolean; norden?: boolean }
export interface Selskap {
  orgnr?: string; nokkel: string; navn: string; sektor: string; domene?: string; match?: string; sponsor?: string;
  offisieltNavn?: string; formaal?: string; ledelse?: { dagligLeder?: string; styreleder?: string }; gruppe?: string; ansatte?: number | null; form?: string; bransje?: string; kommune?: string; stiftet?: string; hjemmeside?: string;
  regnskap?: Regnskap[]; omsetningNok?: number | null; logo?: string | null; studier?: Studie[];
  /** Lagt til av teamet i dashbordet (lagres privat i Vercel Blob, ikke i repoet) */
  lagtTil?: { av: string; dato: string };
  /** WA Maritim og WA Kritisk infrastruktur: underkategori, eierskap, kort om og om selskapet også står i det andre dashbordet */
  under?: string; eierskap?: string; om?: string; ogsaI?: string;
}
export interface MarkedData { oppdatert?: string; sektorer: { id: string; navn: string; kategori: string }[]; selskaper: Selskap[] }

// Blå resept (folketrygden) fra DMP
export interface BlaReseptSak { preparat: string; indikasjon?: string; sykdom?: string; firma?: string; status?: string; mt?: string | null; akseptert?: string | null; avsluttet?: string | null; dager?: number | null }
export interface BlaReseptVurdering { produkt: string; virkestoff?: string; indikasjon?: string; aar?: number | null; kommentar?: string; nm?: string; lenke?: string }
export interface BlaResept { kilde: string; hentet: string; status: BlaReseptSak[]; vurderinger: BlaReseptVurdering[]; statusFil?: string; oversiktFil?: string }

// Kundestatus og notater (delt i teamet, lagret i Vercel Blob)
export type KundeStatus = 'kunde' | 'prospekt' | 'tidligere';
export interface KundeNotat { id: string; tekst: string; av: string; dato: string }
/** Møte med et selskap. dato er YYYY-MM-DD, tid er HH:MM. */
export interface KundeMote { id: string; dato: string; tid?: string; tema: string; deltakere?: string; ansvarlig?: string; sted?: string; av: string; opprettet: string;
  /** Deltakere fra selskapet (valgfritt) og neste steg etter møtet (valgfritt) */
  eksterne?: string; nesteSteg?: string }
export interface KundeKontakt { id: string; navn: string; rolle?: string; epost?: string; mobil?: string; av?: string; endret?: string }
export type PitchFase = 'aktuell' | 'kontaktet' | 'mote' | 'avholdt' | 'tilbud' | 'vunnet' | 'vent' | 'ikke-na';
export interface KundeInfo {
  status?: KundeStatus; kontakt?: string; ansvarlig?: string; kontakter?: KundeKontakt[];
  /** Bare for egne selskaper som ikke står i Marked-listen (nøkkel «egen-…») */
  navn?: string; sektor?: string;
  /** Eget selskap lagt inn i selskapsregisteret (beholdes selv uten salgsfelt) */
  iRegisteret?: boolean;
  fase?: PitchFase; sistKontakt?: string; avtaltMote?: string;
  /** Eldre fritekstfelt. Vises fortsatt som «Tidligere kommentar»; nye registreringer bruker nesteSteg. */
  kommentar?: string;
  /** Når kommentaren ble skrevet (YYYY-MM-DD) og av hvem. Mangler på kommentarer lagret før dette ble registrert. */
  kommentarDato?: string; kommentarAv?: string;
  /** Neste steg i salgsarbeidet og dato for neste oppfølging (YYYY-MM-DD) */
  nesteSteg?: string; nesteDato?: string;
  /** Salgsmuligheter teamet har vurdert eller avvist (id → vurdering). Selve hendelsen beholdes. */
  muligheter?: Record<string, { s: 'vurdert' | 'avvist'; av: string; dato: string }>;
  /** Fra pitchlistene for maritim og kritisk infrastruktur */
  vinkel?: string; merknad?: string;
  notater: KundeNotat[]; moter?: KundeMote[]; endret?: string; endretAv?: string }
export interface KundeData { aktivert: boolean; kunder: Record<string, KundeInfo>; feil?: string }

/** Fast årlig prosess i sektoren (kvoteråd, forhandlinger, internasjonale møter, rapporteringsfrister). Fra config/<sektor>/faste-prosesser.json. */
export interface FastProsess {
  id: string; tittel: string; mnd: number; dag?: number; tilMnd?: number;
  hyppighet: 'årlig' | 'partall' | 'oddetall'; type: string; nivaa: string; hvem: string; hvorfor: string; url?: string;
}
