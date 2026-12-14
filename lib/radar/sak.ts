// Den felles saksmodellen i Overvåking. Signalene samles per politisk sak (samme prosess eller samme dokument), og
// saken får én overskrift, én analyse, ett sett selskapskoblinger og én status. Oversikt, Politiske signaler,
// Salgsmuligheter, Kunder og Rapporter bruker alle denne modellen, slik at samme sak ser lik ut overalt.
//
// Koblingene vises i tre nivåer (nøklene er beholdt av hensyn til lagrede data):
//  - bekreftet = «Direkte berørt»: en rådgiver har vurdert eller fulgt muligheten, KI-analysen har vurdert selskapet
//    som berørt, signalet nevner en avhengighet fra selskapets egen profil (produkter, tjenester, konsesjoner,
//    ordninger), eller selskapet nevnes i signalsetningen og saken har egen kommersiell betydning
//  - sannsynlig = «Mulig berørt»: selskapet nevnes i signalsetningen, eller signalet nevner en konsesjon eller et
//    begrep fra næringsprofilen som bare noen få virksomheter deler
//  - uavklart = «Bransjetreff»: bare næringskode eller bransje. Gir aldri salgsmulighet og vises ikke blant logoene.
import type { DokInfo, Kobling, MulighetTilstand, RadarFil, SakKorreksjon, Signal } from './typer';
import { analyseForSak } from '@/lib/ki/lager';
import type { KiAnalyse } from '@/lib/ki/agent';
import { analyseFor } from './visning';
import { ARTFASE, FORMALITET, artFor, budsjett, fokusert, historisk, lagTittel, objekt, prosess, tittelFraDok, tittelFraSignal, tittelOk, type Art, type Kategori } from './kvalitet';
import { hovedsektorerFor } from './sektorer';
import { univers } from '@/lib/pa/univers';

export type Fase = 'tidlig' | 'forslag' | 'vedtatt';
export const FASENAVN: Record<Fase, string> = { tidlig: 'Tidlig signal', forslag: 'Forslag og behandling', vedtatt: 'Vedtatt' };
export type KoblingStatus = 'bekreftet' | 'sannsynlig' | 'uavklart';
export const KOBLINGSTATUS: Record<KoblingStatus, string> = { bekreftet: 'Direkte berørt', sannsynlig: 'Mulig berørt', uavklart: 'Bransjetreff' };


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
/** Ett dokument i saksgangen, med de eksakte utdragene (side, kapittel og avsnitt) */
export interface SakUtdrag { id: string; tekst: string; side?: number; avsnitt?: number; kapittel?: string }
export interface SakHendelse { id: string; dato?: string; type: string; fase: Fase; tittel: string; dok?: string; url?: string; avsender?: string; utdrag: SakUtdrag[]; flere: number; dokumenter: number }
export interface Sak {
  id: string; tittel: string; tittelGod: boolean; type: string; fase: Fase; saertype?: string; sektorer: string[]; avsender: string;
  /** Datoer: første publisering, siste reelle utvikling (dokumentdato), og når systemet fant saken */
  publisert?: string; dato?: string; funnet?: string; sist?: string;
  hva: string; betydning?: string; vurdering: string; behov?: string; behovAnalysert: boolean;
  signal: string; signaler: number; ider: string[]; hendelser: SakHendelse[];
  selskaper: SakSelskap[]; antallSelskaper: number; bransje: number; kunder: number; /** Antall bransjetreff (sendes i listene i stedet for selskapene) */ bransjetreff?: number;
  frist?: { dato?: string; tekst: string; dager?: number; omtrentlig?: boolean };
  ikraft?: { tekst: string; vedtatt: boolean };
  kategori: Kategori; vekt: number; politisk: number; kommersiell: number; prioritet: 'høy' | 'middels' | 'lav'; prioritert: boolean; tidskritisk: boolean;
  analyse: 'ki' | 'kontekst' | 'uavklart'; merknad?: string; salg: boolean; niva: string;
  dokTittel?: string; dokUrl?: string;
  /** KI-analysen i standardformat (lib/ki/agent.ts), når saken er analysert */
  ki?: SakKi;
  /** Rådgivernes korrigeringer som er brukt på saken */
  korrigert?: string[];
}
export interface SakKi {
  status: KiAnalyse['status']; aktor: string; prioritetGrunn: string; betydning: KiAnalyse['betydning']; hast: KiAnalyse['hast']; sikkerhet: KiAnalyse['sikkerhet'];
  tidspunkt: string; hvorforNaa?: string; salgsmulighet?: boolean; usikkerhet: KiAnalyse['usikkerhet']; kilde: KiAnalyse['kilde']; grunnlag: KiAnalyse['grunnlag']; berorteTyper: string[];
  modell: string; dato: string; dyp?: boolean; utdatert: boolean; ingenFunn: boolean; ingenFunnGrunn?: string; varsle: boolean;
}

