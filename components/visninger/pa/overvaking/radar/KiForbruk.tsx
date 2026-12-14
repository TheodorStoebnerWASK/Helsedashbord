'use client';
// Liten administrativ oversikt over KI-agentens forbruk (felles for WA Helse og WA Public Affairs). Bare lesing.
import { useEffect, useState } from 'react';
import { Seksjon, Stat } from '../../../../felles';
import { gjorRadar } from './felles';

interface Svar {
  maaned: string; grenser: { maaned: number; kjoring: number }; potter: { id: string; navn: string; grense: number; brukt: number }[]; brukt: number; igjen: number;
  kjoringer: { tid: string; jobb: string; pott: string; kostnad: number; kall: number; dokumenter: number; funn: number; ingenFunn: number; gjenbrukt: number; hoppetOver: number; iKo: number; feil: string[]; stoppet?: string }[];
  analyserteDokumenter: number; funn: number; ingenFunn: number; perPlattform: { pa: number; helse: number }; kostnadPerPlattform?: { pa: number; helse: number }; totaltAnalysert: number; ko: number;
  feilede: { tid: string; feil: string }[]; automatisk: string | null; nokkel: boolean;
  tilbakemeldinger: { arter: Record<string, number>; siste: { tid: string; art: string; notat?: string }[] };
  kildedekning: { navn: string; fulltekst: string; dokumenter: number | null; feilet: number; sistOk: string | null; merknad?: string }[];
  casebank: Case[];
  vurderinger: { relevant: number; irrelevant: number; usikker: number; andel: number | null }; siste: { tid: string; jobb: string; kostnad: number; feil: string[]; stoppet?: string } | null; forrigeMaaned: number;
}
type Case = { id: string; tittel: string; dokument?: string; url?: string; formulering?: string; selskaper: string[]; betydning?: string; tidligst?: string; behov?: string; hvorfor?: string; art?: string; utfall?: string; fast: boolean };
const ARTER: [string, string][] = [['relevant', 'Relevant'], ['irrelevant', 'Ikke relevant'], ['feilkobling', 'Feil selskapskobling'], ['feilvurdering', 'Feil politisk vurdering'], ['kjent', 'Allerede kjent'], ['godt', 'Særlig godt funn'], ['usikker', 'Usikker']];
const FELT: [keyof Case, string, boolean][] = [['tittel', 'Overskrift', false], ['dokument', 'Originaldokument (tittel, side, kapittel)', false], ['url', 'Lenke til originalkilden', false], ['formulering', 'Relevant formulering', true], ['selskaper', 'Berørte selskaper (kommaseparert)', false], ['betydning', 'Kommersiell betydning', true], ['tidligst', 'Kunne vært oppdaget (ÅÅÅÅ-MM-DD)', false], ['behov', 'Mulig rådgivningsbehov', true], ['hvorfor', 'Hvorfor signalet var viktig', true]];
const usd = (x: number) => `$${x.toFixed(x < 1 ? 3 : 2)}`;
const tid = (t: string) => new Date(t).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function KiForbruk() {
  const [d, setD] = useState<Svar | null>(null);
  const [feil, setFeil] = useState('');
  useEffect(() => { fetch('/api/pa/ki').then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.feil || `Feil ${r.status}`); setD(j); }).catch((e) => setFeil((e as Error).message)); }, []);
  if (feil) return <p className="advarsel">Kunne ikke hente KI-forbruket: {feil}</p>;
  if (!d) return <p className="laster"><span className="spinner" /> Henter …</p>;
  return (
    <div className="ks">
      <p className="dempet liten-tekst">Tekniske innstillinger for KI-agenten. Felles budsjett for WA Helse og WA Public Affairs. Absolutt grense {usd(d.grenser.kjoring)} per kjøring og {usd(d.grenser.maaned)} per måned, håndhevet før hvert modellkall. KI brukes aldri når noen åpner sider, søker eller filtrerer.</p>
      <div className="stats kompakt">
        <Stat tall={usd(d.brukt)} etikett={`brukt i ${new Date(`${d.maaned}-01`).toLocaleDateString('nb-NO', { month: 'long' })}`} />
        <Stat tall={usd(d.igjen)} etikett="igjen denne måneden" />
        <Stat tall={d.analyserteDokumenter} etikett="analyserte dokumenter" hint="denne måneden" />
        <Stat tall={d.funn} etikett="relevante funn" hint={`${d.ingenFunn} uten funn`} />
        <Stat tall={d.ko} etikett="saker i analysekø" />
        <Stat tall={d.vurderinger.andel === null ? '–' : `${d.vurderinger.andel} %`} etikett="vurdert som relevante" hint={`${d.vurderinger.relevant} relevante, ${d.vurderinger.irrelevant} ikke relevante, ${d.vurderinger.usikker} usikre`} />
      </div>
      <Seksjon tittel="Budsjettdisponering">
        <table className="tabell kompakt"><thead><tr><th>Pott</th><th>Brukt</th><th>Grense</th></tr></thead>
          <tbody>{d.potter.map((p) => <tr key={p.id}><td>{p.navn}</td><td>{usd(p.brukt)}</td><td>{usd(p.grense)}</td></tr>)}</tbody></table>
        <p className="dempet liten-tekst">Fordelingen er justerbar innenfor månedsgrensen og er ikke et krav om å bruke hele budsjettet. Forrige måned: {usd(d.forrigeMaaned)}. Analyser denne måneden: {d.perPlattform.pa} WA Public Affairs{d.kostnadPerPlattform ? ` (${usd(d.kostnadPerPlattform.pa)})` : ''}, {d.perPlattform.helse} WA Helse{d.kostnadPerPlattform ? ` (${usd(d.kostnadPerPlattform.helse)})` : ''}.</p>
      </Seksjon>
      <Seksjon tittel="Siste kjøringer">
        {d.siste?.feil?.length ? <p className="advarsel liten-tekst">Siste kjøring ({tid(d.siste.tid)}) stoppet: {d.siste.feil[0]}</p> : null}
        {!d.kjoringer.length ? <p className="tomt">Ingen KI-kjøringer ennå.</p> : (
          <table className="tabell kompakt"><thead><tr><th>Tid</th><th>Jobb</th><th>Kostnad</th><th>Kall</th><th>Funn</th><th>Uten funn</th><th>Gjenbrukt</th><th>Kø</th><th>Merknad</th></tr></thead>
            <tbody>{d.kjoringer.map((k) => <tr key={k.tid + k.jobb}><td>{tid(k.tid)}</td><td>{k.jobb}</td><td>{usd(k.kostnad)}</td><td>{k.kall}</td><td>{k.funn}</td><td>{k.ingenFunn}</td><td>{k.gjenbrukt}</td><td>{k.iKo}</td>
              <td className="liten-tekst">{k.stoppet || ''}{k.hoppetOver ? ` ${k.hoppetOver} kall hoppet over (budsjett)` : ''}{k.feil[0] ? ` ${k.feil[0].slice(0, 120)}` : ''}</td></tr>)}</tbody></table>
        )}
      </Seksjon>
      <Seksjon tittel="Automatiske kjøringer">
        <p className="liten-tekst">KI-steget kjører etter radaren (13:07 og 20:07 UTC) bare når GitHub-variabelen <code>RADAR_KI</code> er «på», og bare for saker der vanlig kode har funnet en konkret selskapskobling. Maks 12 saker per kjøring inntil kvaliteten er vurdert. Siste automatiske kjøring: {d.automatisk ? tid(d.automatisk) : 'ingen ennå'}. Manuell analyse i dashbordet: {d.nokkel ? 'tilgjengelig' : 'ikke satt opp (mangler nøkkel i Vercel)'}.</p>
        {d.feilede.length > 0 && <details className="ks-detaljer"><summary>Feilede kjøringer ({d.feilede.length})</summary><ul className="liten-tekst">{d.feilede.map((f) => <li key={f.tid}>{tid(f.tid)}: {f.feil}</li>)}</ul></details>}
      </Seksjon>
      <Seksjon tittel="Tilbakemeldinger fra rådgivere">
        <ul className="ks-ki-niva">{ARTER.map(([k, n]) => <li key={k}>{n}: <b>{d.tilbakemeldinger.arter[k] || 0}</b></li>)}</ul>
        {d.tilbakemeldinger.siste.length > 0 && <details className="ks-detaljer"><summary>Siste begrunnelser</summary><ul className="liten-tekst">{d.tilbakemeldinger.siste.map((t, i) => <li key={i}>{tid(t.tid)} · {ARTER.find((a) => a[0] === t.art)?.[1] || t.art}: {t.notat}</li>)}</ul></details>}
        <p className="dempet liten-tekst">Tilbakemeldingene brukes til å justere prioritering, koblingsregler og analyseprinsipper etter kontroll. Enkeltvurderinger endrer ikke reglene automatisk.</p>
      </Seksjon>
      <Casebank caser={d.casebank} />
      <Seksjon tittel="Kildedekning">
        <table className="tabell kompakt"><thead><tr><th>Kilde</th><th>Fulltekst</th><th>Dokumenter</th><th>Sist hentet</th></tr></thead>
          <tbody>{d.kildedekning.map((k) => <tr key={k.navn}><td>{k.navn}</td><td className="liten-tekst">{k.fulltekst || k.merknad}</td><td>{k.dokumenter ?? '–'}{k.feilet ? ` (${k.feilet} feilet)` : ''}</td><td>{k.sistOk ? tid(k.sistOk) : '–'}</td></tr>)}</tbody></table>
      </Seksjon>
    </div>
  );
}

