'use client';
// Liten administrativ oversikt over KI-agentens forbruk (felles for WA Helse og WA Public Affairs). Bare lesing.
import { useEffect, useState } from 'react';
import { Seksjon, Stat } from '../../../../felles';

interface Svar {
  maaned: string; grenser: { maaned: number; kjoring: number }; potter: { id: string; navn: string; grense: number; brukt: number }[]; brukt: number; igjen: number;
  kjoringer: { tid: string; jobb: string; pott: string; kostnad: number; kall: number; dokumenter: number; funn: number; ingenFunn: number; gjenbrukt: number; hoppetOver: number; iKo: number; feil: string[]; stoppet?: string }[];
  analyserteDokumenter: number; funn: number; ingenFunn: number; perPlattform: { pa: number; helse: number }; totaltAnalysert: number; ko: number;
  vurderinger: { relevant: number; irrelevant: number; usikker: number; andel: number | null }; siste: { tid: string; jobb: string; kostnad: number; feil: string[]; stoppet?: string } | null; forrigeMaaned: number;
}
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
      <p className="dempet liten-tekst">Felles budsjett for WA Helse og WA Public Affairs. Absolutt grense {usd(d.grenser.kjoring)} per kjøring og {usd(d.grenser.maaned)} per måned, håndhevet før hvert modellkall. KI brukes aldri når noen åpner sider, søker eller filtrerer.</p>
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
        <p className="dempet liten-tekst">Fordelingen er justerbar innenfor månedsgrensen og er ikke et krav om å bruke hele budsjettet. Forrige måned: {usd(d.forrigeMaaned)}. Analyser denne måneden: {d.perPlattform.pa} WA Public Affairs, {d.perPlattform.helse} WA Helse.</p>
      </Seksjon>
      <Seksjon tittel="Siste kjøringer">
        {d.siste?.feil?.length ? <p className="advarsel liten-tekst">Siste kjøring ({tid(d.siste.tid)}) stoppet: {d.siste.feil[0]}</p> : null}
        {!d.kjoringer.length ? <p className="tomt">Ingen KI-kjøringer ennå.</p> : (
          <table className="tabell kompakt"><thead><tr><th>Tid</th><th>Jobb</th><th>Kostnad</th><th>Kall</th><th>Funn</th><th>Uten funn</th><th>Gjenbrukt</th><th>Kø</th><th>Merknad</th></tr></thead>
            <tbody>{d.kjoringer.map((k) => <tr key={k.tid + k.jobb}><td>{tid(k.tid)}</td><td>{k.jobb}</td><td>{usd(k.kostnad)}</td><td>{k.kall}</td><td>{k.funn}</td><td>{k.ingenFunn}</td><td>{k.gjenbrukt}</td><td>{k.iKo}</td>
              <td className="liten-tekst">{k.stoppet || ''}{k.hoppetOver ? ` ${k.hoppetOver} kall hoppet over (budsjett)` : ''}{k.feil[0] ? ` ${k.feil[0].slice(0, 120)}` : ''}</td></tr>)}</tbody></table>
        )}
      </Seksjon>
    </div>
  );
}