/** Legger KI-analysen på saken: overskrift, hva skjer, konsekvenser, behov, prioritet og bekreftede selskaper.
 *  Selskaper analysen ikke kunne begrunne flyttes til «uten nok begrunnelse» (med mindre en rådgiver har vurdert dem). */
function brukKi(sak: Sak, dokIder: string[]) {
  const a = analyseForSak(sak.ider, dokIder);
  if (!a) return;
  sak.ki = { status: a.status, aktor: a.aktor, prioritetGrunn: a.prioritetGrunn, betydning: a.betydning, hast: a.hast, sikkerhet: a.sikkerhet, tidspunkt: a.tidspunkt, hvorforNaa: a.hvorforNaa, salgsmulighet: a.salgsmulighet, usikkerhet: a.usikkerhet, kilde: a.kilde,
    grunnlag: a.grunnlag, berorteTyper: a.berorteTyper, modell: a.modell, dato: a.dato, dyp: a.dyp, utdatert: a.utdatert, ingenFunn: a.ingenFunn, ingenFunnGrunn: a.ingenFunnGrunn, varsle: a.varsle && !a.utdatert };
  sak.analyse = 'ki';
  if (a.ingenFunn) {
    // Analysen fant ingen reell, ny endring. Ny utvikling etter analysen gjør at regelvurderingen gjelder til neste analyse.
    if (a.utdatert) return;
    sak.prioritet = 'lav'; sak.prioritert = false; sak.salg = false; sak.merknad = a.ingenFunnGrunn || 'KI-analysen fant ingen konkret endring';
    return;
  }
  if (a.overskrift && a.overskrift.length >= 12) { sak.tittel = a.overskrift; sak.tittelGod = true; }
  if (a.hvaSkjer) sak.hva = toSetninger(a.hvaSkjer, 360, 2);
  if (a.konsekvenser) { sak.betydning = a.konsekvenser; sak.vurdering = a.konsekvenser; }
  if (a.behov) { sak.behov = a.behov; sak.behovAnalysert = true; }
  sak.prioritet = a.prioritet;
  sak.prioritert = a.prioritet !== 'lav';
  sak.vekt = Math.round(sak.vekt * 0.5 + ({ høy: 90, middels: 60, lav: 20 }[a.prioritet]) * 0.5);
  const bekreftet = new Map(a.selskaper.map((x) => [x.orgnr, x]));
  const avvist = new Set(a.avviste);
  for (const x of sak.selskaper) {
    const k = bekreftet.get(x.orgnr);
    // Dokumentert kobling = «bekreftet», sannsynlig kobling = «sannsynlig». Rene bransjetreff blir «uavklart».
    if (k) { x.status = k.kobling === 'sannsynlig' ? 'sannsynlig' : 'bekreftet'; x.grunn = k.hvorfor; continue; }
    const vurdertAvRadgiver = x.tilstand && ['lagret', 'vurdert', 'overfort'].includes(x.tilstand);
    if (avvist.has(x.orgnr) && !vurdertAvRadgiver && !a.utdatert) { x.status = 'uavklart'; x.grunn = 'Analysen fant ingen konkret sammenheng med virksomheten'; }
  }
  sak.selskaper.sort((p, q) => ({ bekreftet: 0, sannsynlig: 1, uavklart: 2 }[p.status]) - ({ bekreftet: 0, sannsynlig: 1, uavklart: 2 }[q.status]));
  // Salgsmulighet bare når analysen fant en konkret konsekvens og et plausibelt rådgivningsbehov (eldre analyser uten feltet: som før)
  sak.salg = sak.tittelGod && a.salgsmulighet !== false && sak.selskaper.some((x) => !x.kunde && x.status !== 'uavklart' && x.mulighet);
}

