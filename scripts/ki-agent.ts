// KI-agenten for WA Public Affairs og WA Helse. Kjøres i GitHub Actions etter radaren (npx tsx scripts/ki-agent.ts).
//
// Arbeidsdeling: alt som kan gjøres med vanlig kode gjøres før modellen kalles.
//  1. Innhenting, fulltekst, grovsortering (regelmotoren) og saksgruppering er allerede gjort av radaren.
//  2. Her velges kandidatsakene med vanlig kode: nye eller endrede saker med politisk tyngde, uten analyse fra før.
//     En sak analyseres ikke på nytt så lenge dokumentene (ID og versjon) er de samme.
//  3. For hver sak sendes bare utvalgte utdrag (kapittel, side, sammenheng, dokumenttype, avsender) og et lite
//     forhåndsutvalg kandidatselskaper. Flere saker samles i samme kall.
//  4. Rimelig modell analyserer alle kandidatene; grundig modell bare de få som får høy prioritet (egen pott).
//  5. Alle kall går gjennom budsjettet (lib/ki/budsjett.ts). Ingen nye forsøk; første feil stopper kjøringen.
//
// Valg: --plattform=pa,helse  --maks=12  --tørr (ingen kall: viser kandidater og øvre kostnadsgrense)
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { bygg, muligheter, kundeoppfolging } from '@/lib/radar/visning';
import { byggSaker, type Sak } from '@/lib/radar/sak';
import { tomRadar } from '@/lib/radar/typer';
import { KiKjoring, BudsjettStopp, bruktIMåned, grenser, øvreGrense } from '@/lib/ki/budsjett';
import { analyserBunke, sakTekst, PRINSIPPER, MODELL_BILLIG, MODELL_GRUNDIG, type SakGrunnlag, type KiAnalyse } from '@/lib/ki/agent';
import { lesAnalyser, lesForbruk, skrivKi } from '@/lib/ki/lager';
import { velgKandidater } from '@/lib/ki/kandidater';
import { univers } from '@/lib/pa/univers';

const arg = (n: string, d = '') => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d;
const TØRR = process.argv.includes('--tørr') || process.argv.includes('--torr');
const PLATTFORMER = arg('plattform', 'pa,helse').split(',');
// Lavt tak inntil rådgiverne har vurdert kvaliteten på de første analysene
const MAKS = +arg('maks', '12');
const BUNKE = 3;
const iDag = new Date();
const dagerSiden = (d?: string) => (d ? (iDag.getTime() - new Date(d).getTime()) / 864e5 : 9999);
const hash = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 16);

