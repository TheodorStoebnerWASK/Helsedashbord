'use client';
// Overvåking › Sammendrag: fire nøkkeltall, de fem viktigste nye signalene, nye salgsmuligheter til vurdering,
// oppdateringer for kunder og kommende milepæler. Tekniske tall (dokumenter, kjøringer) ligger under Rapporter › Kilder og kjøringer.
import { useState } from 'react';
import { Seksjon, Stat } from '../../../../felles';
import { MedRadar, SignalRad, tilRadar, KategoriMerke, TypeMerke, milepaelTekst, type RTilstand } from './felles';
import { dato, dagerTil } from '../felles';

export function RadarSammendrag() {
  return <MedRadar>{(r) => <Innhold r={r} />}</MedRadar>;
}

const RANG = { raskt: 0, oppfolging: 1, folg: 2 } as const;

function Innhold({ r }: { r: RTilstand }) {
  const [aapen, setAapen] = useState<string | null>(null);
  const uke = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const idag = new Date().toISOString().slice(0, 10);
  // Nytt = dokumentet er publisert den siste uken, ikke en historisk referanse, ikke gjentatt og ikke avvist av en rådgiver
  const nye = r.signaler.filter((s) => (s.dato?.slice(0, 10) || s.funnet) >= uke && !s.hist && !s.budsjett && s.vurdering !== 'irrelevant' && s.gjentakelse?.art !== 'gjentatt' && s.kategori !== 'folg');
  const viktigste = [...nye].sort((a, b) => RANG[a.kategori] - RANG[b.kategori] || b.prioritet.total - a.prioritet.total).slice(0, 5);
  const perId = new Map(r.signaler.map((s) => [s.id, s]));
  // Salgsmuligheter til vurdering: ett selskap telles én gang, med den beste muligheten
  const tilVurdering = r.muligheter.filter((m) => !m.tilstand || m.tilstand.status === 'ny');
  const perSelskap = new Map<string, typeof tilVurdering[number]>();
  for (const m of tilVurdering) {
    const f = perSelskap.get(m.orgnr);
    if (!f || (perId.get(m.signal)?.prioritet.total || 0) > (perId.get(f.signal)?.prioritet.total || 0)) perSelskap.set(m.orgnr, m);
  }
  const beste = [...perSelskap.values()].sort((a, b) => (perId.get(b.signal)?.prioritet.total || 0) - (perId.get(a.signal)?.prioritet.total || 0));
  const sett = new Set<string>();
  const milepaler = r.signaler.filter((s) => s.milepael?.dato && s.milepael.dato >= idag && dagerTil(s.milepael.dato) <= 60 && !s.hist && s.kategori !== 'folg' && s.vurdering !== 'irrelevant')
    .sort((a, b) => a.milepael!.dato!.localeCompare(b.milepael!.dato!))
    .filter((s) => { const k = `${s.dok}|${s.milepael!.dato}`; if (sett.has(k)) return false; sett.add(k); return true; });
  const kunder = new Map<string, { navn: string; antall: number; beste: number; signal: string; ansvarlig?: string }>();
  for (const k of r.kunder) {
    const s = perId.get(k.signal); if (!s || s.hist) continue;
    const x = kunder.get(k.orgnr) || { navn: k.navn, antall: 0, beste: 0, signal: k.signal, ansvarlig: k.ansvarlig };
    x.antall++; if (s.prioritet.total > x.beste) { x.beste = s.prioritet.total; x.signal = k.signal; }
    kunder.set(k.orgnr, x);
  }
  const kundeListe = [...kunder.entries()].sort((a, b) => b[1].beste - a[1].beste).slice(0, 6);
  return (
    <div className="ov rd">
      <div className="stats">
        <Stat tall={nye.length} etikett="nye relevante signaler" hint="siste 7 dager" onClick={() => tilRadar('ovsignaler')} />
        <Stat tall={perSelskap.size} etikett="nye salgsmuligheter til vurdering" hint="selskaper med kandidater" onClick={() => tilRadar('ovmuligheter')} />
        <Stat tall={kunder.size} etikett="kunder med oppdateringer" onClick={() => tilRadar('ovkunder')} />
        <Stat tall={milepaler.length} etikett="kommende frister" hint="neste 60 dager" />
      </div>

      <div className="ov-to">
        <Seksjon tittel="Viktigste nye signaler" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovsignaler')}>Alle signaler</button>}>
          {viktigste.length === 0 ? <p className="tomt">Ingen nye signaler den siste uken som bør følges opp.</p> : <ul className="rd-liste">{viktigste.map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>}
        </Seksjon>
        <div className="ov-side">
          <Seksjon tittel="Nye salgsmuligheter" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter')}>Alle</button>}>
            {beste.length === 0 ? <p className="tomt">Ingen nye kandidater til vurdering.</p> : (
              <ul className="ov-sakliste">{beste.slice(0, 6).map((m) => { const s = perId.get(m.signal); return (
                <li key={m.id}><button className="ov-sak-tittel" onClick={() => tilRadar('ovmuligheter', { id: m.id })}>{m.navn}</button>
                  <span className="liten-tekst">{s && <KategoriMerke k={s.kategori} />} <span className="dempet">{s?.tittel}</span></span></li>); })}</ul>
            )}
          </Seksjon>
          <Seksjon tittel="Oppdateringer for kunder" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovkunder')}>Kundeoppfølging</button>}>
            {kundeListe.length === 0 ? <p className="tomt">Ingen nye signaler som berører kundene.</p> : (
              <ul className="ov-sakliste">{kundeListe.map(([orgnr, k]) => <li key={orgnr}><button className="ov-sak-tittel" onClick={() => tilRadar('ovkunder', { orgnr })}>{k.navn}</button><span className="liten-tekst dempet">{k.antall} signal{k.antall === 1 ? '' : 'er'}{k.ansvarlig ? ` · ${k.ansvarlig}` : ''} · {perId.get(k.signal)?.tittel}</span></li>)}</ul>
            )}
          </Seksjon>
          <Seksjon tittel="Milepæler">
            {milepaler.length === 0 ? <p className="tomt">Ingen dokumenterte frister de neste 60 dagene.</p> : (
              <ul className="ov-frister">{milepaler.slice(0, 8).map((s) => { const d = dagerTil(s.milepael!.dato!); return (
                <li key={s.id}><time className={d <= 14 ? 'haster' : ''}>{dato(s.milepael!.dato)}<span className="dempet"> om {d} d</span></time>
                  <span><button className="lenkeknapp" onClick={() => tilRadar('ovsignaler', { id: s.id })}>{s.tittel}</button><span className="dempet liten-tekst"> · <TypeMerke type={s.type} /> {milepaelTekst(s.milepael)}</span></span></li>); })}</ul>
            )}
          </Seksjon>
        </div>
      </div>
    </div>
  );
}
