// Datamodellen for den politiske radaren (WA Public Affairs › Overvåking).
// Signalene er offentlige (data/pa/radar, laget av scripts/radar.mjs). Selskapsprofiler, vurderinger,
// salgsmuligheter og varslingsoppsett er interne og ligger bare i privat Vercel Blob.
import taks from '@/config/pa/radar-taksonomi.json';

export type SignalType = 'intensjon' | 'utredning' | 'anbefaling' | 'opposisjon' | 'komitemerknad' | 'horing' | 'forslag' | 'vedtatt' | 'administrativ' | 'tidlig' | 'innspill';
export const TYPENAVN: Record<SignalType, string> = {
  intensjon: 'Politisk intensjon', utredning: 'Bestilt utredning', anbefaling: 'Faglig anbefaling', opposisjon: 'Forslag fra opposisjonen',
  komitemerknad: 'Komitémerknad', horing: 'Høringsforslag', forslag: 'Regjeringens formelle forslag', vedtatt: 'Vedtatt endring',
  administrativ: 'Administrativ gjennomføring', tidlig: 'Tidlig signal (journalpost)', innspill: 'Synspunkt fra høringsinstans',
};
export const KILDENAVN: Record<string, string> = { kudos: 'KUDOS (DFØ)', stortinget: 'Stortinget', svar: 'Stortinget (svar)', dok8: 'Stortinget (Dok 8)', horing: 'Regjeringen (høring)', einnsyn: 'eInnsyn' };

export interface Milepael { tekst: string; dato?: string; omtrentlig?: boolean; /** Varslet år («høsten 2026», «innen 2027»): ingen konstruert dato */ periode?: string }
export interface KiVurdering {
  modell: string; dato: string; signal: boolean; tittel: string; hvaEndres: string; dagens?: string; nytt?: string; type: SignalType;
  negert: boolean; avvist: boolean; forbehold: string[]; konsekvenser: { art: 'risiko' | 'mulighet'; tekst: string }[]; bransjer: string[]; vurdering: string;
  /** Utvidet analyse (oppdraget punkt 11): kommersiell betydning, rammevilkår, hva som berøres og hvordan */
  kommersiell?: 'ingen' | 'lav' | 'middels' | 'høy'; historiskReferanse?: boolean; rammevilkar?: string; berorer?: string[]; hvordan?: string;
  avhengigheter?: string[]; behov?: string; milepael?: string;
  /** Hvem som står bak, og politisk status (intensjon, bestilt utredning, formelt forslag, vedtak …) */
  forslagsstiller?: string; status?: string;
  dyp?: { modell: string; konsekvenser: { dimensjon: string; art: 'risiko' | 'mulighet'; tekst: string; hvem: string }[]; radgivningsbehov: string; forretningsmodeller: string[]; usikkerhet: string };
}
export interface Signal {
  id: string; dok: string; dato?: string; kilde: string;
  sted: { side?: number; kapittel?: string; avsnitt?: number; del?: string };
  /** Eksakt kildeutdrag (setningen i dokumentet) */
  utdrag: string; kontekst?: string;
  tittel: string; regel: string; handling: string; type: SignalType; avsender: string;
  endring?: string; dagens?: string; nytt?: string;
  retning: string[]; dimensjoner: string[]; bransjer: string[];
  negert?: boolean; avvist?: boolean; forbehold?: string[];
  milepael?: Milepael; k: string[];
  prioritet: { total: number; kommersiell: number; konkrethet: number; tid: number; nyhet: number };
  gjentakelse?: { av: string; dok: string; dato?: string; art: 'gjentatt' | 'videreført'; likhet: number };
  nyIVersjon?: number; metadata?: boolean; funnet: string; forste?: string;
  ki?: KiVurdering;
  /** Org.nr. for selskaper fra de offentlige listene som nevnes i selve signalteksten */
  selskaper?: string[];
  /** Satt ved innlesing: hvorfor treffet ikke er et nytt politisk signal (beskrivende merknad, budsjettlinje) */
  utelatt?: string;
}
/** Saksgangen bak en høring, fra eInnsyn (data/pa/radar/prosess.json, hentet av scripts/lib/radar/prosess.mjs) */
export interface Saksgang {
  hentet: string; sok: string; skjermet: number;
  mapper: { id: string; saksnummer?: string; tittel: string; url: string }[];
  poster: { dato?: string; retning: 'inn' | 'ut' | 'intern' | 'annet'; tittel: string; parter: string[]; mappe?: string }[];
}
export interface DokInfo {
  kilde: string; dokType: string; tittel: string; dato?: string; url?: string; avsender?: string; avsenderType?: string;
  status: 'analysert' | 'feilet' | 'venter' | 'i kø'; grunn?: string; fulltekst?: boolean; sider?: number; avsnitt?: number;
  /** Høringsnotat lest fra eInnsyn når regjeringen.no ikke kan hentes */
  fulltekstUrl?: string; fulltekstTittel?: string;
  /** Høringsfristen slik den står i høringsbrevet eller høringsnotatet (null: lest, men ingen frist funnet) */
  horingsfrist?: { dato: string; tekst: string; sitat?: string } | null;
  signaler?: number; kandidater?: number; versjonNr?: number; analysert?: string; ingress?: string; fjernet?: string[]; sistForsok?: string; forsok?: number;
  /** Selskaper fra de offentlige listene som nevnes i dokumentet */
  nevnte?: { orgnr: string; navn: string; side?: number; kapittel?: string; n?: number; utdrag: string }[];
}
export interface KildeInfo { id: string; navn: string; frekvens?: string; fulltekst?: string; sistOk?: string; sistForsok?: string; feil?: string; funnet?: number; dokumenter?: number; analysert?: number; feilet?: number; iKo?: number; venter?: number; signaler?: number; merknad?: string }
export interface Kjoring { tid: string; sekunder: number; kandidater: number; ko: number; behandlet: number; feilet: number; venter: number; iKo: number; nyeSignaler: number; signaler: number; ki: { billig?: number; grundig?: number; kostnad?: number; feil?: string[]; grunn?: string } }

