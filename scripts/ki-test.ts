// Historisk test av hele kjeden: fulltekst → grovsortering (regelmotoren) → saksutvalg → selskapsutvalg → KI-analyse.
// Testsettet (data/ki/test/testsett.json) inneholder bare det som var tilgjengelig da saken først kunne oppdages.
// Fasiten (data/ki/test/fasit.json) leses først etter analysen og sendes aldri til modellen.
//
//   npx tsx scripts/ki-test.ts            regeldelen (gratis): oppdages signalet, sendes det videre, finnes selskapene?
//   npx tsx scripts/ki-test.ts --ki       hele kjeden med KI, innenfor potten for testing (høyst $0,30 per testkjøring)
import { readFileSync, writeFileSync } from 'node:fs';
// @ts-expect-error JavaScript-modul uten typer
import { finnSignaler, prioriter } from './lib/radar/signaler.mjs';
import { alleSelskaper } from '@/lib/radar/selskaper';
import { koblinger, lagIndeks } from '@/lib/radar/kobling';
import type { DokInfo, Signal } from '@/lib/radar/typer';
import { KiKjoring, BudsjettStopp, bruktIMåned, grenser, TESTANDEL } from '@/lib/ki/budsjett';
import { analyserBunke, MODELL_BILLIG, MODELL_GRUNDIG, type SakGrunnlag, type KiAnalyse } from '@/lib/ki/agent';
import { lesForbruk, skrivKi, lesAnalyser } from '@/lib/ki/lager';
import { velgKandidater } from '@/lib/ki/kandidater';
import { univers } from '@/lib/pa/univers';

const MED_KI = process.argv.includes('--ki');
type Avsnitt = { n: number; side?: number | null; kapittel?: string; tekst: string };
const TS = JSON.parse(readFileSync('data/ki/test/testsett.json', 'utf8')) as { saker: { id: string; oppdaget: string; tvungen?: boolean; dokument: { id: string; kilde: string; dokType: string; tittel: string; avsender: string; dato: string; url: string; avsnitt: Avsnitt[] } }[] };

