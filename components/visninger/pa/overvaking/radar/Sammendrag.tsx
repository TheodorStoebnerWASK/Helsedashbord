'use client';
// Sektorer › Sammendrag: alle sektorene, de viktigste nye signalene, nye salgsmuligheter, oppdateringer for kunder og kommende milepæler.
import { useState } from 'react';
import { Seksjon, Stat } from '../../../../felles';
import { MedRadar, SignalRad, tilRadar, Prioritet, TypeMerke, milepaelTekst, type RTilstand } from './felles';
import { dato, dagerTil } from '../felles';
import { SektorRutenett } from './Sektorer';

export function RadarSammendrag() {
  return <MedRadar>{(r) => <Innhold r={r} />}</MedRadar>;
}

function Innhold({ r }: { r: RTilstand }) {
  const [aapen, setAapen] = useState<string | null>(null);
  const uke = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  // Nytt = dokumentet er publisert den siste uken (ikke når radaren først leste det, som ved første innhenting er alt)
  const nye = r.signaler.filter((s) => (s.dato?.slice(0, 10) || s.funnet) >= uke && s.vurdering !== 'irrelevant' && s.gjentakelse?.art !== 'gjentatt');
  const viktigste = [...nye].sort((a, b) => b.prioritet.total - a.prioritet.total).slice(0, 10);
  const perId = new Map(r.signaler.map((s) => [s.id, s]));
  const nyeMuligheter = r.muligheter.filter((m) => !m.tilstand || m.tilstand.status === 'ny' || m.tilstand.status === 'lagret')
    .sort((a, b) => (perId.get(b.signal)?.prioritet.total || 0) - (perId.get(a.signal)?.prioritet.total || 0));
  // Samme signal kan gi muligheter for flere selskaper: vises samlet
  const gruppert = new Map<string, typeof nyeMuligheter>();
  for (const m of nyeMuligheter) gruppert.set(m.signal, [...(gruppert.get(m.signal) || []), m]);
  const perSignal = [...gruppert.entries()];
  const idag = new Date().toISOString().slice(0, 10);
  const sett = new Set<string>();
  const milepaler = r.signaler.filter((s) => s.milepael?.dato && s.milepael.dato >= idag && dagerTil(s.milepael.dato) <= 90 && s.prioritet.total >= 45 && s.vurdering !== 'irrelevant')
    .sort((a, b) => a.milepael!.dato!.localeCompare(b.milepael!.dato!))
    .filter((s) => { const k = `${s.dok}|${s.milepael!.dato}`; if (sett.has(k)) return false; sett.add(k); return true; }).slice(0, 10);
  const kunder = new Map<string, { navn: string; antall: number; beste: number; signal: string; ansvarlig?: string }>();
  for (const k of r.kunder) {
    const s = perId.get(k.signal); if (!s) continue;
    const x = kunder.get(k.orgnr) || { navn: k.navn, antall: 0, beste: 0, signal: k.signal, ansvarlig: k.ansvarlig };
    x.antall++; if (s.prioritet.total > x.beste) { x.beste = s.prioritet.total; x.signal = k.signal; }
    kunder.set(k.orgnr, x);
  }
  const kundeListe = [...kunder.entries()].sort((a, b) => b[1].beste - a[1].beste).slice(0, 8);
  return (
    <div className="ov rd">
      <div className="stats">
        <Stat tall={nye.length} etikett="nye signaler siste 7 dager" hint={`${r.totalt} signaler i radaren totalt`} onClick={() => tilRadar('ovsignaler')} />
        <Stat tall={nyeMuligheter.length} etikett="åpne salgsmuligheter" hint={`Fra ${perSignal.length} signaler, dokumenterte og sannsynlige koblinger`} onClick={() => tilRadar('ovmuligheter')} />
        <Stat tall={kunder.size} etikett="kunder berørt" hint="Signaler som berører eksisterende kunder" onClick={() => tilRadar('ovkunder')} />
        <Stat tall={r.dokStat.analysert} etikett="dokumenter analysert" hint={`${r.dokStat.iKo + r.dokStat.venter} i kø, ${r.dokStat.feilet} feilet`} onClick={() => tilRadar('ovkilder')} />
      </div>

      <Seksjon tittel="Sektorer" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovsektor')}>Åpne sektorene</button>}>
        <SektorRutenett r={r} />
      </Seksjon>

      <div className="ov-to">
        <Seksjon tittel="Viktigste nye signaler" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovsignaler')}>Alle signaler</button>}>
          {viktigste.length === 0 ? <p className="tomt">Ingen nye signaler den siste uken.</p> : <ul className="rd-liste">{viktigste.map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>}
          <p className="dempet liten-tekst">Utdragene er hentet ordrett fra kildene. Hva som kan berøres og prioriteten er radarens vurdering og må kontrolleres.</p>
        </Seksjon>
        <div className="ov-side">
          <Seksjon tittel="Nye salgsmuligheter" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter')}>Alle</button>}>
            {nyeMuligheter.length === 0 ? <p className="tomt">Ingen åpne salgsmuligheter.</p> : (
              <ul className="ov-sakliste">{perSignal.slice(0, 7).map(([sid, ms]) => { const s = perId.get(sid); return (
                <li key={sid}><span className="liten-tekst">{s ? <><Prioritet p={s.prioritet} /> {s.tittel.slice(0, 110)}</> : null}</span>
                  <span className="liten-tekst">{ms.slice(0, 4).map((m, i) => <span key={m.id}>{i > 0 && ', '}<button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter', { id: m.id })}>{m.navn}</button></span>)}{ms.length > 4 ? <span className="dempet"> og {ms.length - 4} til</span> : null}</span></li>); })}</ul>
            )}
          </Seksjon>
          <Seksjon tittel="Oppdateringer for kunder" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovkunder')}>Kundeoppfølging</button>}>
            {kundeListe.length === 0 ? <p className="tomt">Ingen signaler som berører kundene.</p> : (
              <ul className="ov-sakliste">{kundeListe.map(([orgnr, k]) => <li key={orgnr}><button className="ov-sak-tittel" onClick={() => tilRadar('ovkunder', { orgnr })}>{k.navn}</button><span className="liten-tekst dempet">{k.antall} signal{k.antall === 1 ? '' : 'er'}{k.ansvarlig ? ` · ${k.ansvarlig}` : ''} · {perId.get(k.signal)?.tittel.slice(0, 90)}</span></li>)}</ul>
            )}
          </Seksjon>
          <Seksjon tittel="Kommende milepæler">
            {milepaler.length === 0 ? <p className="tomt">Ingen dokumenterte milepæler de neste 90 dagene.</p> : (
              <ul className="ov-frister">{milepaler.map((s) => { const d = dagerTil(s.milepael!.dato!); return (
                <li key={s.id}><time className={d <= 14 ? 'haster' : ''}>{dato(s.milepael!.dato)}<span className="dempet"> om {d} d</span></time>
                  <span><button className="lenkeknapp" onClick={() => tilRadar('ovsignaler', { id: s.id })}>{s.tittel.slice(0, 120)}</button><span className="dempet liten-tekst"> · <TypeMerke type={s.type} /> {milepaelTekst(s.milepael)}</span></span></li>); })}</ul>
            )}
          </Seksjon>
        </div>
      </div>
    </div>
  );
}
