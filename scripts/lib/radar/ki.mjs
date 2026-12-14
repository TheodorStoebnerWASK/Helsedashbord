// Valgfri språkmodellanalyse av signalene. Kjører bare når ANTHROPIC_API_KEY finnes (GitHub-secret),
// og bare på signaler regelmotoren allerede har funnet. To trinn for å holde kostnaden nede:
//  1) Rimelig modell (Haiku) går gjennom kandidatene: er dette et reelt signal, kort tittel, hva endres, mulige konsekvenser.
//  2) Grundigere modell (Opus) bare for de høyest prioriterte, med lengre utdrag fra dokumentet.
// Kildeutdraget endres aldri; modellens vurdering lagres separat under s.ki og vises som analyse, ikke som kilde.
// Kostnadstak per kjøring og per måned (anslått fra faktisk tokenbruk).
const BILLIG = process.env.RADAR_KI_BILLIG || 'claude-haiku-5-5';
const GRUNDIG = process.env.RADAR_KI_GRUNDIG || 'claude-opus-5-5';
const PRIS = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10] }; // USD per million tokens (inn, ut)
const kost = (modell, u) => { const [i, o] = PRIS[modell] || [4, 20]; return ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.1) / 1e6 * i + (u.output_tokens || 0) / 1e6 * o; };

const SYSTEM = `Du analyserer utdrag fra norske offentlige dokumenter for et rådgivningsselskap innen samfunnskontakt.
Oppgaven er å avgjøre om utdraget signaliserer en mulig endring i rammevilkår for norske virksomheter, og beskrive den nøkternt.
Regler:
- Skill strengt mellom hva kilden sier og din vurdering. «dagens» og «nytt» skal bare fylles ut hvis det står i utdraget eller konteksten; ellers tom tekst.
- Ikke finn på sitater, frister, beløp, aktører eller intensjoner. Er du usikker, si det i vurderingen.
- Registrer negasjoner, forbehold og forslag som avvises.
- Konsekvenser er mulige følger for virksomheter (risiko eller mulighet), formulert som vurderinger («kan …»), ikke som fakta.
- Skill mellom politisk intensjon, faglig anbefaling, opposisjonsforslag, regjeringens formelle forslag og vedtatt endring.
- Skill nye signaler fra historiske referanser (omtale av eldre forslag, vedtak eller dokumenter i et nytt dokument).
- Er det ingen konkret kommersiell konsekvens, sett kommersiell til «ingen» eller «lav». Bransjetilhørighet alene er ikke en konsekvens.
- Tittelen skal beskrive den konkrete endringen (f.eks. «Forslag om redusert gebyr ved begjæring om tvangssalg»), ikke gjengi setningen.
- Les sammenhengen: avsnittet rundt, kapittelet og dokumentets formål. Nøkkelordet som ga treffet er bare et søk, ikke en konklusjon.
- «Vi anbefaler ikke å utvide …» er ingen anbefaling om utvidelse. En setning som refererer en bevilgning eller et eksisterende tiltak er ikke et nytt signal.
- Skill mellom opposisjonsforslag (mindretall eller representantforslag), flertallsmerknad, samlet komité, komiteens tilråding og vedtatt anmodningsvedtak.
- En virksomhet som bare omtales (for eksempel i en revisjonsrapport) er ikke berørt av en endring.
- Skriv kort og konkret på norsk bokmål. Ingen lange tankestreker.

For hvert utdrag besvarer du: 1) hva er faktisk nytt, 2) hva vurderes, foreslås eller besluttes endret, 3) hvem står bak,
4) hvilke eksisterende rammevilkår kan påvirkes, 5) hvilke produkter, tjenester eller forretningsmodeller kan berøres,
6) hvordan de konkret kan berøres, 7) hvilke typer virksomheter som har de aktuelle avhengighetene, 8) mulig rådgivningsbehov,
9) neste dokumenterte milepæl (bare hvis den står i teksten).`;

