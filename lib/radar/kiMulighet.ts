// Kontekstuell KI-vurdering av ett signal for ett bestemt selskap. Kjøres bare når en rådgiver ber om det
// (knapp i Salgsmuligheter og Kundeoppfølging), og bare når ANTHROPIC_API_KEY er satt i Vercel.
// Svarer på de seks spørsmålene: hva er nytt, hva endres, hvem står bak, hvilken kommersiell avhengighet,
// hvorfor akkurat dette selskapet, og neste dokumenterte milepæl. Kildeutdraget endres aldri.
import { helSetning } from '@/lib/tekst';
import type { DokInfo, Kobling, MulighetKi, RadarSelskap, Signal } from './typer';

const MODELL = process.env.RADAR_KI_MULIGHET || 'claude-opus-5-5';
const SYSTEM = `Du vurderer om et utdrag fra et norsk offentlig dokument gir en konkret rådgivningsmulighet for ett bestemt selskap.
Regler:
- Bruk bare det som står i utdraget, konteksten og selskapsopplysningene. Ikke finn på sitater, frister, beløp, aktører eller intensjoner.
- «milepael» skal bare fylles ut med en milepæl som står i kilden; ellers «Ikke oppgitt i kilden».
- Omtale av historiske forslag eller ordinære budsjettbevilgninger er ikke nye signaler.
- En generell bransjetilknytning er ikke nok: «relevant» skal bare være sann når en konkret kommersiell avhengighet (regelverk, konsesjon, ordning, finansiering, datatilgang, krav) for akkurat dette selskapet berøres.
- «avhengighet» og «begrunnelse» beskriver selskapets konkrete avhengighet av det som endres (produkt, konsesjon, ordning, inntekt), ikke en omskriving av næringskoden.
Språk: Skriv for erfarne rådgivere i WA. Kort, aktivt bokmål. Ingen lærebokforklaringer, reklamespråk, lange tankestreker eller standardfraser om rammevilkår, handlingsrom og posisjonering. Forklar den konkrete sammenhengen, eller si hva som ikke er kjent. Hvert felt er én til to hele setninger innenfor 500 tegn (hvem og milepael 200). Ingen konstruerte datoer, faktapåstander eller rådgivningsbehov.`;

export const kiTilgjengelig = () => !!process.env.ANTHROPIC_API_KEY;

export async function vurderMulighet(s: Signal, d: DokInfo | undefined, sel: RadarSelskap | undefined, k: Kobling | undefined, av = 'ukjent'): Promise<MulighetKi> {
  const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
  const { z } = await import('zod');
  const Skjema = z.object({
    nytt: z.string(), endres: z.string(), hvem: z.string(), avhengighet: z.string(), hvorfor: z.string(), milepael: z.string(), behov: z.string(),
    relevant: z.boolean(), begrunnelse: z.string(),
  });
  const { kiKlient } = await import('@/lib/ki/budsjett');
  const { manueltKall } = await import('@/lib/ki/manuell');
  const client = await kiKlient(); // ingen nye forsøk; kallet går gjennom budsjettet under
  const p = sel?.profil;
  const selskap = [
    `Navn: ${sel?.navn || k?.navn}`, sel?.naceTekst?.length ? `Næring: ${sel.naceTekst.join('; ')}` : '', sel?.formaal ? `Formål: ${sel.formaal}` : '',
    p?.produkter ? `Produkter/tjenester: ${p.produkter}` : '', p?.lover?.length ? `Regelverk i profilen: ${p.lover.join(', ')}` : '', p?.ordninger?.length ? `Ordninger: ${p.ordninger.join(', ')}` : '',
    p?.konsesjoner?.length ? `Konsesjoner: ${p.konsesjoner.join(', ')}` : '', p?.finanstilsynet?.lisenser?.length ? `Lisenser hos Finanstilsynet: ${p.finanstilsynet.lisenser.join(', ')}` : '',
    k?.grunn?.length ? `Hvorfor radaren koblet selskapet: ${k.grunn.join('; ')}` : '',
  ].filter(Boolean).join('\n');
  const innhold = `Dokument: ${d?.dokType || ''}: ${d?.tittel || ''} (${d?.avsender || s.avsender}, ${(s.dato || '').slice(0, 10)})\nSted: ${s.sted.kapittel || ''} ${s.sted.side ? `s. ${s.sted.side}` : ''}\nUtdrag: ${s.utdrag}\nKontekst: ${s.kontekst || ''}\n\nSelskap:\n${selskap}\n\nSvar på: 1) hva er faktisk nytt, 2) hva vurderes endret, 3) hvem står bak, 4) hvilken konkret kommersiell avhengighet berøres, 5) hvorfor akkurat dette selskapet er relevant, 6) neste dokumenterte milepæl, og et mulig rådgivningsbehov.`;
  const svar = await manueltKall({ modell: MODELL, maxTokens: 4000, innTekst: SYSTEM + innhold + '#'.repeat(1500), dokumenter: [s.dok], formaal: 'selskapsvurdering', av }, async () => {
  const r = await client.beta.messages.parse({
    model: MODELL, max_tokens: 4000,
    output_config: { effort: 'low', format: betaZodOutputFormat(Skjema) },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: innhold }],
  });
  return { model: r.model, usage: r.usage, svar: r };
  });
  if (svar.stop_reason === 'refusal' || !svar.parsed_output) throw new Error('Modellen ga ikke noe svar');
  const r = svar.parsed_output;
  const kort = (t: string, n = 500) => helSetning(t, n);
  return { modell: svar.model, dato: new Date().toISOString().slice(0, 10), nytt: kort(r.nytt), endres: kort(r.endres), hvem: kort(r.hvem, 200), avhengighet: kort(r.avhengighet), hvorfor: kort(r.hvorfor), milepael: kort(r.milepael, 200), behov: kort(r.behov), relevant: r.relevant, begrunnelse: kort(r.begrunnelse) };
}
