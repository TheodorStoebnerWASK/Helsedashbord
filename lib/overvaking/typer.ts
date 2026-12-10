// Overvåking i WA Public Affairs: felles typer for server og nettleser.

export type Kilde = 'stortinget' | 'regjeringen' | 'media';
export type Tilgang = 'personlig' | 'delt' | 'felles';
export type Felt = 'tittel' | 'ingress' | 'emneord';

/** Ett dokument i overvåkingsgrunnlaget. Bare tittel, ingress og emneord er søkbare (ikke fulltekst). */
export interface Dok {
  id: string;
  kilde: Kilde;
  /** Hvem som publiserte: «Stortinget», «regjeringen.no», «NRK» … */
  utgiver: string;
  /** Dokumenttyper (id-er fra DOKTYPER). En sak kan være både representantforslag og vedtak. */
  typer: string[];
  /** Visningsnavn for typen */
  typeNavn: string;
  dato: string;
  tittel: string;
  ingress?: string;
  emneord?: string[];
  url: string;
  /** Lenke inne i dashbordet (for eksempel saksiden) */
  intern?: string;
  kat?: string;
  dep?: number;
  komite?: string;
  fylker?: string[];
  /** Stortingets sak-id for saker, og sakene en høring gjelder */
  sakId?: number;
  saker?: number[];
  frist?: string;
}

/** Kort form av et dokument (lagres sammen med lagrede treff, i tilfelle det faller ut av datagrunnlaget). */
export type DokKort = Pick<Dok, 'id' | 'kilde' | 'utgiver' | 'typeNavn' | 'dato' | 'tittel' | 'url' | 'intern'>;
export const kort = (d: Dok): DokKort => ({ id: d.id, kilde: d.kilde, utgiver: d.utgiver, typeNavn: d.typeNavn, dato: d.dato, tittel: d.tittel, url: d.url, intern: d.intern });

export interface Filter {
  kilder?: Kilde[];
  kategorier?: string[];
  departementer?: number[];
  komiteer?: string[];
  typer?: string[];
  fylker?: string[];
}

/** Enkel utfylling. Lagres for at skjemaet kan åpnes igjen; søket kjøres alltid fra «uttrykk». */
export interface Enkel { alle: string; noen: string; frase: string; ikke: string }

export interface Sok {
  id: string;
  navn: string;
  /** Søkeuttrykket: ord, «eksakte fraser», AND/OR/NOT og parenteser */
  uttrykk: string;
  enkel?: Enkel;
  filter: Filter;
  tilgang: Tilgang;
  eier: string;
  /** Hvem et delt søk er delt med (bruker-id-er) */
  medlemmer?: string[];
  mappe?: string;
  opprettet: string;
  endret?: string;
}

export type SakArt = 'sak' | 'horing' | 'regjering';
export interface FulgtSak {
  id: string;
  art: SakArt;
  /** Saks-id hos kilden: Stortingets sak-id, hørings-id eller regjeringen.no-id */
  ref: string;
  tittel: string;
  url?: string;
  tilgang: Tilgang;
  eier: string;
  medlemmer?: string[];
  mappe?: string;
  opprettet: string;
}

export interface Mappe {
  id: string;
  navn: string;
  art: 'kunde' | 'prosjekt' | 'omrade';
  tilgang: Tilgang;
  eier: string;
  medlemmer?: string[];
  notat?: string;
  opprettet: string;
}

export interface Festet { ord: string; kilder?: Kilde[]; mappe?: string; opprettet: string }

/** Det vi husker om hva brukeren har sett: dokumenter som er sett per søk/nøkkelord. */
export interface Lest { fra: string; ider: string[] }
/** Det brukeren sist så av en fulgt sak */
export interface SakLest { tid: string; status?: string; dok: string[] }

/** Én brukers private fil. Ingen andre leser den. */
export interface BrukerFil {
  sok: Sok[];
  saker: FulgtSak[];
  mapper: Mappe[];
  festet: Festet[];
  lagret: { dok: DokKort; tid: string; mappe?: string }[];
  /** Felles søk og saker brukeren abonnerer på */
  abonnerer: string[];
  /** Delte søk og saker brukeren har valgt å skjule fra egen oversikt */
  skjult: string[];
  lest: Record<string, Lest>;
  sakLest: Record<string, SakLest>;
  sistBesok?: string;
}
export const tomBrukerFil = (): BrukerFil => ({ sok: [], saker: [], mapper: [], festet: [], lagret: [], abonnerer: [], skjult: [], lest: {}, sakLest: {} });

