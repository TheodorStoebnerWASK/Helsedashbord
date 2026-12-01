'use client';
// «Om selskapet»: kort profil (hva de lager, felt, terapiområder, ledelse). Brukes i selskapsprofilen og i rapporten.
import { FASER, type SelskapsAnalyse } from '@/lib/selskapsanalyse';
import { sykdomsomrader } from '@/lib/sykdom';
import { datoKort } from '@/lib/analyse';
import type { Selskap } from '@/lib/types';
import { medlemAv } from '@/lib/medlemskap';

const stor = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function OmSelskapet({ s, r, sektor }: { s: Selskap; r: SelskapsAnalyse; sektor?: string }) {
  const omrader = sykdomsomrader(r);
  const vurdering = r.metoder.filter((x) => x.fase === 'vurdering');
  const bransje = s.bransje?.replace(/^[\d.]+\s*/, '');
  const po = new Map<string, number>();
  for (const x of r.pipeline) if (x.omrade !== 'Annet') po.set(x.omrade, (po.get(x.omrade) || 0) + 1);
  const pipelineOmr = [...po].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([o]) => o);
  const fase = (f: string) => FASER.find((x) => x.id === f)?.navn.toLowerCase() || f;
  const felt = [sektor, s.gruppe, bransje].filter(Boolean).join('. ');
  const ledelse = [s.ledelse?.dagligLeder && `${s.ledelse.dagligLeder} (daglig leder)`, s.ledelse?.styreleder && s.ledelse.styreleder !== s.ledelse.dagligLeder && `${s.ledelse.styreleder} (styreleder)`].filter(Boolean);
  return (
    <dl className="om-selskapet">
      {medlemAv(s.nokkel).length > 0 && <><dt>Medlemskap</dt><dd><b>{medlemAv(s.nokkel).map((m) => `Medlem av ${m}`).join(', ')}</b></dd></>}
      {s.formaal && <><dt>Virksomhet</dt><dd>{stor(s.formaal)}{/[.!]$/.test(s.formaal) ? '' : '.'} <span className="dempet">(formål i Brønnøysundregistrene)</span></dd></>}
      {felt && <><dt>Felt</dt><dd>{felt}{s.sponsor && !s.navn.toLowerCase().includes(s.sponsor.toLowerCase()) ? `. Norsk del av ${s.sponsor}` : ''}.</dd></>}
      {omrader.length > 0 && <><dt>Terapiområder</dt><dd>{omrader.map((o) => `${o.navn}${o.antall > 1 ? ` (${o.antall})` : ''}`).join(', ')}<span className="dempet"> · antall legemidler, metoder og studier</span></dd></>}
      {r.merker.length > 0 && <><dt>Legemidler i EU</dt><dd>{r.merker.slice(0, 12).join(', ')}{r.merker.length > 12 ? ` og ${r.merker.length - 12} til` : ''}</dd></>}
      {r.metoder.length > 0 && <><dt>I Nye metoder</dt><dd>{r.metoder.length} metoder totalt, {vurdering.length} under vurdering nå. Siste: {r.metoder[0].navn} ({fase(r.metoder[0].fase)}, {datoKort(r.metoder[0].dato)})</dd></>}
      {r.pipeline.length > 0 && <><dt>Pipeline</dt><dd>{r.pipeline.length} fase 3-studier{r.pipeline.filter((x) => x.norge).length ? `, ${r.pipeline.filter((x) => x.norge).length} med norske sentre` : ''}{pipelineOmr.length ? `. Mest innen ${pipelineOmr.join(', ').toLowerCase()}` : ''}</dd></>}
      {ledelse.length > 0 && <><dt>Ledelse</dt><dd>{ledelse.join(', ')}</dd></>}
      <dt>Selskapet</dt>
      <dd>{[s.offisieltNavn, s.kommune && `${s.kommune.charAt(0)}${s.kommune.slice(1).toLowerCase()}`, s.stiftet && `stiftet ${s.stiftet.slice(0, 4)}`, s.orgnr && `org.nr. ${s.orgnr}`, (s.hjemmeside || s.domene)?.replace(/^https?:\/\//, '')].filter(Boolean).join(' · ')}</dd>
    </dl>
  );
}
