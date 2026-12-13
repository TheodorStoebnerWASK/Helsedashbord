// Retter lagrede signaler når de leses inn, slik at forbedrede regler også gjelder treff som ble funnet før
// (samme regler som i scripts/lib/radar/signaler.mjs, som brukes på nye dokumenter):
//  - nektelser med småord mellom verbet og «ikke» («anbefaler derfor ikke nå å utvide»)
//  - varslede tidsperioder («høsten 2026», «innen 2027») får ingen konstruert dato
//  - komiteen som bare refererer («viser til at posten omfatter …») og ordinære budsjettposter er ikke nye signaler
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Signal } from './typer';

const SMÅ = '(?:\\s+(?:derfor|nå|heller|likevel|foreløpig|lenger|per i dag|på nåværende tidspunkt|i denne omgang)){0,2}';
const NEGASJON = new RegExp(`(?<![\\p{L}\\d])(?:(?:vil|går|støtter|foreslår|anbefaler|tilrår|ønsker|mener|ser|finner|kan|bør|skal)${SMÅ}\\s+ikke|ikke aktuelt|ikke grunnlag for|ikke hensiktsmessig|avvis|fraråd|går imot|ble forkastet|ikke flertall|ingen planer|ikke(?:\\s+(?:nå|derfor))?\\s+(?:å\\s+)?(?:utvide|innføre|endre|fjerne|avvikle|oppheve|skjerpe|begrense))`, 'iu');
const AVVIST = new RegExp(`(?<![\\p{L}\\d])(?:avvis|fraråd|ikke aktuelt|forkastet|går imot|ikke flertall|ingen planer|(?:går|støtter|anbefaler|tilrår|foreslår)${SMÅ}\\s+ikke|ikke(?:\\s+(?:nå|derfor))?\\s+(?:å\\s+)?(?:utvide|innføre|endre))`, 'iu');
const BESKRIVENDE = /^(?:komiteen|komitéen|flertallet|komiteens flertall)\s+(?:viser til|merker seg|registrerer|tar til orientering|har ingen merknader)/iu;

// En konkret, navngitt ordning med sterk kommersiell dimensjon, uten beløp (f.eks. «usikkerhet om CO2-kompensasjon for industrien»)
const ORDNING = /(?<![\p{L}])\p{L}*(?:kompensasjon|ordning|tilskudd|refusjon|avgift|konsesjon|fradrag)\p{L}*/iu;
const STERK = new Set(['tilskudd', 'finansiering', 'konsesjon', 'skatt', 'markedstilgang']);
const BELØP = /bevilg|løyving|mill\.|millioner|mrd|milliard|kroner/i;
export const navngittOrdning = (t: string, dims: string[]) => ORDNING.test(t) && dims.some((d) => STERK.has(d)) && !BELØP.test(t);

export function rensSignal(s: Signal): Signal {
  if (!s.ki) {
    const neg = NEGASJON.test(s.utdrag), avv = neg && AVVIST.test(s.utdrag);
    if (neg && !s.negert) s.negert = true;
    if (avv && !s.avvist) { s.avvist = true; s.nytt = undefined; }
    // En nektende setning («skal ikke innføres») har ingen endringsretning
    if (s.negert || s.avvist) s.retning = [];
  }
  if (s.milepael?.omtrentlig && s.milepael.dato) {
    const aar = s.milepael.dato.slice(0, 4);
    s.milepael = { tekst: s.milepael.tekst, omtrentlig: true, periode: aar };
  }
  const endring = s.retning.filter((r) => r !== 'gjennomgå');
  if (!s.metadata && !endring.length) {
    if (s.regel === 'komite' && BESKRIVENDE.test(s.utdrag)) s.utelatt = 'komiteen refererer uten å foreslå en endring';
    // Et anmodningsvedtak («Stortinget ber regjeringen …») under en budsjettpost er likevel et politisk signal
    // Merknader om en konkret ordning (f.eks. CO2-kompensasjon) under et budsjettkapittel beholdes når de ikke handler om beløp
    else if (s.regel !== 'anmodning' && /^(?:kap\.?|post)\s*\d/i.test(s.sted?.kapittel || '') && !navngittOrdning(s.utdrag, s.dimensjoner || [])) s.utelatt = 'ordinær budsjettpost';
  }
  return s;
}

