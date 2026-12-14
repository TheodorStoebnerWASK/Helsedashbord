// KI-agentens kjerne: faste analyseprinsipper, standardformatet (overskrift, hva skjer, konsekvenser, selskaper, behov,
// tidspunkt, status, prioritet, kilde, usikkerhet) og selve kallet. Alle kall går gjennom KiKjoring (lib/ki/budsjett.ts),
// som håndhever kostnadsgrensene før kallet gjøres. Modellen får bare et forhåndsutvalg: utdrag fra dokumentene og
// et lite utvalg kandidatselskaper funnet med vanlig kode. Analysen lagres som strukturerte data.
import { KiKjoring, kiKlient } from './budsjett';

export const MODELL_BILLIG = process.env.KI_MODELL_BILLIG || 'claude-haiku-5-5';
export const MODELL_GRUNDIG = process.env.KI_MODELL_GRUNDIG || 'claude-opus-5-5';

/** Korte, faste prinsipper. Referansecasene sendes ikke med; bare lærdommen. */
export const PRINSIPPER = `Du er analytiker for Wergeland Apenes, rådgivere i politikk, kommunikasjon, helse og næringsliv.
Oppgaven: finne politiske og regulatoriske endringer tidlig, forstå konsekvensene for konkrete virksomheter og peke på konkrete rådgivningsbehov.
Leserne er erfarne rådgivere. Ingen grunnleggende forklaringer, ingen generiske anbefalinger.

Prinsipper:
- Returner ingenFunn=true når det ikke er en reell, ny endring med konkret betydning for næringslivet. Det er et godt svar. Ikke skriv om irrelevante treff til noe som virker relevant.
- Ignorer: partipolitisk spill, historiske referanser uten ny utvikling, gjentakelser av eldre forslag, beskrivelser av gjeldende regelverk, ordinære budsjettposter, administrative formuleringer, generelle sektorbeskrivelser.
- Ord som «vurdere», «gjennomgå» og «foreslå» er indikasjoner, ikke bevis. Les sammenhengen: hvem sier det, om hva, og blir det avvist?
- Skill mellom hva regjeringen foreslår, hva et utvalg anbefaler, hva opposisjonen ønsker, hva en høringsinstans mener og hva som er vedtatt.
- En enkelt formulering i en plattform, et høringsnotat eller et underkapittel kan ha stor kommersiell betydning, også når tittelen handler om noe annet.
- Et selskap trenger ikke være nevnt for å være berørt. Avgjørende er hva virksomheten lever av: data, infrastruktur, distribusjon, konsesjoner, tilskudd, refusjon, innkjøpsordninger.
- Næringskode alene er aldri nok. Ta bare med selskaper der du kan forklare den konkrete sammenhengen mellom endringen og forretningsmodellen. Ellers: ikke berørt.
- En sak som rammer få virksomheter direkte kan være viktigere enn en som berører en hel sektor indirekte.
- Manglende frist eller dato senker ikke prioriteten. En tidlig intensjon kan ha stor betydning selv om den er usikker.
- Se etter både risiko og muligheter: åpne eller lukke marked, konkurransevilkår, tilskudd, refusjon og finansiering, tilgang til data og infrastruktur, konsesjonskrav, vilkår for private og ideelle aktører, hvilke produkter som kan tilbys, kostnadsstruktur.
- Helse: skill mellom regulatorisk godkjenning (EMA/DMP), metodevurdering, beslutning i Beslutningsforum (innført, ikke innført, begrenset, vilkår) og faktisk markedstilgang og finansiering (sykehus, blåresept). Ikke alle beslutninger gir rådgivningsbehov.
- Ikke finn på frister, beløp, sitater eller aktører. Står det ikke i kilden, skriv at det ikke er oppgitt.
- Har du bare tittel og ingress (grunnlag «ingress»), si det i usikkerheten og ikke gi inntrykk av å ha lest hele dokumentet.
- Skriv kort og presist på norsk bokmål. Ingen lange tankestreker.

Format:
- overskrift: høyst 12 ord, beskriver den konkrete endringen («Forslag om redusert gebyr ved begjæring om tvangssalg»).
- hvaSkjer: høyst to setninger om hva som foreslås, vurderes eller er vedtatt, og av hvem.
- konsekvenser: hva det konkret kan bety for berørte virksomheter.
- selskaper: bare kandidater med konkret begrunnet relevans (orgnr fra listen). hvorfor = den konkrete avhengigheten.
- berorteTyper: hvilke typer virksomheter som har avhengigheten (også når ingen kandidat passer).
- behov: hvilken bistand som kan være aktuell og hvorfor.
- tidspunkt: neste dokumenterte frist eller hendelse, ellers når saken bør følges opp.
- status: tidlig signal | anbefaling | høring | formelt forslag | vedtatt endring.
- prioritet: høy bare når saken kan få vesentlige økonomiske eller regulatoriske konsekvenser, gir reelt handlingsrom for rådgivning, er et tidlig signal om en stor endring, eller har en viktig kommende frist. Vurder betydning, hast og sikkerhet hver for seg.
- kilde: utdrags-ID og et kort, ordrett sitat fra utdraget som bærer funnet.
- usikkerhet: fakta (står i kilden), mulige konsekvenser (vurdering), og hva som er din vurdering eller er uklart.
- varsle: true bare for vesentlige, nye funn som bør til en rådgiver straks.`;