let utenKandidat = 0;
async function paKandidater(): Promise<{ grunnlag: SakGrunnlag; vekt: number }[]> {
  const radar = tomRadar(); // bare offentlige data i CI; kundestatus legges på i dashbordet
  const data = await bygg(radar);
  const saker: Sak[] = byggSaker(data.aktuelle, data.koblinger, data.dokumenter, radar, muligheter(data.aktuelle, data.koblinger, radar), kundeoppfolging(data.aktuelle, data.koblinger, radar), { medKunder: false, iDag, utenKi: true });
  const perId = new Map(data.aktuelle.map((s) => [s.id, s]));
  const U = univers();
  const ut: { grunnlag: SakGrunnlag; vekt: number }[] = [];
  for (const sak of saker) {
    // Vanlig kode avgjør hva som er verdt å analysere: ny utvikling siste 45 dager (eller kommende frist) og politisk tyngde
    const frisk = dagerSiden(sak.dato) <= 45 || (sak.frist?.dager !== undefined && sak.frist.dager >= 0 && sak.frist.dager <= 90);
    if (!frisk || (!sak.prioritert && sak.politisk < 45)) continue;
    const signaler = sak.ider.map((id) => perId.get(id)!).filter(Boolean).sort((a, b) => b.prioritet.total - a.prioritet.total);
    const dokIder = [...new Set(signaler.map((s) => s.dok))];
    const utdrag = signaler.slice(0, 6).map((s) => { const d = data.dokumenter[s.dok] || {} as never; return {
      id: s.id, dok: s.dok, dokType: d.dokType || s.kilde, dokTittel: d.tittel || '', avsender: d.avsender || s.avsender, dato: (d.dato || s.dato || '').slice(0, 10),
      kapittel: s.sted?.kapittel, side: s.sted?.side, avsnitt: (s.sted as { avsnitt?: number })?.avsnitt, tekst: s.utdrag.slice(0, 700), kontekst: (s.kontekst || '').slice(0, 900) }; });
    const rang = { bekreftet: 0, sannsynlig: 1, uavklart: 2 } as const;
    const tekst = `${utdrag.map((u) => `${u.dokTittel} ${u.tekst} ${u.kontekst}`).join(' ')} ${sak.tittel}`;
    const kandidater = velgKandidater(tekst, sak.selskaper.map((k) => ({ orgnr: k.orgnr, grunn: k.grunn, rang: rang[k.status] })), data.selskaper, (o) => U.per.get(o)?.omsetningNok || 0);
    // KI brukes bare til den individuelle vurderingen av en mulig salgsmulighet: saken må ha minst én konkret
    // kandidat funnet av vanlig kode (avhengighet i lisens, formål eller næring, eller radarens direkte/sannsynlige
    // kobling). Rene bransjetreff og saker uten selskaper håndteres av regelmotoren alene og koster ingenting.
    // Virksomheter som er tatt ut av salgsarbeidet i selskapsregisteret, vurderes ikke for salg
    const konkrete = kandidater.filter((k) => U.per.get(k.orgnr)?.salg !== false).filter((k) => k.radarensGrunn?.startsWith('Avhengighet') || sak.selskaper.some((x) => x.orgnr === k.orgnr && ((x.status === 'bekreftet' && !/^Nevnt i kildeteksten/.test(x.grunn || '')) || /^Tidligere myndighetsdialog/.test(x.grunn || '')))).slice(0, 10);
    if (!konkrete.length) { utenKandidat++; continue; }
    const helFulltekst = signaler.some((s) => !s.metadata && data.dokumenter[s.dok]?.fulltekst);
    const prioritet = sak.politisk * 0.5 + sak.kommersiell * 0.3 + (sak.fase === 'tidlig' ? 10 : 0) + ((sak.frist?.dager ?? 99) <= 30 ? 8 : 0) - dagerSiden(sak.dato) / 10
      // Saker der ordningen eller bestemmelsen virksomhetene er avhengige av er nevnt, går foran rene koblinger
      + (konkrete.some((k) => k.radarensGrunn?.startsWith('Avhengighet')) ? 15 : 0);
    ut.push({ vekt: prioritet, grunnlag: { id: sak.id, plattform: 'pa', tittelForelopig: sak.tittel, fase: sak.fase, art: sak.type, grunnlag: helFulltekst ? 'fulltekst' : 'ingress', utdrag, kandidater: konkrete,
      frist: sak.frist ? `${sak.frist.tekst}${sak.frist.dato ? ` (${sak.frist.dato.slice(0, 10)})` : ''}` : undefined,
      // Saksgangen fra eInnsyn (strukturert, hentet med kode) og andre steg i samme prosess
      saksgang: sak.saksgang?.poster.slice(-25).map((p) => `${p.dato || ''} ${p.retning}: ${p.tittel}${p.parter.length ? ` (${p.parter.slice(0, 3).join(', ')})` : ''}`),
      tidligereSteg: sak.relaterte?.map((r) => `${(r.dato || '').slice(0, 10)} ${r.type}: ${r.tittel.slice(0, 200)}`),
      // Nye journalposter (for eksempel høringssvar) gir ny analyse når saksgangen har vokst vesentlig
      dokumenter: [...dokIder.map((id) => ({ id, versjon: (data.dokumenter[id] as { versjon?: string })?.versjon, hash: (data.dokumenter[id] as { hash?: string })?.hash?.slice(0, 16) })),
        ...(sak.saksgang ? [{ id: `einnsyn:${sak.saksgang.dok}`, versjon: String(Math.floor(sak.saksgang.poster.length / 8)) }] : [])] } });
  }
  return ut;
}