export const DIMENSJONER = (taks.dimensjoner as { id: string; navn: string }[]).map(({ id, navn }) => ({ id, navn }));
export const BRANSJER = (taks.bransjer as { id: string; navn: string; nace: string[]; ord: string }[]).map(({ id, navn, nace, ord }) => ({ id, navn, nace, rx: new RegExp(`(?<![\\p{L}\\d])(?:${ord})`, 'iu') }));
export const DIMNAVN: Record<string, string> = Object.fromEntries(DIMENSJONER.map((d) => [d.id, d.navn]));
export const BRANSJENAVN: Record<string, string> = Object.fromEntries(BRANSJER.map((b) => [b.id, b.navn]));
/** Bransjer ut fra næringskoder (NACE «64.920» → finans) */
export const bransjerForNace = (koder: string[]) => BRANSJER.filter((b) => koder.some((k) => b.nace.some((p) => k.startsWith(p)))).map((b) => b.id);

// ---------- Interne data (privat Blob) ----------
export type Vurdering = 'relevant' | 'irrelevant' | 'usikker';
/** Utdyping av vurderingen: feil selskapskobling, feil politisk vurdering, allerede kjent, særlig godt funn */
export type VurderingArt = 'feilkobling' | 'feilvurdering' | 'kjent' | 'godt';
export interface SignalVurdering { status: Vurdering; art?: VurderingArt; av: string; dato: string; notat?: string; historikk?: { status: Vurdering; av: string; dato: string }[] }
export type MulighetStatus = 'ny' | 'lagret' | 'vurdert' | 'avvist' | 'overfort';
/** Kontekstuell KI-vurdering av ett signal for ett selskap (de seks spørsmålene i oppdraget) */
export interface MulighetKi { modell: string; dato: string; nytt: string; endres: string; hvem: string; avhengighet: string; hvorfor: string; milepael: string; behov: string; relevant: boolean; begrunnelse: string }
export interface MulighetTilstand { status: MulighetStatus; ansvarlig?: string; notat?: string; av: string; dato: string; overfortTil?: string; behov?: string; navn?: string; ki?: MulighetKi; historikk?: { status: MulighetStatus; av: string; dato: string }[] }
export interface Profil {
  orgnr: string; navn?: string;
  nace?: string[]; bransjer?: string[]; produkter?: string; forretningsmodell?: string; markeder?: string;
  regulatorisk?: string; lover?: string[]; ordninger?: string[]; konsesjoner?: string[]; myndigheter?: string[]; begreper?: string[];
  /** Regulatoriske prosesser selskapet er berørt av (f.eks. «revisjon av forskrift om …») */
  prosesser?: string[];
  /** Ansvarlig rådgiver (team-id) og kundeteam. Bare ansvarlig rådgiver kan endre profilen når den er satt. */
  ansvarlig?: string; kundeteam?: string;
  /** Begreper fra grunnprofilen som rådgiveren har tatt bort for dette selskapet */
  utelat?: string[];
  /** Hva som er hentet automatisk (og fra hvor) */
  brreg?: { navn: string; nace: string[]; naceTekst?: string[]; formaal?: string; ansatte?: number; hjemmeside?: string; hentet: string };
  finanstilsynet?: { lisenser: string[]; hentet: string };
  lagtTil?: { av: string; dato: string }; endret?: string; endretAv?: string;
}
export interface Varsling { umiddelbar: boolean; daglig: boolean; ukentlig: boolean; omrader: string[]; bransjer: string[]; kunderTeam?: string }
export interface RadarFil {
  vurderinger: Record<string, SignalVurdering>;
  muligheter: Record<string, MulighetTilstand>;
  profiler: Record<string, Profil>;
  varsling: Record<string, Varsling>;
  /** Rapporter som er laget (for logg og beskyttelse mot doble utsendelser) */
  rapporter: { id: string; art: 'umiddelbar' | 'daglig' | 'ukentlig'; periode: string; laget: string; av: string; mottakere: string[]; antall: number }[];
  /** Politiske saker (saks-id fra sak.ts) hver rådgiver følger */
  folger?: Record<string, string[]>;
  /** Rådgivernes korrigeringer per sak (saks-ID fra sak.ts). Brukes i saksmodellen foran regler og KI. */
  korreksjoner?: Record<string, SakKorreksjon>;
  /** Funn rådgiverne har markert som referansecaser (gode eller feilaktige). Internt: kan inneholde kundedialog. */
  referansecaser?: Record<string, Referansecase>;
}
export interface SakKorreksjon {
  feilKobling?: string[]; sektorer?: string[]; fase?: 'tidlig' | 'forslag' | 'vedtatt'; prioritet?: 'høy' | 'middels' | 'lav';
  konsekvens?: string; historisk?: boolean; notat?: string; av: string; dato: string;
  historikk?: { av: string; dato: string; felt: string[] }[];
}
export interface Referansecase {
  sak: string; tittel: string; art: 'godt funn' | 'feilaktig funn' | 'feil selskapskobling' | 'referanse';
  hvorfor?: string; selskaper?: string[]; burdeTidligere?: string; behov?: string; utfall?: 'ingen' | 'kundedialog' | 'oppdrag';
  /** Casebank: originaldokument, relevant formulering, kommersiell betydning og når saken først kunne vært oppdaget */
  dokument?: string; url?: string; formulering?: string; betydning?: string; tidligst?: string;
  av: string; dato: string;
}
export const tomRadar = (): RadarFil => ({ vurderinger: {}, muligheter: {}, profiler: {}, varsling: {}, rapporter: [] });

