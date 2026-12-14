// Felles KI-budsjett for WA Helse og WA Public Affairs. Grensene håndheves her i koden, ikke i instruksjonen til modellen.
//
//  - Absolutt grense: 0,50 USD per kjøring og 20 USD per måned, inkludert alle modellkall. Variabler kan bare senke grensene.
//  - Månedsbudsjettet er delt i potter: løpende analyse (14,00), viktige og tidskritiske saker (4,00) og manuelle analyser og testing (2,00). Løpende og manuelle utgjør til sammen 16,00.
//    Pottene summerer til månedsgrensen, så de automatiske kjøringene (GitHub Actions) og de manuelle (Vercel) kan aldri
//    til sammen gå over 20 USD selv om de fører regnskap hver sitt sted.
//  - Før hvert kall regnes en øvre grense for kostnaden (inndata anslått romslig fra tekstlengden, utdata = max_tokens).
//    Er grensen høyere enn det som er igjen, gjøres ikke kallet. Har modellen ingen kjent pris, gjøres ikke kallet.
//  - Ingen automatiske nye forsøk (maxRetries 0). Første feil stopper kjøringen. Kall som feiler etter at de kan ha blitt
//    behandlet, føres med den øvre grensen.
//  - Hvert kall føres med dokument-ID-er, modell og kostnad.
export type Pott = 'lopende' | 'viktig' | 'manuell';
/** Del av potten for manuelle analyser og testing som er satt av til historiske tester i GitHub Actions. Resten brukes av
 *  manuelle analyser i dashbordet. Delt slik fordi de to fører regnskap hvert sitt sted. */
export const TESTANDEL = 0.5;
export const POTTNAVN: Record<Pott, string> = { lopende: 'Løpende analyse', viktig: 'Reservert til viktige og tidskritiske saker', manuell: 'Manuelle analyser og testing' };

/** USD per million tokens (inn, ut). Kilde: Anthropics prisliste. Ukjent modell = ingen kall. */
export const PRIS: Record<string, [number, number]> = {
  'claude-haiku-5-5': [0.10, 0.50],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
};

const tall = (v: string | undefined, d: number) => { const x = Number(v); return Number.isFinite(x) && x >= 0 ? x : d; };
/** Grensene. Miljøvariabler kan senke dem, aldri heve dem over 0,50 / 20. */
export function grenser() {
  const maaned = Math.min(20, tall(process.env.KI_MAANED_USD ?? process.env.RADAR_KI_MAANED_USD, 20));
  const kjoring = Math.min(0.5, tall(process.env.KI_KJORING_USD ?? process.env.RADAR_KI_BUDSJETT_USD, 0.5));
  let potter: Record<Pott, number> = { lopende: 14, viktig: 4, manuell: 2 };
  try { if (process.env.KI_POTTER) potter = { ...potter, ...JSON.parse(process.env.KI_POTTER) }; } catch { /* standardfordeling */ }
  // Fordelingen er justerbar, men summen kan aldri overstige månedsgrensen
  const sum = potter.lopende + potter.viktig + potter.manuell;
  if (sum > maaned) for (const k of Object.keys(potter) as Pott[]) potter[k] = Math.floor((potter[k] / sum) * maaned * 100) / 100;
  return { maaned, kjoring, potter };
}

export interface Kall { tid: string; modell: string; kostnad: number; inn: number; ut: number; anslag: number; dokumenter: string[]; formaal: string; pott?: Pott; feil?: string }
export interface Kjoring {
  id: string; tid: string; plattform: 'pa' | 'helse' | 'felles'; jobb: string; pott: Pott; kostnad: number; kall: Kall[];
  analyserteDokumenter: number; funn: number; ingenFunn: number; gjenbrukt: number; iKo: number; hoppetOver: number; feil: string[]; stoppet?: string;
}
export interface Forbruk { kjoringer: Kjoring[] }
export const måned = (d = new Date()) => d.toISOString().slice(0, 7);

export function bruktIMåned(f: Forbruk, m = måned()) {
  const per: Record<Pott, number> = { lopende: 0, viktig: 0, manuell: 0 };
  for (const k of f.kjoringer) if (k.tid.startsWith(m)) for (const c of k.kall) per[c.pott || k.pott] += c.kostnad;
  return { per, totalt: per.lopende + per.viktig + per.manuell };
}