/** Rådgivernes korrigeringer går foran både regler og KI. */
function brukKorreksjon(sak: Sak, k?: SakKorreksjon) {
  if (!k) return;
  const brukt: string[] = [];
  if (k.feilKobling?.length) { const f = new Set(k.feilKobling); sak.selskaper = sak.selskaper.filter((x) => !f.has(x.orgnr)); sak.antallSelskaper = sak.selskaper.length; brukt.push('selskapskobling'); }
  if (k.sektorer?.length) { sak.sektorer = k.sektorer; brukt.push('sektor'); }
  if (k.fase) { sak.fase = k.fase; brukt.push('politisk status'); }
  if (k.prioritet) { sak.prioritet = k.prioritet; sak.prioritert = k.prioritet !== 'lav' && sak.tittelGod; brukt.push('prioritet'); }
  if (k.konsekvens) { sak.betydning = k.konsekvens; sak.vurdering = k.konsekvens; brukt.push('konsekvensvurdering'); }
  if (k.historisk) { sak.prioritet = 'lav'; sak.prioritert = false; sak.salg = false; sak.merknad = 'Rådgiver: historisk referanse, ikke ny utvikling'; brukt.push('historisk referanse'); }
  sak.salg = sak.salg && sak.selskaper.some((x) => !x.kunde && x.status !== 'uavklart' && x.mulighet);
  sak.korrigert = brukt;
}

/** Hele setninger, høyst to og om lag 260 tegn. Avkorter aldri midt i et ord. */
export function toSetninger(t?: string, maks = 260, antall = 2): string {
  if (!t) return '';
  // Punktum i datoer («1. januar»), forkortelser («nr.», «jf.») og tall er ikke setningsslutt
  const x = t.replace(/\s+/g, ' ').replace(/^[«"»\s]+|[»"]$/g, '').trim()
    .replace(/(\d{1,2})\.(?=\s+(?:januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember|jan|feb|des)\b)/giu, '$1\u2024')
    .replace(/\b(nr|kap|jf|mv|bl\.a|m\.m|pkt|rv|ev|evt|ca|inkl|f\.eks|St|Prop|Innst|Meld|Dok|vedr|bl)\.(?=\s)/gu, '$1\u2024')
    .replace(/(\d)\.(?=\s+\d)/gu, '$1\u2024');
  const setn = x.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/gu) || [x];
  let ut = '';
  for (const s of setn.slice(0, antall)) { if ((ut + s).length > maks && ut) break; ut += s; }
  ut = ut.trim().replace(/\u2024/g, '.');
  if (ut.length > maks) ut = `${ut.slice(0, ut.lastIndexOf(' ', maks))} …`;
  return ut.charAt(0).toUpperCase() + ut.slice(1);
}

