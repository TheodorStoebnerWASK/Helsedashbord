'use client';
// Sektorer: radaren delt inn etter sektor (fintech, bank, mat og drikke, havn osv.). Felles for alle i WA Public Affairs.
// Et signal hører til en sektor når kildeteksten selv nevner sektorens ord; signalene kommer bare fra myndighetene.
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Stat } from '../../../../felles';
import { MedRadar, SignalRad, Filterlinje, passerFilter, useFilter, useRadarStart, tilRadar, Prioritet, TypeMerke, milepaelTekst, type RSignal, type RTilstand } from './felles';
import { dato, dagerTil } from '../felles';

const LAGRET = 'wa-radar-sektor';
const mnd = () => new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
const aktiv = (s: RSignal) => s.vurdering !== 'irrelevant' && s.gjentakelse?.art !== 'gjentatt';

/** Tall per sektor, brukt både i oversikten og på sektorsiden */
function tall(r: RTilstand) {
  const grense = mnd();
  const perId = new Map(r.signaler.map((s) => [s.id, s]));
  const ut = new Map<string, { signaler: RSignal[]; nye: number; muligheter: number; kunder: number }>();
  for (const x of r.sektorer) ut.set(x.id, { signaler: [], nye: 0, muligheter: 0, kunder: 0 });
  for (const s of r.signaler) if (aktiv(s)) for (const id of s.sektorer || []) {
    const t = ut.get(id); if (!t) continue;
    t.signaler.push(s); if ((s.dato?.slice(0, 10) || s.funnet) >= grense) t.nye++;
  }
  for (const m of r.muligheter) if (!m.tilstand || ['ny', 'lagret'].includes(m.tilstand.status)) for (const id of perId.get(m.signal)?.sektorer || []) { const t = ut.get(id); if (t) t.muligheter++; }
  for (const k of r.kunder) for (const id of perId.get(k.signal)?.sektorer || []) { const t = ut.get(id); if (t) t.kunder++; }
  return ut;
}

/** Rutenett med alle sektorene (brukes øverst i Sammendrag) */
export function SektorRutenett({ r }: { r: RTilstand }) {
  const t = useMemo(() => tall(r), [r]);
  return (
    <div className="rd-sektorer">
      {r.sektorer.map((x) => {
        const v = t.get(x.id)!;
        const topp = [...v.signaler].sort((a, b) => b.prioritet.total - a.prioritet.total)[0];
        return (
          <button key={x.id} className="rd-sektor" onClick={() => tilRadar('ovsektor', { sektor: x.id })}>
            <span className="rd-sektor-navn">{x.navn}</span>
            <span className="rd-sektor-tall"><b>{v.nye}</b> nye siste 30 d · {v.signaler.length} totalt{v.muligheter ? ` · ${v.muligheter} muligheter` : ''}{v.kunder ? ` · ${v.kunder} kundesignaler` : ''}</span>
            {topp ? <span className="rd-sektor-topp liten-tekst">{topp.tittel.slice(0, 110)}</span> : <span className="rd-sektor-topp liten-tekst dempet">Ingen signaler ennå</span>}
          </button>
        );
      })}
    </div>
  );
}

export function SektorSide() {
  return <MedRadar>{(r) => <Side r={r} />}</MedRadar>;
}