/** Et selskap slik radaren ser det: fra de eksisterende registrene, beriket med profilen. */
export interface RadarSelskap {
  orgnr: string; navn: string; registre: string[]; nace: string[]; naceTekst: string[]; formaal?: string;
  kunde: { sektor: string; status?: string; ansvarlig?: string }[]; profil?: Profil; bransjer: string[];
  /** Organisasjonsform (fra markedsregisteret), brukes til strengere navnetreff for aksjeselskaper */
  form?: string;
  /** Undersektorer (næringskode, mest presise først) og konsesjoner hos Finanstilsynet fra markedsregisteret */
  under?: string[]; lisenser?: string[];
  /** Offentlig eller administrativ aktør (helseforetak, direktorat, kommune): kan kobles, men blir aldri salgsmulighet */
  offentlig?: boolean;
  /** Tatt ut av salgsarbeidet i selskapsregisteret (politisk aktør): kan kobles, men blir ikke salgsmulighet */
  ikkeSalg?: boolean;
  /** Merkevarer og tidligere navn fra selskapsregisteret (Renteradar for Hayon AS) */
  alias?: string[];
}
export type KoblingNiva = 'dokumentert' | 'sannsynlig' | 'mulig';
/** dokumentert = dokumentert selskapseksponering, sannsynlig = begrunnet mulig eksponering, mulig = generell bransjerelevans.
 *  Bare de to første kan gi salgsmuligheter, kundeoppfølging og varsler. */
export const KOBLINGNAVN: Record<KoblingNiva, string> = { dokumentert: 'Dokumentert eksponering', sannsynlig: 'Begrunnet mulig eksponering', mulig: 'Generell bransjerelevans' };
export interface Kobling { orgnr: string; navn: string; niva: KoblingNiva; grunn: string[]; kunde: boolean; ansvarlig?: string; sektorer: string[]; offentlig?: boolean; ikkeSalg?: boolean; /** Koblingen bygger bare på den automatiske grunnprofilen (næringskode) */ grunnprofil?: boolean; /** Antall virksomheter som deler begrepet */ bredde?: number; /** Begrepet kommer fra en konsesjon hos Finanstilsynet */ lisens?: boolean }

/** Hvordan en virksomhet er knyttet til en sak, fra sterkest til svakest */
export type SelskapKategori = 'omtalt' | 'hoeringsinstans' | 'dialog' | 'regulatorisk' | 'sannsynlig' | 'bransje';
export const KATEGORINAVN: Record<SelskapKategori, string> = { omtalt: 'Direkte omtalt i saken', hoeringsinstans: 'Høringsinstans eller aktør', dialog: 'Tidligere dialog med myndighetene i saken', regulatorisk: 'Dokumentert regulatorisk eksponering', sannsynlig: 'Sannsynlig eksponering', bransje: 'Generelt bransjetreff' };