const RANG: Record<Fase, number> = { tidlig: 0, forslag: 1, vedtatt: 2 };
const dokDato = (s: Signal, d?: DokInfo) => (d?.dato || s.dato || s.funnet || '').slice(0, 10);
/** Typisk rådgivningsbehov ut fra hvor saken står, når den ikke er analysert */
function behovFor(art: Art, fase: Fase, frist?: Sak['frist'], ikraft?: Sak['ikraft']): string {
  if (art === 'Høringsforslag') return `Høringssvar${frist?.dato ? ` innen ${new Date(frist.dato).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long' })}` : ''} og dialog med departementet om utformingen.`;
  if (art === 'Lovforslag' || art === 'Forslag fra regjeringen') return 'Innspill til komiteen før innstillingen, og konsekvensvurdering for berørte virksomheter.';
  if (art === 'Representantforslag' || art === 'Verbalforslag' || art === 'Komitémerknad') return 'Følge komitébehandlingen og vurdere om berørte virksomheter bør gi innspill.';
  if (art === 'Utvalg og mandat' || art === 'Utredning' || art === 'Faglig anbefaling') return 'Innspill mens saken utredes, før et forslag sendes på høring.';
  if (fase === 'vedtatt') return `Tilpasning til de nye reglene${ikraft ? ` (${ikraft.tekst})` : ''} og dialog med forvaltningen om gjennomføringen.`;
  return 'Følge utviklingen og vurdere tidlig posisjonering før et konkret forslag foreligger.';
}
const TEKNISK = /lovteknisk|teknisk(?:e)? (?:endring|justering)|språklig(?:e)? endring|redaksjonell(?:e)? endring|oppretting av feil|rettinger av feil|opprydding/iu;
const IKRAFT = /(?:tre(?:r|de|dt)?\s+i\s+kraft|ikrafttred\w*)[^.]{0,80}?((?:\d{1,2}\.\s+\p{L}+\s+)?(?:19|20)\d{2})/iu;

/** Bygger sakene fra signalene. `muligheter` og `kunder` er listene fra visning.ts, slik at status per selskap følger
 *  den eksisterende tilstanden (status og oppfølging håndteres fortsatt per selskap).
 *
 *  Gruppering: et dokument som i seg selv er én sak (høring, lovproposisjon, representantforslag, utredning) gir én
 *  sak, og dokumenter om samme navngitte regelverk (i tittel eller ingress) slås sammen til én saksgang. Signaler fra
 *  brede dokumenter (budsjett, meldinger, NOU-er) følger saken for regelverket de nevner, ellers blir de egne saker. */
export function byggSaker(aktuelle: Signal[], koblinger: Map<string, { liste: Kobling[]; muligTotalt: number }>, dokumenter: Record<string, DokInfo>, radar: RadarFil,
  muligheter: { id: string; signal: string; orgnr: string }[], kunder: { signal: string; orgnr: string }[], { medKunder = true, iDag = new Date(), utenKi = false } = {}): Sak[] {
  const U = univers();
  const gyldige = aktuelle.filter((s) => {
    if (radar.vurderinger[s.id]?.status === 'irrelevant') return false;
    if (analyseFor(s).niva === 'ratreff') return false;
    // Budsjettlinjer («Post 01 Driftsutgifter …») og historiske referanser er ikke nye politiske saker
    return !(budsjett(s) || historisk(s) || /^\s*(?:Post|Kap\.?)\s+\d{2,4}\b/u.test(s.utdrag));
  });
  // Union-find over dokumenter som deler hovedregelverk
  const far = new Map<string, string>();
  const finn = (x: string): string => { const f = far.get(x); if (!f || f === x) return x; const r = finn(f); far.set(x, r); return r; };
  const forent = (a: string, b: string) => { const ra = finn(a), rb = finn(b); if (ra !== rb) far.set(rb, ra); };
  const hovedProsess = new Map<string, string>();
  const perDok = new Map<string, Signal[]>();
  for (const s of gyldige) (perDok.get(s.dok) || perDok.set(s.dok, []).get(s.dok)!).push(s);
  const fokDok = [...perDok.keys()].filter((k) => fokusert(dokumenter[k])).sort((a, b) => String(dokumenter[a]?.dato || '').localeCompare(String(dokumenter[b]?.dato || '')));
  for (const k of fokDok) {
    const d = dokumenter[k];
    const tekst = `${d.tittel} ${d.ingress || ''}`.toLowerCase();
    far.set(`d:${k}`, `d:${k}`);
    for (const s of perDok.get(k)!) {
      const p = prosess(s);
      if (!p || !tekst.includes(p)) continue;
      const før = hovedProsess.get(p);
      if (før) forent(før, `d:${k}`); else hovedProsess.set(p, `d:${k}`);
    }
  }
  const grupper = new Map<string, Signal[]>();
  for (const s of gyldige) {
    const p = prosess(s);
    const k = fokusert(dokumenter[s.dok]) ? finn(`d:${s.dok}`) : p && hovedProsess.has(p) ? finn(hovedProsess.get(p)!) : p ? `p:${p}` : `s:${s.id}`;
    (grupper.get(k) || grupper.set(k, []).get(k)!).push(s);
  }
  const mulPerSignal = new Map<string, { id: string; orgnr: string }[]>();
  for (const m of muligheter) (mulPerSignal.get(m.signal) || mulPerSignal.set(m.signal, []).get(m.signal)!).push(m);
  const kundePerSignal = new Map<string, Set<string>>();
  for (const k of kunder) (kundePerSignal.get(k.signal) || kundePerSignal.set(k.signal, new Set()).get(k.signal)!).add(k.orgnr);
  const idag = iDag.toISOString().slice(0, 10);

  const ut: Sak[] = [];
  for (const [gid, liste] of grupper) {
    // Saken får en stabil id: prosessnøkkelen, ellers første dokument eller signal (samme form som før)
    const id = gid.startsWith('p:') ? gid.slice(2) : gid.startsWith('d:') ? gid.slice(2) : gid.slice(2);
    const etterVekt = [...liste].sort((a, b) => analyseFor(b).vekt - analyseFor(a).vekt);
    // Saksgangen: ett steg per dokument, eldste først
    const dokListe = [...new Set(liste.map((x) => x.dok))].map((dok) => {
      const sig = etterVekt.filter((x) => x.dok === dok);
      const d = dokumenter[dok];
      const arter = sig.map((x) => artFor(x, d));
      const art = arter.sort((a, b) => FORMALITET[b] - FORMALITET[a])[0];
      const fase = sig.map((x) => ARTFASE[artFor(x, d)]).sort((a, b) => RANG[b] - RANG[a])[0];
      return { dok, d, sig, art, fase, dato: dokDato(sig[0], d) };
    }).sort((a, b) => a.dato.localeCompare(b.dato));
    const sisteDok = dokListe[dokListe.length - 1];
    const fase = dokListe.map((x) => x.fase).sort((a, b) => RANG[b] - RANG[a])[0];
    // Hoveddokumentet: det siste dokumentet som i seg selv er saken, ellers dokumentet med det viktigste signalet
    const fok = dokListe.filter((x) => fokusert(x.d)).sort((x, y) => FORMALITET[y.art] - FORMALITET[x.art] || y.dato.localeCompare(x.dato));
    const hoved = fok[0];
    const s = hoved ? hoved.sig[0] : etterVekt[0];
    const a = analyseFor(s);
    const d = dokumenter[s.dok];
    const art = hoved ? hoved.art : dokListe.find((x) => x.dok === s.dok)!.art;
    const kontekst = kontekstanalyse(s);
    const niva = liste.some((x) => analyseFor(x).niva === 'kommersiell') ? 'kommersiell' : a.niva;

    // Overskrift: KI, dokumentet, kildesetningen; ellers første hele setning (vises bare under Alle saker)
    const kiTittel = liste.map((x) => x.ki?.tittel).find((t) => tittelOk(t));
    const fraDok = hoved ? tittelFraDok(hoved.d) : undefined;
    let tittel = kiTittel || (fraDok && tittelOk(fraDok) ? fraDok : undefined) || tittelFraSignal(s, fase);
    const tittelGod = !!tittel && tittelOk(tittel);
    if (!tittel || !tittelGod) {
      // Uten godkjent overskrift: hele kildesetningen, ellers dokumentet og sakstypen. Aldri en avkuttet setning.
      const første = toSetninger(s.utdrag.replace(/^[\s»«"]+/u, ''), 220, 1).replace(/^[\s»«"]+/u, '');
      tittel = fraDok || (første.length <= 220 && !første.endsWith('…') ? første.replace(/\.$/, '') : `${art} i ${d?.tittel || 'dokumentet'}`);
    }

    // Hva er under vurdering: KI, ingressen til hoveddokumentet, endringen eller kildesetningen
    const ingress = hoved?.d?.ingress && !/^(?:Innstilling fr[aå]|Svar|Spørsmål)/u.test(hoved.d.ingress) ? hoved.d.ingress : undefined;
    const endring = s.endring && /^\p{Lu}/u.test(s.endring.trim()) && s.endring.length >= 40 ? s.endring : undefined;
    // Uten talerprefiks («Jens Stoltenberg: …»), punkttegn og løse anførselstegn fra kildeteksten
    const rens = (t: string) => t.replace(/^[\p{Lu}][\p{L}-]+(?: [\p{Lu}][\p{L}-]+){1,2}:\s+/u, '').replace(/\s*[•▪●]\s*/gu, ' ').replace(/^[»«"\s]+/u, '');
    const hva = toSetninger(rens(s.ki?.hvaEndres || ingress || endring || s.utdrag), 300);
    // Mulig betydning: bare konkrete vurderinger (KI eller dimensjon og sektor); generiske formuleringer vises ikke
    const kons = s.ki?.dyp?.konsekvenser?.length ? s.ki.dyp.konsekvenser : s.ki?.konsekvenser;
    const regelBetydning = a.betydning && !s.ki ? a.betydning.replace(/\s*Berører virksomheter med .*$/u, '') : undefined;
    const betydning = kons?.length ? toSetninger(kons.slice(0, 2).map((k) => k.tekst).join(' '), 300) : s.ki?.hvordan ? toSetninger(s.ki.hvordan, 300)
      : regelBetydning && !/^Kan påvirke rammevilkårene\.?$/u.test(regelBetydning) ? regelBetydning : undefined;

    // Selskaper: beste kobling per selskap på tvers av sakens signaler
    const per = new Map<string, SakSelskap & { rang: number }>();
    let bransje = 0;
    const kundeSett = new Set<string>();
    for (const x of liste) {
      const ax = analyseFor(x);
      const k = koblinger.get(x.id);
      const okX = kontekstanalyse(x).ok;
      bransje = Math.max(bransje, k?.muligTotalt || 0);
      for (const kb of k?.liste || []) {
        if (kb.niva === 'mulig' || kb.offentlig) continue;
        const mid = `${x.id}~${kb.orgnr}`;
        const t = radar.muligheter[mid];
        if (t?.status === 'avvist') continue;
        const harMul = (mulPerSignal.get(x.id) || []).find((m) => m.orgnr === kb.orgnr);
        const bredde = kb.bredde ?? 99;
        let status: KoblingStatus = 'uavklart';
        if ((t && ['lagret', 'vurdert', 'overfort'].includes(t.status)) || t?.ki?.relevant) status = 'bekreftet';
        else if (kb.niva === 'sannsynlig' && !kb.grunnprofil) status = okX ? 'bekreftet' : 'sannsynlig';
        else if (kb.niva === 'dokumentert') status = ax.egenRelevans && okX ? 'bekreftet' : 'sannsynlig';
        // Næringskoden alene: bare når begrepet er en konsesjon eller deles av svært få virksomheter
        else if (kb.grunnprofil && okX && (bredde <= 5 || (kb.lisens && bredde <= 8))) status = 'sannsynlig';
        if (status !== 'uavklart') for (const o of kundePerSignal.get(x.id) || []) if (o === kb.orgnr) kundeSett.add(o);
        const rang = { bekreftet: 0, sannsynlig: 1, uavklart: 2 }[status];
        const før = per.get(kb.orgnr);
        if (før && før.rang <= rang && (før.mulighet || !harMul)) continue;
        const info = U.per.get(kb.orgnr);
        per.set(kb.orgnr, { orgnr: kb.orgnr, navn: info?.navn || kb.navn, logo: info?.logo, status, kunde: medKunder && kb.kunde, grunn: kb.grunn[0] || '', mulighet: status === 'uavklart' && !t ? før?.mulighet : harMul ? harMul.id : t ? mid : før?.mulighet, tilstand: t?.status ?? før?.tilstand, ansvarlig: t?.ansvarlig ?? før?.ansvarlig, rang: Math.min(rang, før?.rang ?? 9) });
      }
    }
    const selskaper = [...per.values()].sort((x, y) => x.rang - y.rang || Number(y.kunde) - Number(x.kunde) || Number(!!y.logo) - Number(!!x.logo) || x.navn.localeCompare(y.navn, 'nb')).map(({ rang: _r, ...x }) => x);
    // Bransjetreff gir aldri salgsmulighet
    const salg = kontekst.ok && tittelGod && selskaper.some((x) => !x.kunde && x.status !== 'uavklart' && x.mulighet);

    // Frist: nærmeste dokumenterte milepæl fram i tid, ellers en varslet periode
    const mil = liste.map((x) => x.milepael).filter((m): m is NonNullable<Signal['milepael']> => !!m);
    const fram = mil.filter((m) => m.dato && m.dato >= idag).sort((x, y) => x.dato!.localeCompare(y.dato!))[0];
    // En varslet periode uten dato gjelder bare når den står i det nyeste dokumentet (ellers kan steget allerede ha skjedd)
    const periode = !fram ? sisteDok.sig.map((x) => x.milepael).find((m) => m && (m.periode || !m.dato) && !/^(?:19|20)\d{2}$/.test(m.periode || '')
      // En varslet høring er allerede passert når saken er et lovforslag, en høring eller en innstilling
      && !(/høring/iu.test(`${m.periode || ''} ${m.tekst}`) && ['Lovforslag', 'Høringsforslag', 'Innstilling', 'Komitémerknad', 'Verbalforslag'].includes(sisteDok.art))) : undefined;
    const frist = fram ? { dato: fram.dato, tekst: fram.tekst, dager: Math.round((new Date(fram.dato!).getTime() - iDag.getTime()) / 864e5), omtrentlig: fram.omtrentlig } : periode ? { tekst: periode.periode || periode.tekst } : undefined;
    // Ikrafttredelse: foreslått (i et forslag) eller vedtatt (i et vedtak)
    const ik = liste.map((x) => ({ x, m: IKRAFT.exec(x.utdrag) })).find((y) => y.m);
    const ikraft = ik ? { tekst: ik.m![1], vedtatt: ARTFASE[artFor(ik.x, dokumenter[ik.x.dok])] === 'vedtatt' } : undefined;

    // Prioritet: politisk betydning og kommersiell relevans vurderes hver for seg
    const navngitt = !!(prosess(s) || objekt(s)) || tittelGod;
    const formell = Math.max(...dokListe.map((x) => FORMALITET[x.art]));
    const teknisk = TEKNISK.test(`${tittel} ${hva}`);
    const konkret = (navngitt ? 12 : 0) + (s.ki?.hvaEndres ? 8 : 0) + (/\d[\d ,.]*\s*(?:prosent|kroner|mill|mrd)|\d{1,2}\.\s*\p{L}+\s*(?:19|20)\d{2}/u.test(s.utdrag) ? 5 : 0) - (teknisk ? 25 : 0) - (tittelGod ? 0 : 8);
    const dager = frist?.dager;
    const paavirk = fase === 'tidlig' ? (navngitt ? 10 : 0) : fase === 'forslag' ? (dager != null && dager >= 0 && dager <= 60 ? 14 : 6) : (dager != null && dager >= 0 ? 4 : 0);
    const flertall = art === 'Komitémerknad' && /\b(?:flertallet|komiteen)\b/iu.test(s.utdrag.slice(0, 60)) ? 6 : 0;
    const politisk = Math.max(0, Math.min(100, formell + konkret + paavirk + flertall + Math.min(10, (dokListe.length - 1) * 5) - (kontekst.ok ? 0 : 25)));
    const dir = selskaper.filter((x) => x.status === 'bekreftet').length;
    const mulig = selskaper.filter((x) => x.status === 'sannsynlig').length;
    const kommersiell = Math.max(0, Math.min(100, (niva === 'kommersiell' ? 20 : niva === 'politisk' ? 5 : 0) + Math.min(40, dir * 15) + Math.min(15, mulig * 4) + Math.min(20, kundeSett.size * 10) + (liste.some((x) => analyseFor(x).egenRelevans) ? 10 : 0) - (teknisk ? 15 : 0)));
    // Høy: konkret og formelt nok, og med påviste berørte virksomheter. Tekniske endringer er aldri prioritert.
    const prioritet: Sak['prioritet'] = teknisk ? 'lav' : tittelGod && kontekst.ok && ((politisk >= 50 && kommersiell >= 45) || (politisk >= 62 && kommersiell >= 34)) ? 'høy'
      : (politisk >= 35 && kommersiell >= 25) || (politisk >= 55 && kommersiell >= 15) ? 'middels' : 'lav';
    const vekt = Math.round(politisk * 0.55 + kommersiell * 0.45);
    const sektorer = [...new Set(liste.flatMap((x) => hovedsektorerFor(x)))];
    const behov = s.ki?.dyp?.radgivningsbehov || s.ki?.behov;
    // Flere journalposter eller dokumenter av samme slag samme dag er ett steg i saksgangen
    const steg: (typeof dokListe[number] & { flereDok: number })[] = [];
    for (const x of dokListe) {
      const f = steg[steg.length - 1];
      if (f && f.dato === x.dato && f.art === x.art) { f.flereDok++; f.sig.push(...x.sig); continue; }
      steg.push({ ...x, sig: [...x.sig], flereDok: 0 });
    }
    const hendelser: SakHendelse[] = steg.slice(-12).map((x) => ({
      id: x.dok, dato: x.dato || undefined, type: x.art, fase: x.fase, tittel: (tittelFraDok(x.d) && tittelOk(tittelFraDok(x.d)) ? tittelFraDok(x.d)! : x.d?.tittel) || lagTittel(x.sig[0]),
      dok: x.d?.tittel, url: x.d?.url, avsender: (x.d?.avsender || x.sig[0].avsender || '').replace(/\s*\(.*\)$/, '').replace(/^Forslagsstillere:.*$/u, 'Forslagsstillerne'),
      utdrag: [...x.sig].sort((p, q) => (p.sted.side ?? 0) - (q.sted.side ?? 0) || (p.sted.avsnitt ?? 0) - (q.sted.avsnitt ?? 0)).slice(0, 4)
        .map((y) => ({ id: y.id, tekst: y.utdrag.length > 700 ? `${y.utdrag.slice(0, y.utdrag.lastIndexOf(' ', 700))} …` : y.utdrag, side: y.sted.side, avsnitt: y.sted.avsnitt, kapittel: y.sted.kapittel })),
      flere: Math.max(0, x.sig.length - 4), dokumenter: x.flereDok + 1,
    }));
    const funnetListe = liste.map((x) => (x.forste || x.funnet || '').slice(0, 10)).filter(Boolean).sort();
    const sak: Sak = {
      id, tittel, tittelGod, type: art, fase, saertype: art === 'Utvalg og mandat' ? art : undefined, sektorer, avsender: ((hoved || sisteDok).d?.avsender || s.avsender || '').replace(/\s*\(.*\)$/, '').replace(/^Forslagsstillere:.*$/u, 'Stortingsrepresentanter'),
      publisert: dokListe[0].dato || undefined, dato: sisteDok.dato || undefined, funnet: funnetListe[0], sist: funnetListe[funnetListe.length - 1],
      hva, betydning, vurdering: betydning || '', behov: behov || behovFor(art, fase, frist, ikraft), behovAnalysert: !!behov,
      signal: s.id, signaler: liste.length, ider: liste.map((x) => x.id), hendelser,
      selskaper: selskaper.slice(0, 40), antallSelskaper: selskaper.length, bransje, kunder: kundeSett.size,
      frist, ikraft, kategori: a.kategori, vekt, politisk, kommersiell, prioritet, prioritert: prioritet !== 'lav' && tittelGod && kontekst.ok,
      tidskritisk: dager != null && dager >= 0 && dager <= 45,
      analyse: liste.some((x) => x.ki) ? 'ki' : kontekst.ok ? 'kontekst' : 'uavklart', merknad: kontekst.merknad, salg, niva,
      dokTittel: d?.tittel, dokUrl: d?.url,
    };
    if (!utenKi) brukKi(sak, dokListe.map((x) => x.dok));
    brukKorreksjon(sak, radar.korreksjoner?.[sak.id]);
    ut.push(sak);
  }
  return ut.sort((x, y) => Number(y.prioritert) - Number(x.prioritert) || y.vekt - x.vekt);
}