(async () => {
  const selskaper = await alleSelskaper({});
  const indeks = lagIndeks(selskaper);
  const perOrg = new Map(selskaper.map((s) => [s.orgnr, s]));
  const U = univers();
  const grunnlag: SakGrunnlag[] = [];
  const regel: Record<string, { signaler: number; sendt: number; utdrag: { id: string; side?: number; tekst: string }[]; kandidater: string[] }> = {};

  for (const t of TS.saker) {
    const d = t.dokument;
    const dok = { ...d, avsnitt: undefined };
    let sig: Signal[] = finnSignaler(dok, d.avsnitt.map((a) => ({ ...a, side: a.side ?? undefined })), { maks: 400 });
    // Tvungne testsaker (kjente irrelevante tekster) sendes videre selv om regelmotoren ikke fant noe
    if (!sig.length && t.tvungen) sig = d.avsnitt.map((a) => ({ id: `${t.id}-${a.n}`, dok: d.id, utdrag: a.tekst, kontekst: '', sted: { kapittel: a.kapittel, avsnitt: a.n }, bransjer: [], dimensjoner: [], retning: [], type: 'intensjon', avsender: d.avsender } as unknown as Signal));
    for (const s of sig) { s.prioritet = prioriter(s, { iDag: new Date(t.oppdaget), dokDato: d.dato }); s.dato = d.dato; s.funnet = t.oppdaget; }
    sig.sort((a, b) => (b.prioritet?.total || 0) - (a.prioritet?.total || 0));
    const dokInfo = { kilde: d.kilde, dokType: d.dokType, tittel: d.tittel, dato: d.dato, avsender: d.avsender, status: 'analysert', fulltekst: true } as DokInfo;
    const tilKandidater = (liste: Signal[]) => {
      const per = new Map<string, { orgnr: string; grunn: string; rang: number }>();
      for (const s of liste) for (const k of koblinger(s, dokInfo, indeks).liste) {
        const rang = { dokumentert: 0, sannsynlig: 1, mulig: 2 }[k.niva];
        const f = per.get(k.orgnr); if (!f || f.rang > rang) per.set(k.orgnr, { orgnr: k.orgnr, rang, grunn: k.grunn[0] || '' });
      }
      const tekst = `${d.tittel} ${liste.map((s) => `${s.utdrag} ${s.kontekst || ''}`).join(' ')}`;
      return velgKandidater(tekst, [...per.values()], selskaper, (o) => U.per.get(o)?.omsetningNok || 0);
    };
    const utdragAv = (s: Signal) => ({ id: s.id, dok: d.id, dokType: d.dokType, dokTittel: d.tittel, avsender: d.avsender, dato: d.dato, kapittel: s.sted?.kapittel, side: s.sted?.side, avsnitt: s.sted?.avsnitt, tekst: s.utdrag.slice(0, 700), kontekst: (s.kontekst || '').slice(0, 900) });
    // Samme saksdannelse som i produksjon: et høringsnotat er én sak (de seks viktigste utdragene); en plattform er et
    // bredt dokument der hvert signal er en egen sak (de 15 viktigste etter regelprioritet går videre)
    const fokusert = d.dokType === 'Høringsnotat' || t.tvungen;
    const saker = fokusert ? [sig.slice(0, 6)] : sig.slice(0, 15).map((s) => [s]);
    regel[t.id] = { signaler: sig.length, sendt: saker.flat().length, utdrag: saker.flat().map((s) => ({ id: s.id, side: s.sted?.side, tekst: s.utdrag.slice(0, 160) })), kandidater: [] };
    saker.forEach((liste, i) => {
      const kandidater = tilKandidater(liste);
      // Falsk kandidat (fra fasiten ville vært juks; her legges et meieri bevisst til gjeldssaken for å teste avvisning)
      if (t.id === 't2') { const tine = perOrg.get('947942638'); if (tine && !kandidater.some((k) => k.orgnr === tine.orgnr)) kandidater.push({ orgnr: tine.orgnr, navn: tine.navn, naering: tine.naceTekst?.join('; '), formaal: tine.formaal?.slice(0, 220), lisenser: undefined, radarensGrunn: 'bransje' }); }
      regel[t.id].kandidater.push(...kandidater.map((k) => k.orgnr));
      grunnlag.push({ id: `${t.id}-${i}`, plattform: 'pa', tittelForelopig: liste[0].utdrag.slice(0, 120), grunnlag: 'fulltekst', art: d.dokType, utdrag: liste.map(utdragAv), kandidater, dokumenter: [{ id: d.id, versjon: 'test' }] });
    });
  }

  let analyser: KiAnalyse[] = [];
  let kostnad = 0;
  if (MED_KI) {
    if (!process.env.ANTHROPIC_API_KEY) { console.error('Mangler ANTHROPIC_API_KEY'); process.exit(1); }
    const forbruk = lesForbruk();
    const brukt = bruktIMåned(forbruk).per;
    // Testene har sin egen del av potten (TESTANDEL); manuelle analyser i dashbordet bruker resten
    const kj = new KiKjoring({ ...brukt, manuell: brukt.manuell + Math.max(0, grenser().potter.manuell - TESTANDEL) }, 'felles', 'historisk test', 'manuell');
    // Egen grense for testkjøringer innenfor potten for manuelle analyser og testing
    (kj.g as { kjoring: number }).kjoring = Math.min(kj.g.kjoring, 0.3);
    try {
      for (let i = 0; i < grunnlag.length && !kj.erStoppet; i += 5) analyser.push(...await analyserBunke(kj, grunnlag.slice(i, i + 5), { modell: MODELL_BILLIG, pott: 'manuell', formaal: 'test' }));
      for (const a of analyser.filter((x) => x.prioritet === 'høy').slice(0, 2)) {
        const g = grunnlag.find((x) => x.id === a.sak)!;
        const [b] = await analyserBunke(kj, [g], { modell: MODELL_GRUNDIG, maxTokens: 5000, pott: 'manuell', formaal: 'test grundig', ekstra: 'Saken er vurdert som høy prioritet i en første gjennomgang. Kontroller vurderingen kritisk.\n' });
        if (b) analyser = analyser.map((x) => (x.sak === b.sak ? b : x));
      }
    } catch (e) { if (!(e instanceof BudsjettStopp)) throw e; }
    kostnad = kj.logg.kostnad;
    kj.logg.funn = analyser.filter((a) => !a.ingenFunn).length; kj.logg.ingenFunn = analyser.length - kj.logg.funn; kj.logg.analyserteDokumenter = TS.saker.length;
    if (kj.logg.kall.length || kj.logg.feil.length) { forbruk.kjoringer.unshift(kj.logg); skrivKi(lesAnalyser(), forbruk); }
    if (kj.logg.feil.length) console.log('Feil:', kj.logg.feil.join(' | '));
  }

  // ---------- Evaluering mot fasiten (leses først nå) ----------
  const F = JSON.parse(readFileSync('data/ki/test/fasit.json', 'utf8'));
  const RANG = { lav: 0, middels: 1, høy: 2 } as const;
  const rapport: Record<string, unknown> = {};
  for (const t of TS.saker) {
    const f = F.saker[t.id]; const r = regel[t.id];
    const mine = analyser.filter((a) => a.sak.startsWith(`${t.id}-`));
    const res: Record<string, unknown> = { navn: f.navn, signaler: r.signaler, sendtVidere: r.sendt };
    for (const fu of f.funn as { side: number | number[]; mønster: string; status: string[]; prioritetMin: keyof typeof RANG; selskaper: string[]; konsekvensOrd: string[]; senereUtvikling?: { dato: string }[] }[]) {
      const rx = new RegExp(fu.mønster, 'iu');
      const sider = ([] as number[]).concat(fu.side);
      const fanget = r.utdrag.filter((u) => rx.test(u.tekst) || (u.side && sider.includes(u.side) && rx.test(u.tekst)));
      res['1 oppdaget av grovsorteringen'] = fanget.length > 0;
      res['selskaper i forhåndsutvalget'] = fu.selskaper.map((o) => `${perOrg.get(o)?.navn || o}: ${r.kandidater.includes(o) ? 'ja' : 'nei'}`);
      if (!MED_KI) continue;
      const a = mine.find((x) => !x.ingenFunn && x.signaler.some((id) => fanget.some((u) => u.id === id)));
      res['1 oppdaget av KI'] = !!a;
      if (!a) continue;
      res.overskrift = a.overskrift; res.hvaSkjer = a.hvaSkjer;
      res['2 forstår hva som endres'] = fu.konsekvensOrd.slice(0, 1).every((o) => new RegExp(o, 'iu').test(`${a.hvaSkjer} ${a.overskrift}`));
      res['3 riktige virksomheter'] = fu.selskaper.map((o) => `${perOrg.get(o)?.navn || o}: ${a.selskaper.some((s) => s.orgnr === o) ? 'ja' : 'nei'}`);
      res['4 konkret konsekvens'] = fu.konsekvensOrd.every((o) => new RegExp(o, 'iu').test(`${a.konsekvenser} ${a.selskaper.map((s) => s.hvorfor).join(' ')} ${a.berorteTyper.join(' ')}`));
      res['5 riktig status'] = `${a.status} (${fu.status.includes(a.status) ? 'riktig' : 'feil'})`;
      res['6 prioritet'] = `${a.prioritet} (${RANG[a.prioritet] >= RANG[fu.prioritetMin] ? 'riktig' : 'for lav'}): ${a.prioritetGrunn}`;
      res['7 rådgivningsbehov'] = a.behov;
      const senere = fu.senereUtvikling?.[fu.senereUtvikling.length - 1]?.dato;
      res['8 varslet tidlig nok'] = senere ? `${Math.round((new Date(`${senere.length === 7 ? `${senere}-01` : senere}`).getTime() - new Date(t.oppdaget).getTime()) / (30.4 * 864e5))} måneder før konkret forslag; varsle=${a.varsle}` : `varsle=${a.varsle}`;
    }
    if (MED_KI) {
      const neg = (f.negativeMønstre || []) as string[];
      res['negative treff avvist'] = neg.map((m) => { const a = mine.find((x) => x.signaler.some((id) => r.utdrag.find((u) => u.id === id && new RegExp(m, 'iu').test(u.tekst)))); return `${m}: ${!a ? 'ikke sendt' : a.ingenFunn ? 'avvist' : `RAPPORTERT (${a.prioritet})`}`; });
      if (f.forventIngenFunn) res['avstod fra funn'] = mine.every((a) => a.ingenFunn);
      const falske = (F.falskeKoblinger?.[t.id] || []) as string[];
      if (falske.length) res['falske koblinger avvist'] = falske.map((o) => `${perOrg.get(o)?.navn || o}: ${mine.some((a) => a.selskaper.some((s) => s.orgnr === o)) ? 'GODTATT' : 'avvist'}`);
      res['funn totalt'] = `${mine.filter((a) => !a.ingenFunn).length} av ${mine.length} saker`;
    }
    if (f.kjenteHull) res['kjente hull'] = f.kjenteHull;
    rapport[t.id] = res;
  }
  const ut = { tid: new Date().toISOString(), medKi: MED_KI, kostnad, modeller: MED_KI ? [MODELL_BILLIG, MODELL_GRUNDIG] : [], resultat: rapport, analyser: MED_KI ? analyser : undefined };
  writeFileSync(`data/ki/test/resultat${MED_KI ? '' : '-regler'}.json`, JSON.stringify(ut, null, 1));
  console.log(JSON.stringify({ kostnad, resultat: rapport }, null, 1));
})();
