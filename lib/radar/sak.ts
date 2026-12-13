// Den felles saksmodellen i Overvåking. Signalene samles per politisk sak (samme prosess eller samme dokument), og
// saken får én overskrift, én analyse, ett sett selskapskoblinger og én status. Oversikt, Politiske signaler,
// Salgsmuligheter, Kunder og Rapporter bruker alle denne modellen, slik at samme sak ser lik ut overalt.
//
// Koblingene vises i tre nivåer:
//  - bekreftet: en rådgiver har vurdert eller fulgt muligheten, KI-analysen har vurdert selskapet som berørt, eller
//    signalet nevner en avhengighet rådgiveren selv har lagt inn i selskapets profil
//  - sannsynlig: selskapet nevnes i selve signalsetningen og saken har egen kommersiell betydning, eller signalet
//    nevner et konkret regelverk, en ordning eller en konsesjon som gjelder en avgrenset gruppe virksomheter
//  - uavklart: alt annet med en konkret tekstlig kobling. At selskapet hører til bransjen, eller er nevnt et annet sted
//    i dokumentet, regnes aldri som dokumentasjon.
import type { DokInfo, Kobling, MulighetTilstand, RadarFil, Signal, SignalType } from './typer';
import { analyseFor } from './visning';
import { budsjett, historisk, lagTittel, prosess, type Kategori } from './kvalitet';
import { hovedsektorerFor } from './sektorer';
import { univers } from '@/lib/pa/univers';

export type Fase = 'tidlig' | 'forslag' | 'vedtatt';
export const FASENAVN: Record<Fase, string> = { tidlig: 'Tidlig signal', forslag: 'Forslag og behandling', vedtatt: 'Vedtatt' };
export type KoblingStatus = 'bekreftet' | 'sannsynlig' | 'uavklart';
export const KOBLINGSTATUS: Record<KoblingStatus, string> = { bekreftet: 'Bekreftet', sannsynlig: 'Sannsynlig', uavklart: 'Uavklart' };

const FASE: Record<SignalType, Fase> = { tidlig: 'tidlig', intensjon: 'tidlig', utredning: 'tidlig', anbefaling: 'tidlig', opposisjon: 'forslag', innspill: 'tidlig', horing: 'forslag', forslag: 'forslag', komitemerknad: 'forslag', vedtatt: 'vedtatt', administrativ: 'vedtatt' };
/** Kort sakstype som bevarer skillet mellom intensjon, anbefaling, forslag og vedtak */
const TYPE: Record<SignalType, string> = { intensjon: 'Politisk intensjon', utredning: 'Utredning', anbefaling: 'Anbefaling', opposisjon: 'Forslag fra opposisjonen', komitemerknad: 'Komitémerknad', horing: 'Høring', forslag: 'Forslag fra regjeringen', vedtatt: 'Vedtak', administrativ: 'Gjennomføring', tidlig: 'Under forberedelse', innspill: 'Høringsinnspill' };

/** Sakstyper som skal prioriteres (oppdraget punkt 8): nye utvalg, verbalforslag og anmodningsvedtak, intensjoner i
 *  budsjettavtaler, meldinger og strategier, og regulatoriske endringer fra direktorater og tilsyn */
function saertype(s: Signal, d?: DokInfo): { navn: string; bonus: number } | null {
  const tekst = `${s.utdrag} ${d?.tittel || ''}`;
  if (/\b(?:nytt?|nedsette|nedsetter|oppnevne|oppnevnt)\s+(?:et\s+)?(?:offentlig\s+|regjeringsoppnevnt\s+)?(?:utvalg|ekspertgruppe|ekspertutvalg)|\bmandat(?:et)?\s+for\s+(?:utvalget|ekspertgruppen|arbeidet)/iu.test(tekst)) return { navn: 'Nytt utvalg eller mandat', bonus: 12 };
  if (s.regel === 'anmodning' || /anmodningsvedtak|verbalforslag/iu.test(s.utdrag)) return { navn: s.type === 'vedtatt' ? 'Anmodningsvedtak' : 'Verbalforslag', bonus: 10 };
  if (/budsjettavtale|budsjettenighet|budsjettforlik/iu.test(tekst)) return { navn: 'Budsjettavtale', bonus: 9 };
  if (/direktorat|tilsyn/iu.test(s.avsender) || /^(?:Retningslinjer|Veileder|Forskrift)/iu.test(d?.dokType || '')) return { navn: 'Regulatorisk endring', bonus: 8 };
  if (/(?:melding til stortinget|meld\.\s*st\.|strategi|handlingsplan|stortingsmelding)/iu.test(`${d?.dokType || ''} ${d?.tittel || ''}`) && ['intensjon', 'tidlig'].includes(s.ki?.type || s.type)) return { navn: 'Intensjon i melding eller strategi', bonus: 8 };
  if (s.type === 'utredning' || s.type === 'horing') return { navn: s.type === 'horing' ? 'Høring' : 'Varslet utredning', bonus: 6 };
  return null;
}