export interface KandidatSelskap { orgnr: string; navn: string; naering?: string; formaal?: string; lisenser?: string[]; profil?: string; radarensGrunn?: string }
export interface Utdrag { id: string; dok: string; dokType: string; dokTittel: string; avsender?: string; dato?: string; kapittel?: string; side?: number; avsnitt?: number; tekst: string; kontekst?: string }
export interface SakGrunnlag {
  id: string; plattform: 'pa' | 'helse'; tittelForelopig: string; fase?: string; art?: string;
  grunnlag: 'fulltekst' | 'ingress' | 'protokoll';
  utdrag: Utdrag[]; kandidater: KandidatSelskap[]; frist?: string; dokumenter: { id: string; versjon?: string; hash?: string }[];
}

export type Status = 'tidlig signal' | 'anbefaling' | 'høring' | 'formelt forslag' | 'vedtatt endring';
export type Niva = 'høy' | 'middels' | 'lav';
export interface KiAnalyse {
  sak: string; plattform: 'pa' | 'helse'; signaler: string[]; dokumenter: { id: string; versjon?: string; hash?: string }[]; grunnlag: SakGrunnlag['grunnlag'];
  modell: string; dato: string; kostnad?: number; dyp?: boolean;
  ingenFunn: boolean; ingenFunnGrunn?: string;
  overskrift: string; hvaSkjer: string; konsekvenser: string; behov: string; tidspunkt: string; status: Status; aktor: string;
  selskaper: { orgnr: string; navn: string; hvorfor: string; art: 'risiko' | 'mulighet' }[]; avviste: string[]; berorteTyper: string[];
  prioritet: Niva; prioritetGrunn: string; betydning: Niva; hast: Niva; sikkerhet: Niva;
  kilde: { utdrag: string; sitat: string; dok?: string; side?: number; kapittel?: string; avsnitt?: number };
  usikkerhet: { fakta: string; mulig: string; vurdering: string };
  historisk: boolean; varsle: boolean;
}

async function skjema() {
  const { z } = await import('zod');
  const niva = z.enum(['høy', 'middels', 'lav']);
  const en = z.object({
    sak: z.string(), ingenFunn: z.boolean(), ingenFunnGrunn: z.string(),
    overskrift: z.string(), hvaSkjer: z.string(), konsekvenser: z.string(), behov: z.string(), tidspunkt: z.string(),
    status: z.enum(['tidlig signal', 'anbefaling', 'høring', 'formelt forslag', 'vedtatt endring']),
    aktor: z.enum(['regjeringen', 'departement eller direktorat', 'utvalg eller fagmiljø', 'stortingsflertall', 'opposisjon', 'høringsinstans', 'Beslutningsforum', 'EU/EØS', 'annen']),
    selskaper: z.array(z.object({ orgnr: z.string(), hvorfor: z.string(), art: z.enum(['risiko', 'mulighet']) })),
    berorteTyper: z.array(z.string()),
    prioritet: niva, prioritetGrunn: z.string(), betydning: niva, hast: niva, sikkerhet: niva,
    kilde: z.object({ utdrag: z.string(), sitat: z.string() }),
    usikkerhet: z.object({ fakta: z.string(), mulig: z.string(), vurdering: z.string() }),
    historisk: z.boolean(), varsle: z.boolean(),
  });
  return z.object({ saker: z.array(en) });
}

const ord = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const kutt = (t: string, n: number) => (t || '').replace(/\s*[–—]\s*/g, ', ').trim().slice(0, n);

/** Teksten modellen får om én sak. Kort og fast struktur. */
export function sakTekst(g: SakGrunnlag) {
  return JSON.stringify({
    sak: g.id, foreløpigTittel: g.tittelForelopig, fase: g.fase, art: g.art, grunnlag: g.grunnlag, kjentFrist: g.frist || null,
    utdrag: g.utdrag.map((u) => ({ id: u.id, dokument: `${u.dokType}: ${u.dokTittel}`, avsender: u.avsender, dato: u.dato, kapittel: u.kapittel || undefined, side: u.side, tekst: u.tekst, kontekst: u.kontekst && u.kontekst !== u.tekst ? u.kontekst : undefined })),
    kandidatselskaper: g.kandidater.map((k) => ({ orgnr: k.orgnr, navn: k.navn, næring: k.naering, formål: k.formaal, lisenser: k.lisenser, profil: k.profil, hvorforKandidat: k.radarensGrunn })),
  });
}