function Side({ r }: { r: RTilstand }) {
  const start = useRadarStart('ovsektor');
  const [valgt, setValgt] = useState<string>(() => { try { return localStorage.getItem(LAGRET) || r.sektorer[0]?.id || ''; } catch { return r.sektorer[0]?.id || ''; } });
  useEffect(() => { if (start?.sektor) setValgt(start.sektor); }, [start]);
  useEffect(() => { try { localStorage.setItem(LAGRET, valgt); } catch { /* ok */ } }, [valgt]);
  const t = useMemo(() => tall(r), [r]);
  const [f, sett] = useFilter();
  const [aapen, setAapen] = useState<string | null>(null);
  const [antall, setAntall] = useState(30);
  useEffect(() => { setAntall(30); setAapen(null); }, [valgt]);
  const sektor = r.sektorer.find((x) => x.id === valgt) || r.sektorer[0];
  if (!sektor) return <p className="tomt">Ingen sektorer er satt opp.</p>;
  const v = t.get(sektor.id)!;
  const perId = new Map(r.signaler.map((s) => [s.id, s]));
  const liste = r.signaler.filter((s) => s.sektorer?.includes(sektor.id) && passerFilter(s, f)).sort((a, b) => b.prioritet.total - a.prioritet.total);
  const idag = new Date().toISOString().slice(0, 10);
  const sett2 = new Set<string>();
  const milepaler = v.signaler.filter((s) => s.milepael?.dato && s.milepael.dato >= idag && dagerTil(s.milepael.dato) <= 120)
    .sort((a, b) => a.milepael!.dato!.localeCompare(b.milepael!.dato!))
    .filter((s) => { const k = `${s.dok}|${s.milepael!.dato}`; if (sett2.has(k)) return false; sett2.add(k); return true; }).slice(0, 8);
  const muligheter = r.muligheter.filter((m) => (!m.tilstand || ['ny', 'lagret'].includes(m.tilstand.status)) && perId.get(m.signal)?.sektorer?.includes(sektor.id));
  const gruppert = new Map<string, typeof muligheter>();
  for (const m of muligheter) gruppert.set(m.signal, [...(gruppert.get(m.signal) || []), m]);
  const perSignal = [...gruppert.entries()].sort((a, b) => (perId.get(b[0])?.prioritet.total || 0) - (perId.get(a[0])?.prioritet.total || 0));
  return (
    <div className="ov rd">
      <div className="chips rd-sektorvalg" role="tablist" aria-label="Velg sektor">
        {r.sektorer.map((x) => <button key={x.id} role="tab" aria-selected={x.id === sektor.id} className={`chip${x.id === sektor.id ? ' på' : ''}`} onClick={() => setValgt(x.id)}>{x.navn} <span className="dempet">{t.get(x.id)?.signaler.length || 0}</span></button>)}
      </div>
      <h2 className="rd-sektor-tittel">{sektor.navn}</h2>
      <p className="dempet">{sektor.beskrivelse}</p>
      <div className="stats">
        <Stat tall={v.nye} etikett="nye signaler siste 30 dager" hint="Etter dokumentdato" />
        <Stat tall={v.signaler.length} etikett="signaler i sektoren" hint="Uten gjentakelser og signaler vurdert som ikke relevante" />
        <Stat tall={v.muligheter} etikett="åpne salgsmuligheter" onClick={() => tilRadar('ovmuligheter', { sektor: sektor.id })} />
        <Stat tall={v.kunder} etikett="signaler som berører kunder" onClick={() => tilRadar('ovkunder')} />
      </div>
      <div className="ov-to">
        <Seksjon tittel={`Signaler fra myndighetene: ${sektor.navn.toLowerCase()}`}>
          <Filterlinje f={f} sett={sett} />
          <p className="dempet liten-tekst">{liste.length} signaler. Bare det regjeringen, departementene, direktoratene og Stortinget selv skriver; synspunkter fra høringsinstanser og andre eksterne er holdt utenfor. Sektor settes ut fra ord i kildeteksten og må kontrolleres.</p>
          {liste.length === 0 ? <p className="tomt">Ingen signaler med disse filtrene.</p> : <ul className="rd-liste">{liste.slice(0, antall).map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>}
          {antall < liste.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 40)}>Vis flere ({liste.length - antall} til)</button>}
        </Seksjon>
        <div className="ov-side">
          <Seksjon tittel="Salgsmuligheter i sektoren" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter', { sektor: sektor.id })}>Alle</button>}>
            {perSignal.length === 0 ? <p className="tomt">Ingen åpne salgsmuligheter.</p> : (
              <ul className="ov-sakliste">{perSignal.slice(0, 8).map(([sid, ms]) => { const s = perId.get(sid); return (
                <li key={sid}><span className="liten-tekst">{s ? <><Prioritet p={s.prioritet} /> {s.tittel.slice(0, 110)}</> : null}</span>
                  <span className="liten-tekst">{ms.slice(0, 4).map((m, i) => <span key={m.id}>{i > 0 && ', '}<button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter', { id: m.id })}>{m.navn}</button></span>)}{ms.length > 4 ? <span className="dempet"> og {ms.length - 4} til</span> : null}</span></li>); })}</ul>
            )}
          </Seksjon>
          <Seksjon tittel="Kommende milepæler">
            {milepaler.length === 0 ? <p className="tomt">Ingen dokumenterte milepæler de neste 120 dagene.</p> : (
              <ul className="ov-frister">{milepaler.map((s) => { const d = dagerTil(s.milepael!.dato!); return (
                <li key={s.id}><time className={d <= 14 ? 'haster' : ''}>{dato(s.milepael!.dato)}<span className="dempet"> om {d} d</span></time>
                  <span><button className="lenkeknapp" onClick={() => setAapen(s.id)}>{s.tittel.slice(0, 120)}</button><span className="dempet liten-tekst"> · <TypeMerke type={s.type} /> {milepaelTekst(s.milepael)}</span></span></li>); })}</ul>
            )}
          </Seksjon>
        </div>
      </div>
    </div>
  );
}