/** WA Helse: nye beslutninger i Beslutningsforum der metoden ikke innføres, innføres med begrensning eller vilkår. */
function helseKandidater(): { grunnlag: SakGrunnlag; vekt: number }[] {
  const fil = 'data/access.json';
  if (!existsSync(fil)) return [];
  const a = JSON.parse(readFileSync(fil, 'utf8')) as { beslutningsforum: { dato: string; dokumenter?: { protokoll?: string }; saker: { sak: string; ider: string[]; tittel: string; beslutning: string; status: string }[] }[]; metoder: Record<string, { selskap?: string; legemiddel?: string }> };
  const ut: { grunnlag: SakGrunnlag; vekt: number }[] = [];
  const sett = new Set<string>();
  for (const m of a.beslutningsforum || []) {
    if (dagerSiden(m.dato) > 60) continue;
    for (const s of m.saker) {
      const spesiell = s.status !== 'innfort' || /ikke innføres|ikke tas i bruk|begrens|vilkår|forutsetning|kun (?:til|ved)|avslutt/i.test(s.beslutning);
      if (!spesiell || !s.beslutning) continue;
      const met = s.ider.map((i) => a.metoder?.[i]).find(Boolean);
      // Uten kjent leverandør er det ingen salgsmulighet å vurdere; vises som vanlig i Beslutningsforum
      if (!met?.selskap) { utenKandidat++; continue; }
      if (sett.has(s.ider[0])) continue; // samme metode i flere møter: siste beslutning holder
      sett.add(s.ider[0]);
      const id = `bf-${s.sak}`;
      ut.push({ vekt: 40 + (s.status === 'ikke-innfort' ? 10 : 0), grunnlag: {
        id, plattform: 'helse', tittelForelopig: s.tittel.slice(0, 140), art: 'Beslutning i Beslutningsforum', fase: 'vedtatt', grunnlag: 'protokoll',
        utdrag: [{ id, dok: `bf-${m.dato}`, dokType: 'Protokoll fra Beslutningsforum', dokTittel: `Beslutningsforum ${m.dato} sak ${s.sak}`, avsender: 'Beslutningsforum for nye metoder', dato: m.dato, tekst: s.beslutning.slice(0, 900), kontekst: `Metode: ${s.tittel}. Status i registeret: ${s.status}.` }],
        kandidater: met?.selskap ? [{ orgnr: `nm-${s.ider[0]}`, navn: met.selskap, profil: met.legemiddel ? `Leverandør av ${met.legemiddel}` : undefined, radarensGrunn: 'Leverandør av metoden i Nye metoder' }] : [],
        dokumenter: [{ id: `bf-${s.sak}`, versjon: hash(s.beslutning) }],
      } });
    }
  }
  return ut;
}

/** Er saken analysert før med de samme dokumentene (ID og versjon)? */
function allerede(g: SakGrunnlag, analyser: Record<string, KiAnalyse>) {
  const nøkkel = (d: { id: string; versjon?: string; hash?: string }) => `${d.id}@${d.hash || d.versjon || ''}`;
  const mine = new Set(g.dokumenter.map(nøkkel));
  return Object.values(analyser).find((a) => a.plattform === g.plattform && a.dokumenter.length === mine.size && a.dokumenter.every((d) => mine.has(nøkkel(d))) && g.utdrag.every((u) => a.signaler.includes(u.id) || a.sak === g.id));
}