/**
 * Analyserer en bunke saker i ett kall. Returnerer analyser for sakene modellen svarte på.
 * Kaster BudsjettStopp ved API-feil (kjøringen skal avsluttes). Returnerer [] når budsjettet ikke strekker til.
 */
export async function analyserBunke(kj: KiKjoring, bunke: SakGrunnlag[], { modell = MODELL_BILLIG, maxTokens = 9000, pott, formaal = 'løpende', ekstra = '' }: { modell?: string; maxTokens?: number; pott?: 'lopende' | 'viktig' | 'manuell'; formaal?: string; ekstra?: string } = {}): Promise<KiAnalyse[]> {
  const brukerTekst = `${ekstra}Analyser hver sak for seg. Én oppføring per sak, med samme sak-ID.\n${bunke.map(sakTekst).join('\n')}`;
  const svar = await kj.kall({ modell, maxTokens, innTekst: PRINSIPPER + brukerTekst + '#'.repeat(2500), dokumenter: bunke.flatMap((g) => g.dokumenter.map((d) => d.id)), formaal, pott }, async () => {
    const klient = await kiKlient();
    const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
    const r = await klient.beta.messages.parse({
      model: modell, max_tokens: maxTokens,
      output_config: { effort: modell === MODELL_GRUNDIG ? 'medium' : 'low', format: betaZodOutputFormat(await skjema()) },
      system: [{ type: 'text', text: PRINSIPPER, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: brukerTekst }],
    });
    return { model: r.model, usage: r.usage, svar: r.stop_reason === 'refusal' ? null : r.parsed_output };
  });
  if (!svar) return [];
  const dato = new Date().toISOString().slice(0, 10);
  const ut: KiAnalyse[] = [];
  for (const r of svar.saker) {
    const g = bunke.find((x) => x.id === r.sak); if (!g) continue;
    const u = g.utdrag.find((x) => x.id === r.kilde.utdrag) || g.utdrag[0];
    // Selskaper: bare kandidater fra forhåndsutvalget (modellen kan ikke legge til nye orgnr)
    const sel = r.selskaper.map((x) => ({ ...x, k: g.kandidater.find((k) => k.orgnr === x.orgnr.replace(/\s/g, '')) })).filter((x) => x.k && x.hvorfor.trim().length > 15)
      .map((x) => ({ orgnr: x.k!.orgnr, navn: x.k!.navn, hvorfor: kutt(x.hvorfor, 300), art: x.art }));
    const ingen = r.ingenFunn || r.historisk;
    ut.push({
      sak: g.id, plattform: g.plattform, signaler: g.utdrag.map((x) => x.id), dokumenter: g.dokumenter, grunnlag: g.grunnlag, modell, dato, dyp: modell === MODELL_GRUNDIG || undefined,
      ingenFunn: ingen, ingenFunnGrunn: ingen ? kutt(r.ingenFunnGrunn || (r.historisk ? 'Historisk referanse, ikke ny utvikling' : ''), 240) : undefined,
      // Overskrift over 12 ord godtas ikke; da brukes saksmodellens egen tittel
      overskrift: ord(r.overskrift) <= 12 ? kutt(r.overskrift, 110) : '',
      hvaSkjer: kutt(r.hvaSkjer, 360), konsekvenser: kutt(r.konsekvenser, 500), behov: kutt(r.behov, 400), tidspunkt: kutt(r.tidspunkt, 200),
      status: r.status, aktor: r.aktor, selskaper: ingen ? [] : sel, avviste: g.kandidater.filter((k) => !sel.some((s) => s.orgnr === k.orgnr)).map((k) => k.orgnr), berorteTyper: r.berorteTyper.slice(0, 6).map((t) => kutt(t, 80)),
      prioritet: ingen ? 'lav' : r.prioritet, prioritetGrunn: kutt(r.prioritetGrunn, 240), betydning: r.betydning, hast: r.hast, sikkerhet: r.sikkerhet,
      // Sitatet godtas bare hvis det faktisk står i utdraget
      kilde: { utdrag: u.id, sitat: u.tekst.includes(r.kilde.sitat.trim()) && r.kilde.sitat.trim().length > 10 ? r.kilde.sitat.trim().slice(0, 400) : u.tekst.slice(0, 400), dok: u.dok, side: u.side, kapittel: u.kapittel, avsnitt: u.avsnitt },
      usikkerhet: { fakta: kutt(r.usikkerhet.fakta, 400), mulig: kutt(r.usikkerhet.mulig, 400), vurdering: kutt(r.usikkerhet.vurdering, 400) + (g.grunnlag === 'ingress' && !/ingress|tittel/i.test(r.usikkerhet.vurdering) ? ' Bare tittel og ingress er lest.' : '') },
      historisk: r.historisk, varsle: !ingen && r.varsle && r.sikkerhet !== 'lav',
    });
  }
  return ut;
}