/** Regelbasert kontekstanalyse: leser setningene rundt funnet før det kan bli en prioritert salgssak.
 *  Fanger opp at endringen avvises, er et sitat fra andre, gjelder en tidligere ordning eller bare er en henvisning. */
export function kontekstanalyse(s: Signal): { ok: boolean; merknad?: string } {
  if (s.ki) return s.ki.signal && !s.ki.avvist && !s.ki.negert ? { ok: true } : { ok: false, merknad: 'KI-analysen fant ikke en reell endring' };
  const k = (s.kontekst || '').replace(s.utdrag, ' ');
  if (s.negert || s.avvist) return { ok: false, merknad: 'Endringen avvises eller er nektende' };
  if (/\b(?:går ikke inn for|støtter ikke|avviser|anbefaler ikke|ikke aktuelt|vil ikke)\b/iu.test(k) && /foresl|vil|bør/iu.test(s.utdrag)) return { ok: false, merknad: 'Sammenhengen tyder på at forslaget ikke støttes' };
  if (/^(?:Disse medlemmer|Medlemmene fra|Et mindretall)/u.test(s.utdrag) && s.type !== 'opposisjon') return { ok: true, merknad: 'Synspunkt fra et mindretall i komiteen' };
  if (/\b(?:skriver i sitt (?:høringsinnspill|innspill|høringssvar)|i sitt høringssvar)\b/iu.test(`${s.utdrag} ${k}`)) return { ok: false, merknad: 'Synspunkt fra en høringsinstans, ikke myndighetene' };
  if (s.metadata) return { ok: true, merknad: 'Bare tittel og ingress er lest' };
  return { ok: true };
}

export interface SakSelskap { orgnr: string; navn: string; logo?: string; status: KoblingStatus; kunde: boolean; grunn: string; mulighet?: string; tilstand?: MulighetTilstand['status']; ansvarlig?: string }
export interface SakHendelse { id: string; dato?: string; type: string; tittel: string; dok?: string; url?: string; side?: number; avsnitt?: number; kapittel?: string }
export interface Sak {
  id: string; tittel: string; type: string; fase: Fase; saertype?: string; sektorer: string[]; avsender: string; dato?: string; sist?: string;
  hva: string; vurdering: string; behov?: string; signal: string; signaler: number; hendelser: SakHendelse[];
  selskaper: SakSelskap[]; antallSelskaper: number; bransje: number; kunder: number;
  frist?: { dato?: string; tekst: string; dager?: number; omtrentlig?: boolean };
  kategori: Kategori; vekt: number; prioritet: 'høy' | 'middels' | 'lav'; tidskritisk: boolean;
  analyse: 'ki' | 'kontekst' | 'uavklart'; merknad?: string; salg: boolean; niva: string;
  dokTittel?: string; dokUrl?: string;
}

/** Hele setninger, høyst to og om lag 260 tegn. Avkorter aldri midt i et ord. */
export function toSetninger(t?: string, maks = 260): string {
  if (!t) return '';
  const x = t.replace(/\s+/g, ' ').replace(/^[«"]|[»"]$/g, '').trim();
  const setn = x.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/gu) || [x];
  let ut = '';
  for (const s of setn.slice(0, 2)) { if ((ut + s).length > maks && ut) break; ut += s; }
  ut = ut.trim();
  if (ut.length > maks) ut = `${ut.slice(0, ut.lastIndexOf(' ', maks))} …`;
  return ut.charAt(0).toUpperCase() + ut.slice(1);
}

const FASETEKST: Record<Fase, string> = {
  tidlig: 'Tidlig fase: utformingen kan fortsatt påvirkes.',
  forslag: 'Saken er til behandling: innspill må komme før vedtak.',
  vedtatt: 'Vedtatt: spørsmålet er nå gjennomføring og tilpasning.',
};

/** Bygger sakene fra signalene. `muligheter` og `kunder` er listene fra visning.ts, slik at status per selskap følger
 *  den eksisterende tilstanden (status og oppfølging håndteres fortsatt per selskap). */