(async () => {
  const fil = lesAnalyser();
  const forbruk = lesForbruk();
  const brukt = bruktIMåned(forbruk).per;
  const g = grenser();
  const kj = new KiKjoring({ ...brukt }, 'felles', 'automatisk', 'lopende');

  const alle: { grunnlag: SakGrunnlag; vekt: number }[] = [];
  if (PLATTFORMER.includes('pa')) alle.push(...(await paKandidater()));
  if (PLATTFORMER.includes('helse')) alle.push(...helseKandidater());
  const nye = alle.filter((x) => { const a = allerede(x.grunnlag, fil.analyser); if (a) { kj.logg.gjenbrukt++; return false; } return true; })
    .sort((a, b) => b.vekt - a.vekt);
  const denne = nye.slice(0, MAKS);
  console.log(`KI: ${alle.length} mulige salgsmuligheter til vurdering (${utenKandidat} saker uten konkret selskapskobling håndteres uten KI), ${kj.logg.gjenbrukt} allerede analysert, ${nye.length} nye. Brukt denne måneden: ${JSON.stringify(brukt)}; grenser ${JSON.stringify(g)}`);

  if (TØRR || !process.env.ANTHROPIC_API_KEY) {
    let sum = 0;
    for (let i = 0; i < denne.length; i += BUNKE) sum += øvreGrense(MODELL_BILLIG, PRINSIPPER + denne.slice(i, i + BUNKE).map((x) => sakTekst(x.grunnlag)).join('\n') + '#'.repeat(2500), 16000) || 0;
    console.log(`KI: ${TØRR ? 'tørrkjøring' : 'mangler ANTHROPIC_API_KEY'}; øvre kostnadsgrense for ${denne.length} saker med ${MODELL_BILLIG}: $${sum.toFixed(4)}`);
    for (const x of denne.slice(0, 15)) console.log(' ', x.grunnlag.plattform, Math.round(x.vekt), x.grunnlag.grunnlag, x.grunnlag.tittelForelopig.slice(0, 90), `(${x.grunnlag.kandidater.length} kandidater)`);
    if (process.env.KI_VIS) for (const x of denne) console.log(JSON.stringify({ t: x.grunnlag.tittelForelopig.slice(0, 80), k: x.grunnlag.kandidater.map((k) => `${k.navn}: ${k.radarensGrunn}`), ...(process.env.KI_VIS === "2" ? { u: x.grunnlag.utdrag.slice(0, 3).map((u) => `[${u.dato} ${u.dokType} ${u.avsender || ""}${u.side ? " s." + u.side : ""}] ${u.tekst.slice(0, 450)}`), g: x.grunnlag.grunnlag, f: x.grunnlag.frist } : {}) }));
    if (!TØRR) { fil.ko = { tid: iDag.toISOString(), antall: nye.length, saker: nye.slice(0, 50).map((x) => x.grunnlag.id) }; skrivKi(fil, forbruk); }
    return;
  }

  const ferdige = new Set<string>();
  const lagre = (a: KiAnalyse) => { fil.analyser[`${a.plattform}:${a.sak}`] = a; ferdige.add(a.sak); if (a.ingenFunn) kj.logg.ingenFunn++; else kj.logg.funn++; };
  try {
    // Trinn 1: rimelig modell, tre saker per kall (romslig max_tokens, så svaret ikke kuttes)
    for (let i = 0; i < denne.length && !kj.erStoppet; i += BUNKE) {
      const bunke = denne.slice(i, i + BUNKE).map((x) => x.grunnlag);
      const før = kj.logg.kostnad;
      const svar = await analyserBunke(kj, bunke, { modell: MODELL_BILLIG, maxTokens: 16000, formaal: 'løpende' });
      if (!svar.length && kj.logg.kostnad === før) break; // budsjettet strekker ikke til
      const perSak = (kj.logg.kostnad - før) / Math.max(1, svar.length);
      for (const a of svar) lagre({ ...a, kostnad: Math.round(perSak * 1e6) / 1e6 });
      kj.logg.analyserteDokumenter += bunke.reduce((n, b) => n + b.dokumenter.length, 0);
    }
    // Trinn 2: grundig modell for de få sakene som fikk høy prioritet (pott for viktige saker), med flere utdrag
    const viktige = denne.filter((x) => fil.analyser[`${x.grunnlag.plattform}:${x.grunnlag.id}`]?.prioritet === 'høy' && ferdige.has(x.grunnlag.id)).slice(0, 2);
    for (const x of viktige) {
      if (kj.erStoppet) break;
      const før = kj.logg.kostnad;
      const [a] = await analyserBunke(kj, [x.grunnlag], { modell: MODELL_GRUNDIG, maxTokens: 5000, pott: 'viktig', formaal: 'viktig sak',
        ekstra: 'Saken er vurdert som høy prioritet i en første gjennomgang. Kontroller vurderingen kritisk: er endringen reell og ny, stemmer status, og er hvert selskap konkret begrunnet?\n' });
      if (a) lagre({ ...a, kostnad: Math.round((kj.logg.kostnad - før) * 1e6) / 1e6 });
    }
  } catch (e) {
    if (!(e instanceof BudsjettStopp)) { kj.logg.feil.push(String((e as Error)?.message || e).slice(0, 200)); }
  }
  kj.logg.iKo = nye.filter((x) => !ferdige.has(x.grunnlag.id)).length;
  fil.ko = { tid: iDag.toISOString(), antall: kj.logg.iKo, saker: nye.filter((x) => !ferdige.has(x.grunnlag.id)).slice(0, 50).map((x) => x.grunnlag.id) };
  if (kj.logg.kall.length || kj.logg.feil.length) forbruk.kjoringer.unshift(kj.logg);
  skrivKi(fil, forbruk);
  console.log(`KI: ${kj.logg.funn} funn, ${kj.logg.ingenFunn} uten funn, kostnad $${kj.logg.kostnad.toFixed(4)}, ${kj.logg.hoppetOver} hoppet over (budsjett), ${kj.logg.iKo} i kø${kj.logg.feil.length ? `, feil: ${kj.logg.feil.join(' | ')}` : ''}`);
})();