/** Hvem som står bak, presist for Stortinget: opposisjonsforslag, flertallsmerknad, samlet komité eller anmodningsvedtak */
export function aktorType(s: Pick<Signal, 'type' | 'regel' | 'utdrag' | 'avsender'>, dokType?: string): string {
  if (s.type === 'opposisjon') return dokType === 'Representantforslag' ? 'Representantforslag' : 'Forslag fra mindretall (opposisjonen)';
  if (s.type === 'vedtatt') return s.regel === 'anmodning' ? 'Anmodningsvedtak' : 'Vedtatt';
  if (s.regel === 'anmodning') return dokType === 'Innstilling' ? 'Komiteens tilråding om anmodningsvedtak' : 'Anmodningsvedtak';
  if (s.type === 'komitemerknad') return /^(?:flertallet|komiteens flertall|et flertall)/i.test(s.utdrag) ? 'Flertallsmerknad' : /^(?:komiteen|komitéen)/i.test(s.utdrag) ? 'Samlet komité' : 'Komitémerknad';
  const navn: Record<string, string> = { intensjon: 'Regjeringens intensjon', utredning: 'Bestilt utredning', anbefaling: 'Faglig anbefaling', forslag: 'Formelt forslag', horing: 'Høringsforslag', administrativ: 'Administrativ oppfølging', tidlig: 'Tidlig signal (journalpost)', innspill: 'Høringsinnspill' };
  return navn[s.type] || s.avsender;
}

// ---------- Politisk status mot Stortingets saker og voteringer ----------
type Sak = { id: string; status?: string; henvisning?: string; url?: string };
type Vot = { s: number; ty: string; tema: string; v: number };
let saksindeks: Map<string, Sak> | null = null, voteringer: Map<number, Vot[]> | null = null;
/** «dok8-202526-001s» → «Dokument 8:1 S (2025-2026)», «stortinget-inns-202627-007s» → «Innst. 7 S (2026-2027)» */
function henvisningFor(dokId: string): string | null {
  const m = /(dok8|inns)-(\d{4})(\d{2})-0*(\d+)([a-z]+)$/.exec(dokId);
  if (!m) return null;
  const sesjon = `${m[2]}-${m[2].slice(0, 2)}${m[3]}`;
  return m[1] === 'dok8' ? `Dokument 8:${m[4]} ${m[5].toUpperCase()} (${sesjon})` : `Innst. ${m[4]} ${m[5].toUpperCase()} (${sesjon})`;
}
function lesSaker() {
  if (saksindeks) return;
  saksindeks = new Map(); voteringer = new Map();
  try {
    const d = JSON.parse(readFileSync(join(process.cwd(), 'data/pa/dashboard.json'), 'utf8')) as { elementer: (Sak & { type: string })[]; voteringer?: Vot[] };
    for (const e of d.elementer) if (e.type === 'sak' && e.henvisning) for (const h of e.henvisning.split(/,\s*/)) saksindeks.set(h.trim(), e);
    for (const v of d.voteringer || []) { const l = voteringer.get(v.s) || []; l.push(v); voteringer.set(v.s, l); }
  } catch { /* uten saksdata */ }
}
/** Status for forslaget eller innstillingen signalet kommer fra, kontrollert mot Stortingets saker og voteringer */
export function stortingsstatus(dokId: string): { tekst: string; url?: string } | undefined {
  const h = henvisningFor(dokId); if (!h) return undefined;
  lesSaker();
  const sak = saksindeks!.get(h); if (!sak) return undefined;
  if (sak.status !== 'Behandlet') return { tekst: sak.status === 'Trukket/bortfalt' ? 'Trukket eller bortfalt' : 'Til behandling i Stortinget', url: sak.url };
  const v = voteringer!.get(Number(sak.id.replace('sak-', ''))) || [];
  const forslag = v.filter((x) => x.ty === 'forslag'), innst = v.find((x) => x.ty === 'innstilling');
  const falt = forslag.filter((x) => !x.v).length, vedtatt = forslag.length - falt;
  if (!v.length) return { tekst: 'Behandlet i Stortinget (ingen registrerte voteringer med navneopprop)', url: sak.url };
  const deler = [innst ? `komiteens tilråding ${innst.v ? 'vedtatt' : 'ikke vedtatt'}` : '', forslag.length ? `${vedtatt ? `${vedtatt} forslag vedtatt, ` : ''}${falt} forslag falt` : ''].filter(Boolean);
  return { tekst: `Behandlet: ${deler.join(', ')}`, url: sak.url };
}