/** Søk, saker og mapper som er delt eller felles. Leses bare av serveren, som filtrerer på tilgang. */
export interface DeltFil { sok: Sok[]; saker: FulgtSak[]; mapper: Mappe[] }
export const tomDeltFil = (): DeltFil => ({ sok: [], saker: [], mapper: [] });

// ---------- Det API-et sender til nettleseren ----------
export interface Treff { dok: DokKort & { ingress?: string; frist?: string; typer: string[] }; ny: boolean; /** Søk og nøkkelord som traff, med ordene som utløste treffet */ kilder: { mal: string; navn: string; ord: string[]; felt: Felt[] }[] }
export interface MalStatus { mal: string; antall: number; nye: number; siste?: string }
export interface SakStatus {
  id: string; nye: number; statusEndret?: { fra?: string; til?: string };
  status?: string; siste?: { dato?: string; tekst: string }; frister: { dato: string; tekst: string }[];
}
export interface Frist { dato: string; tekst: string; url?: string; intern?: string; fra: string }
export interface Bruker { id: string; navn: string; fullt: string; harKode: boolean; bilde?: boolean }
export interface Tilstand {
  meg: string | null;
  brukere: Bruker[];
  /** Synlige søk (egne, delte med meg og alle felles) */
  sok: (Sok & { min: boolean; aktiv: boolean })[];
  saker: (FulgtSak & { min: boolean; aktiv: boolean })[];
  mapper: (Mappe & { min: boolean })[];
  festet: Festet[];
  lagret: BrukerFil['lagret'];
  status: Record<string, MalStatus>;
  sakStatus: Record<string, SakStatus>;
  strom: Treff[];
  frister: Frist[];
  sistBesok?: string;
  oppdatert: string;
}

export const MAL = { sok: (id: string) => `s:${id}`, ord: (o: string) => `o:${o.toLowerCase()}` };

export const DOKTYPER: { id: string; navn: string; kilde: Kilde | 'begge' }[] = [
  { id: 'skriftlig', navn: 'Skriftlige spørsmål', kilde: 'stortinget' },
  { id: 'muntlig', navn: 'Muntlige spørsmål', kilde: 'stortinget' },
  { id: 'interpellasjon', navn: 'Interpellasjoner', kilde: 'stortinget' },
  { id: 'representantforslag', navn: 'Representantforslag', kilde: 'stortinget' },
  { id: 'grunnlovsforslag', navn: 'Grunnlovsforslag', kilde: 'stortinget' },
  { id: 'proposisjon', navn: 'Proposisjoner', kilde: 'begge' },
  { id: 'melding', navn: 'Stortingsmeldinger', kilde: 'begge' },
  { id: 'innstilling', navn: 'Innstillinger', kilde: 'stortinget' },
  { id: 'vedtak', navn: 'Vedtak (behandlede saker)', kilde: 'stortinget' },
  { id: 'kontroll', navn: 'Kontroll og Riksrevisjonen', kilde: 'stortinget' },
  { id: 'horing', navn: 'Høringer', kilde: 'begge' },
  { id: 'nou', navn: 'NOU-er', kilde: 'regjeringen' },
  { id: 'rapport', navn: 'Rapporter og utredninger', kilde: 'regjeringen' },
  { id: 'strategi', navn: 'Strategier og planer', kilde: 'regjeringen' },
  { id: 'forskrift', navn: 'Forskrifter', kilde: 'regjeringen' },
  { id: 'pressemelding', navn: 'Nyheter og pressemeldinger', kilde: 'regjeringen' },
  { id: 'presseinvitasjon', navn: 'Presseinvitasjoner', kilde: 'regjeringen' },
  { id: 'dokument', navn: 'Andre dokumenter', kilde: 'regjeringen' },
  { id: 'artikkel', navn: 'Nyhetsartikler', kilde: 'media' },
];
export const KILDER: { id: Kilde; navn: string; felt: string }[] = [
  { id: 'stortinget', navn: 'Stortinget', felt: 'Tittel, fullstendig tittel og Stortingets emneord. Spørsmål søkes i hele spørsmålsteksten.' },
  { id: 'regjeringen', navn: 'Regjeringen', felt: 'Tittel og ingress fra regjeringen.no' },
  { id: 'media', navn: 'Medier', felt: 'Tittel og ingress fra nyhetsstrømmene' },
];
export const FELT_NAVN: Record<Felt, string> = { tittel: 'tittel', ingress: 'ingress', emneord: 'emneord' };
export const TILGANG_NAVN: Record<Tilgang, string> = { personlig: 'Personlig', delt: 'Delt', felles: 'Felles' };
export const MAPPE_ART: Record<Mappe['art'], string> = { kunde: 'Kunde', prosjekt: 'Prosjekt', omrade: 'Politikkområde' };