/** Anslått antall tokens: romslig (2,5 tegn per token; norsk tekst ligger normalt rundt 3,5–4) pluss fast tillegg for skjema og ramme. */
export const anslåTokens = (tekst: string) => Math.ceil(tekst.length / 2.5) + 600;
export function øvreGrense(modell: string, innTekst: string, maxTokens: number): number | null {
  const p = PRIS[modell]; if (!p) return null;
  // Systemteksten kan bli skrevet til hurtigbufferen (1,25 ×); regn alt inndata som det
  return (anslåTokens(innTekst) * 1.25 * p[0] + maxTokens * p[1]) / 1e6;
}
export function faktisk(modell: string, u: { input_tokens?: number | null; output_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null } | undefined): number | null {
  const p = PRIS[modell] || PRIS[modell.replace(/-\d{8}$/, '')]; if (!p || !u) return null;
  return (((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1) * p[0] + (u.output_tokens || 0) * p[1]) / 1e6;
}

export class BudsjettStopp extends Error {}

/**
 * Én kjøring. Alle modellkall går gjennom kall(); ingen kode kaller API-et direkte.
 * `brukt` er forbruket så langt i måneden per pott (fra regnskapet).
 */
export class KiKjoring {
  readonly g = grenser();
  readonly logg: Kjoring;
  private stoppet = false;
  constructor(private brukt: Record<Pott, number>, plattform: Kjoring['plattform'], jobb: string, pott: Pott) {
    const tid = new Date().toISOString();
    this.logg = { id: `${tid}-${jobb}`, tid, plattform, jobb, pott, kostnad: 0, kall: [], analyserteDokumenter: 0, funn: 0, ingenFunn: 0, gjenbrukt: 0, iKo: 0, hoppetOver: 0, feil: [] };
  }
  /** Hvor mye som er igjen for et kall fra en pott: minst av kjøringsgrensen, månedsgrensen og potten. */
  ledig(pott: Pott = this.logg.pott) {
    const totalt = this.brukt.lopende + this.brukt.viktig + this.brukt.manuell;
    return Math.max(0, Math.min(this.g.kjoring - this.logg.kostnad, this.g.maaned - totalt, this.g.potter[pott] - this.brukt[pott]));
  }
  get erStoppet() { return this.stoppet; }

  /**
   * Gjør ett kall hvis den øvre kostnadsgrensen får plass. Returnerer null (uten kall) når budsjettet ikke strekker til.
   * Kaster BudsjettStopp ved API-feil: kjøringen skal da avsluttes, ikke prøve igjen.
   */
  async kall<T>(opt: { modell: string; maxTokens: number; innTekst: string; dokumenter: string[]; formaal: string; pott?: Pott }, utfør: () => Promise<{ model: string; usage?: Parameters<typeof faktisk>[1]; svar: T }>): Promise<T | null> {
    if (this.stoppet) return null;
    const pott = opt.pott || this.logg.pott;
    const anslag = øvreGrense(opt.modell, opt.innTekst, opt.maxTokens);
    if (anslag === null) { this.logg.feil.push(`ukjent pris for ${opt.modell}: kallet ble ikke gjort`); this.stoppet = true; this.logg.stoppet = 'kostnaden kan ikke beregnes'; return null; }
    if (anslag > this.ledig(pott)) { this.logg.hoppetOver++; return null; }
    const tid = new Date().toISOString();
    try {
      const r = await utfør();
      const k = faktisk(r.model, r.usage) ?? anslag;
      this.før({ tid, modell: r.model, kostnad: k, inn: r.usage?.input_tokens || 0, ut: r.usage?.output_tokens || 0, anslag, dokumenter: opt.dokumenter, formaal: opt.formaal }, pott);
      return r.svar;
    } catch (e) {
      const status = (e as { status?: number })?.status;
      // 4xx avvises før behandling og koster ingenting; andre feil (tidsavbrudd, 5xx) føres med øvre grense
      const k = status && status >= 400 && status < 500 ? 0 : anslag;
      const melding = `${status ?? ''} ${String((e as Error)?.message || e).slice(0, 220)}`.trim();
      this.før({ tid, modell: opt.modell, kostnad: k, inn: 0, ut: 0, anslag, dokumenter: opt.dokumenter, formaal: opt.formaal, feil: melding }, pott);
      this.logg.feil.push(melding);
      this.stoppet = true; this.logg.stoppet = 'feil fra API-et (ingen nye forsøk)';
      throw new BudsjettStopp(melding);
    }
  }
  private før(c: Kall, pott: Pott) {
    c.kostnad = Math.round(c.kostnad * 1e6) / 1e6; c.pott = pott;
    this.logg.kall.push(c); this.logg.kostnad = Math.round((this.logg.kostnad + c.kostnad) * 1e6) / 1e6; this.brukt[pott] += c.kostnad;
  }
}

/** Klient uten nye forsøk. Nøkler som ikke er knyttet til et workspace trenger workspace-ID (ikke hemmelig). */
export async function kiKlient() {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const ws = process.env.ANTHROPIC_WORKSPACE_ID;
  return new Anthropic({ maxRetries: 0, timeout: 180_000, ...(ws ? { defaultHeaders: { 'anthropic-workspace-id': ws } } : {}) });
}