/** Casebank: faste referansecaser og rådgivernes egne. Brukes som referansegrunnlag, ikke til finjustering. */
function Casebank({ caser }: { caser: Case[] }) {
  const [ny, setNy] = useState<Partial<Record<keyof Case, string>> | null>(null);
  const [melding, setMelding] = useState('');
  const lagre = async () => {
    try {
      await gjorRadar('referansecase', { id: `case-${Date.now()}`, art: 'referanse', ...ny, selskaper: (ny?.selskaper || '').split(',').map((x) => x.trim()).filter(Boolean) }, { last: false });
      setMelding('Casen er lagt i casebanken. Last siden på nytt for å se den.'); setNy(null);
    } catch (e) { setMelding(`Kunne ikke lagre: ${(e as Error).message}`); }
  };
  return (
    <Seksjon tittel="Casebank">
      <ul className="ki-caser">{caser.map((c) => (
        <li key={c.id}>
          <details>
            <summary><b>{c.tittel}</b> <span className="dempet liten-tekst">{c.selskaper.join(', ')}{c.fast ? ' · fast referanse' : c.art ? ` · ${c.art}` : ''}</span></summary>
            <dl className="ki-dl">
              {c.dokument && <><dt>Originaldokument</dt><dd>{c.url ? <a href={c.url} target="_blank" rel="noreferrer">{c.dokument}</a> : c.dokument}</dd></>}
              {c.formulering && <><dt>Formulering</dt><dd><blockquote className="ks-utdrag">{c.formulering}</blockquote></dd></>}
              {c.betydning && <><dt>Kommersiell betydning</dt><dd>{c.betydning}</dd></>}
              {c.tidligst && <><dt>Kunne vært oppdaget</dt><dd>{new Date(c.tidligst).toLocaleDateString('nb-NO')}</dd></>}
              {c.behov && <><dt>Rådgivningsbehov</dt><dd>{c.behov}</dd></>}
              {c.hvorfor && <><dt>Hvorfor viktig</dt><dd>{c.hvorfor}</dd></>}
            </dl>
          </details>
        </li>))}
      </ul>
      {melding && <p className="liten-tekst">{melding}</p>}
      {ny ? (
        <div className="ks-skjema">
          {FELT.map(([f, n, lang]) => <label key={f}>{n}{lang ? <textarea rows={2} value={ny[f] || ''} onChange={(e) => setNy({ ...ny, [f]: e.target.value })} /> : <input value={ny[f] || ''} onChange={(e) => setNy({ ...ny, [f]: e.target.value })} />}</label>)}
          <div className="knapperad"><button className="knapp liten" disabled={!ny.tittel} onClick={lagre}>Lagre case</button><button className="lenkeknapp liten-tekst" onClick={() => setNy(null)}>Avbryt</button></div>
          <p className="dempet liten-tekst">Lagres internt. Kan inneholde kundeopplysninger og vises bare for innloggede rådgivere.</p>
        </div>
      ) : <button className="knapp knapp-lys liten" onClick={() => setNy({})}>Legg til case</button>}
    </Seksjon>
  );
}