export function byggSaker(aktuelle: Signal[], koblinger: Map<string, { liste: Kobling[]; muligTotalt: number }>, dokumenter: Record<string, DokInfo>, radar: RadarFil,
  muligheter: { id: string; signal: string; orgnr: string }[], kunder: { signal: string; orgnr: string }[], { medKunder = true, iDag = new Date() } = {}): Sak[] {
  const U = univers();
  const grupper = new Map<string, Signal[]>();
  for (const s of aktuelle) {
    if (radar.vurderinger[s.id]?.status === 'irrelevant') continue;
    const a = analyseFor(s);
    if (a.niva === 'ratreff') continue;
    // Budsjettlinjer («Post 01 Driftsutgifter …») og historiske referanser er ikke nye politiske saker
    if (budsjett(s) || historisk(s) || /^\s*(?:Post|Kap\.?)\s+\d{2,4}\b/u.test(s.utdrag)) continue;
    const k = prosess(s) || s.dok;
    (grupper.get(k) || grupper.set(k, []).get(k)!).push(s);
  }
  const mulPerSignal = new Map<string, { id: string; orgnr: string }[]>();
  for (const m of muligheter) (mulPerSignal.get(m.signal) || mulPerSignal.set(m.signal, []).get(m.signal)!).push(m);
  const kundePerSignal = new Map<string, Set<string>>();
  for (const k of kunder) (kundePerSignal.get(k.signal) || kundePerSignal.set(k.signal, new Set()).get(k.signal)!).add(k.orgnr);

  const ut: Sak[] = [];
  for (const [id, liste] of grupper) {
    const sortert = [...liste].sort((a, b) => analyseFor(b).vekt - analyseFor(a).vekt);
    const s = sortert[0];
    const a = analyseFor(s);
    const d = dokumenter[s.dok];
    const etter = [...liste].sort((x, y) => String(x.dato || x.funnet).localeCompare(String(y.dato || y.funnet)));
    const siste = etter[etter.length - 1];
    const fase = FASE[siste.ki?.type || siste.type] || 'forslag';
    const saer = liste.map((x) => saertype(x, dokumenter[x.dok])).filter(Boolean).sort((x, y) => y!.bonus - x!.bonus)[0] || null;
    const kontekst = kontekstanalyse(s);
    // Selskaper: beste kobling per selskap på tvers av sakens signaler
    const per = new Map<string, SakSelskap & { rang: number }>();
    let bransje = 0;
    const kundeSett = new Set<string>();
    for (const x of liste) {
      const ax = analyseFor(x);
      const k = koblinger.get(x.id);
      bransje = Math.max(bransje, k?.muligTotalt || 0);
      for (const o of kundePerSignal.get(x.id) || []) kundeSett.add(o);
      for (const kb of k?.liste || []) {
        if (kb.niva === 'mulig' || kb.offentlig) continue;
        const mid = `${x.id}~${kb.orgnr}`;
        const t = radar.muligheter[mid];
        if (t?.status === 'avvist') continue;
        const harMul = (mulPerSignal.get(x.id) || []).find((m) => m.orgnr === kb.orgnr);
        let status: KoblingStatus = 'uavklart';
        if ((t && ['lagret', 'vurdert', 'overfort'].includes(t.status)) || t?.ki?.relevant || (kb.niva === 'sannsynlig' && !kb.grunnprofil)) status = 'bekreftet';
        else if ((kb.niva === 'dokumentert' && ax.egenRelevans) || (kb.grunnprofil && ((kb.bredde ?? 99) <= 12 || (kb.lisens && (kb.bredde ?? 99) <= 25)))) status = 'sannsynlig';
        if (!kontekstanalyse(x).ok && status !== 'bekreftet') status = 'uavklart';
        const rang = { bekreftet: 0, sannsynlig: 1, uavklart: 2 }[status];
        const før = per.get(kb.orgnr);
        if (før && før.rang <= rang && (før.mulighet || !harMul)) continue;
        const info = U.per.get(kb.orgnr);
        per.set(kb.orgnr, { orgnr: kb.orgnr, navn: info?.navn || kb.navn, logo: info?.logo, status, kunde: medKunder && kb.kunde, grunn: kb.grunn[0] || '', mulighet: harMul ? harMul.id : t ? mid : før?.mulighet, tilstand: t?.status ?? før?.tilstand, ansvarlig: t?.ansvarlig ?? før?.ansvarlig, rang: Math.min(rang, før?.rang ?? 9) });
      }
    }
    const selskaper = [...per.values()].sort((x, y) => x.rang - y.rang || Number(y.kunde) - Number(x.kunde) || Number(!!y.logo) - Number(!!x.logo) || x.navn.localeCompare(y.navn, 'nb')).map(({ rang: _r, ...x }) => x);
    const salg = kontekst.ok && selskaper.some((x) => !x.kunde && x.status !== 'uavklart' && x.mulighet);
    // Frist: nærmeste dokumenterte milepæl fram i tid, ellers en varslet periode
    const mil = liste.map((x) => x.milepael).filter((m): m is NonNullable<Signal['milepael']> => !!m);
    const idag = iDag.toISOString().slice(0, 10);
    const fram = mil.filter((m) => m.dato && m.dato >= idag).sort((x, y) => x.dato!.localeCompare(y.dato!))[0];
    const periode = !fram ? mil.find((m) => m.periode || !m.dato) : undefined;
    const frist = fram ? { dato: fram.dato, tekst: fram.tekst, dager: Math.round((new Date(fram.dato!).getTime() - iDag.getTime()) / 864e5), omtrentlig: fram.omtrentlig } : periode ? { tekst: periode.periode || periode.tekst } : undefined;
    // Prioritet: signalets vekt, særtype, og tidlige signaler med stor mulig betydning (uten krav om frist)
    const sterkTidlig = fase === 'tidlig' && a.niva === 'kommersiell' && (a.egenRelevans || selskaper.filter((x) => x.status !== 'uavklart').length >= 3);
    const vekt = Math.min(100, a.vekt + (saer?.bonus || 0) + (sterkTidlig ? 10 : 0) + Math.min(6, (liste.length - 1) * 2));
    const prioritet: Sak['prioritet'] = a.niva !== 'kommersiell' ? 'lav' : vekt >= 62 || a.kategori === 'raskt' ? 'høy' : vekt >= 42 ? 'middels' : 'lav';
    const hvaKilde = s.ki?.hvaEndres || (s.endring && /^\p{Lu}/u.test(s.endring.trim()) && s.endring.length >= 40 ? s.endring : s.utdrag);
    const betydning = a.betydning ? a.betydning.replace(/\s*Berører virksomheter med .*$/u, '') : '';
    const vurdering = [betydning || (a.niva === 'kommersiell' ? 'Kan påvirke rammevilkårene i sektoren.' : 'Politisk signal uten påvist kommersiell konsekvens.'), sterkTidlig ? 'Tidlig signal med mulig stor betydning.' : FASETEKST[fase]].join(' ');
    const sektorer = [...new Set(liste.flatMap((x) => hovedsektorerFor(x)))];
    ut.push({
      id, tittel: lagTittel(s), type: aktor(siste, dokumenter[siste.dok]), fase, saertype: saer?.navn, sektorer, avsender: (siste.avsender || '').replace(/\s*\(.*\)$/, ''), dato: siste.dato?.slice(0, 10), sist: siste.funnet,
      hva: toSetninger(hvaKilde), vurdering, behov: s.ki?.dyp?.radgivningsbehov || s.ki?.behov, signal: s.id, signaler: liste.length,
      hendelser: etter.slice(-12).reverse().map((x) => { const dx = dokumenter[x.dok]; return { id: x.id, dato: x.dato?.slice(0, 10), type: TYPE[x.ki?.type || x.type] || x.type, tittel: lagTittel(x), dok: dx?.tittel, url: dx?.url, side: x.sted.side, avsnitt: x.sted.avsnitt, kapittel: x.sted.kapittel }; }),
      selskaper: selskaper.slice(0, 24), antallSelskaper: selskaper.length, bransje, kunder: kundeSett.size,
      frist, kategori: a.kategori, vekt, prioritet, tidskritisk: !!frist?.dager && frist.dager >= 0 && frist.dager <= 45,
      analyse: liste.some((x) => x.ki) ? 'ki' : kontekst.ok ? 'kontekst' : 'uavklart', merknad: kontekst.merknad, salg, niva: a.niva,
      dokTittel: d?.tittel, dokUrl: d?.url,
    });
  }
  return ut.sort((x, y) => y.vekt - x.vekt);
}

function aktor(s: Signal, d?: DokInfo) {
  const t = s.ki?.type || s.type;
  if (s.regel === 'anmodning') return s.type === 'vedtatt' ? 'Anmodningsvedtak' : 'Verbalforslag';
  if (t === 'opposisjon' && d?.dokType === 'Representantforslag') return 'Representantforslag';
  return TYPE[t] || t;
}