export async function kiAnalyse(signaler, dokumenter, { budsjettKjoring = 0.5, budsjettIgjen = 10, maksBillig = 150, maksGrundig = 8, logg = console.log } = {}) {
  const status = { kjørt: false, billig: 0, grundig: 0, kostnad: 0, feil: [] };
  if (!process.env.ANTHROPIC_API_KEY) { status.grunn = 'mangler ANTHROPIC_API_KEY'; return status; }
  const tak = Math.min(budsjettKjoring, budsjettIgjen);
  if (tak <= 0) { status.grunn = 'månedens KI-budsjett er brukt opp'; return status; }
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
  const { z } = await import('zod');
  const client = new Anthropic({ maxRetries: 3 });
  status.kjørt = true;

  const TYPER = ['intensjon', 'utredning', 'anbefaling', 'opposisjon', 'komitemerknad', 'horing', 'forslag', 'vedtatt', 'administrativ', 'tidlig', 'innspill'];
  const Skjema = z.object({ resultater: z.array(z.object({
    id: z.string(), signal: z.boolean(), tittel: z.string(), hvaEndres: z.string(), dagens: z.string(), nytt: z.string(),
    type: z.enum(TYPER), negert: z.boolean(), avvist: z.boolean(), forbehold: z.array(z.string()),
    konsekvenser: z.array(z.object({ art: z.enum(['risiko', 'mulighet']), tekst: z.string() })),
    bransjer: z.array(z.string()), vurdering: z.string(),
    kommersiell: z.enum(['ingen', 'lav', 'middels', 'høy']), historiskReferanse: z.boolean(), rammevilkar: z.string(),
    berorer: z.array(z.string()), hvordan: z.string(), avhengigheter: z.array(z.string()), behov: z.string(), milepael: z.string(),
    forslagsstiller: z.string(), status: z.enum(['intensjon', 'bestilt utredning', 'faglig anbefaling', 'formelt forslag', 'opposisjonsforslag', 'flertallsmerknad', 'komiteens tilråding', 'vedtak', 'ingen endring']),
  })) });

  // Trinn 1: rimelig gjennomgang i bunker
  // Bare potensielt relevante politiske signaler: ikke nektende setninger, gjentakelser eller treff uten kommersiell dimensjon
  // Kostnadseffektiv forhåndsfiltrering: nektende og avviste setninger, gjentakelser og treff uten kommersiell dimensjon sendes ikke
  // Høringer, representantforslag og journalposter (bare tittel og ingress) tas med selv uten kommersiell dimensjon:
  // de er ofte det første konkrete varselet om en sak, og overskriften derfra er den som vises i saksmodellen.
  const formell = (s) => s.metadata || ['horing', 'dok8'].includes(s.kilde);
  const kandidater = signaler.filter((s) => !s.ki && !s.negert && !s.avvist && (s.gjentakelse?.art !== 'gjentatt' || formell(s)) && (s.dimensjoner?.length || formell(s)) && s.type !== 'innspill')
    .sort((a, b) => b.prioritet.total - a.prioritet.total).slice(0, maksBillig);
  for (let i = 0; i < kandidater.length && status.kostnad < tak; i += 15) {
    const del = kandidater.slice(i, i + 15);
    const input = del.map((s) => { const d = dokumenter[s.dok] || {}; return { id: s.id, dokument: `${d.dokType || ''}: ${d.tittel || ''}`, formaal: d.ingress || '', avsender: d.avsender, dato: (d.dato || '').slice(0, 10), kapittel: s.sted?.kapittel || '', side: s.sted?.side, regelmotorensType: s.type, utdrag: s.utdrag, kontekst: s.kontekst || '' }; });
    try {
      const svar = await client.beta.messages.parse({
        model: BILLIG, max_tokens: 16000,
        output_config: { effort: 'low', format: betaZodOutputFormat(Skjema) },
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: `Vurder hvert utdrag. «bransjer» velges blant: landbruk-mat, dagligvare, sjomat, finans, energi, bygg, transport, maritim, helse, omsorg, utdanning, ikt, media, reiseliv, industri, miljo, forsvar, arbeidsliv.\n${JSON.stringify(input)}` }],
      });
      status.kostnad += kost(BILLIG, svar.usage || {});
      if (svar.stop_reason === 'refusal' || !svar.parsed_output) { status.feil.push(`bunke uten svar (${svar.stop_reason})`); continue; }
      for (const r of svar.parsed_output.resultater) {
        const s = del.find((x) => x.id === r.id); if (!s) continue;
        s.ki = { modell: svar.model, dato: new Date().toISOString().slice(0, 10), signal: r.signal, tittel: r.tittel.slice(0, 140), hvaEndres: r.hvaEndres.slice(0, 400), dagens: r.dagens.slice(0, 400) || undefined, nytt: r.nytt.slice(0, 400) || undefined, type: r.type, negert: r.negert, avvist: r.avvist, forbehold: r.forbehold.slice(0, 4), konsekvenser: r.konsekvenser.slice(0, 5), bransjer: r.bransjer.slice(0, 5), vurdering: r.vurdering.slice(0, 500),
          kommersiell: r.kommersiell, historiskReferanse: r.historiskReferanse || undefined, rammevilkar: r.rammevilkar.slice(0, 300) || undefined, berorer: r.berorer.slice(0, 6), hvordan: r.hvordan.slice(0, 500) || undefined,
          avhengigheter: r.avhengigheter.slice(0, 6), behov: r.behov.slice(0, 400) || undefined, milepael: r.milepael.slice(0, 200) || undefined,
          forslagsstiller: r.forslagsstiller.slice(0, 160) || undefined, status: r.status };
        status.billig++;
      }
    } catch (e) {
      status.feil.push(`${e?.status ?? ''} ${String(e?.message || e).slice(0, 160)}`);
      if (e?.status === 401 || e?.status === 403) break;
    }
  }

  // Trinn 2: grundig analyse av de viktigste (reelle) signalene
  const Dyp = z.object({ konsekvenser: z.array(z.object({ dimensjon: z.string(), art: z.enum(['risiko', 'mulighet']), tekst: z.string(), hvem: z.string() })), radgivningsbehov: z.string(), forretningsmodeller: z.array(z.string()), usikkerhet: z.string() });
  const topp = signaler.filter((s) => s.ki?.signal && !s.ki.dyp && ['middels', 'høy'].includes(s.ki.kommersiell) && !s.ki.historiskReferanse).sort((a, b) => b.prioritet.total - a.prioritet.total).slice(0, maksGrundig);
  for (const s of topp) {
    if (status.kostnad >= tak) break;
    const d = dokumenter[s.dok] || {};
    try {
      const svar = await client.beta.messages.parse({
        model: GRUNDIG, max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'medium', format: betaZodOutputFormat(Dyp) },
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: `Dokument: ${d.dokType}: ${d.tittel} (${d.avsender}, ${(d.dato || '').slice(0, 10)})\nKapittel: ${s.sted?.kapittel || ''}, side ${s.sted?.side || ''}\nUtdrag: ${s.utdrag}\nKontekst: ${s.lengreKontekst || s.kontekst || ''}\n\nBeskriv mulige kommersielle konsekvenser (markedstilgang, konsesjoner, finansiering og refusjon, anskaffelser, skatt og avgift, tilskudd, konkurranse, datatilgang, produktkrav, rapportering, arbeidskraft, kostnader, tjenesteyting), hvilke typer forretningsmodeller som berøres, og hvilket rådgivningsbehov dette kan gi. Skill risiko og mulighet.` }],
      });
      status.kostnad += kost(GRUNDIG, svar.usage || {});
      if (svar.stop_reason === 'refusal' || !svar.parsed_output) continue;
      const p = svar.parsed_output;
      s.ki.dyp = { modell: svar.model, konsekvenser: p.konsekvenser.slice(0, 8), radgivningsbehov: p.radgivningsbehov.slice(0, 600), forretningsmodeller: p.forretningsmodeller.slice(0, 8), usikkerhet: p.usikkerhet.slice(0, 400) };
      status.grundig++;
    } catch (e) { status.feil.push(`${e?.status ?? ''} ${String(e?.message || e).slice(0, 160)}`); }
  }
  status.kostnad = Math.round(status.kostnad * 10000) / 10000;
  logg(`KI: ${status.billig} vurdert med ${BILLIG}, ${status.grundig} grundig med ${GRUNDIG}, anslått kostnad $${status.kostnad}`);
  return status;
}
