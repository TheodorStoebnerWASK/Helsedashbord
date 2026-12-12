'use client';
// Overvåking › Sammendrag: fire nøkkeltall og to kolonner. Venstre: de viktigste nye politiske signalene og kommende
// milepæler. Høyre: nye salgsmuligheter og oppdateringer for kunder. Maks fem per seksjon. Bare kommersielt relevante
// signaler telles; råtreff og tekniske tall (dokumenter, kjøringer) ligger under Rapporter › Kilder og kjøringer.
import { useState } from 'react';
import { Seksjon, Stat } from '../../../../felles';
import { MedRadar, SignalRad, tilRadar, KategoriMerke, milepaelTekst, type RTilstand } from './felles';
import { dato, dagerTil } from '../felles';

export function RadarSammendrag() {
  return <MedRadar>{(r) => <Innhold r={r} />}</MedRadar>;
}

const RANG = { raskt: 0, venter: 1, oppfolging: 2, folg: 3 } as const;

function Innhold({ r }: { r: RTilstand }) {
  const [aapen, setAapen] = useState<string | null>(null);
  const uke = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const idag = new Date().toISOString().slice(0, 10);
  const nye = r.signaler.filter((s) => s.niva === 'kommersiell' && (s.dato?.slice(0, 10) || s.funnet) >= uke && s.vurdering !== 'irrelevant');
  // Én oppføring per politisk prosess (samme lovendring omtalt i flere setninger eller dokumenter)
  const settV = new Set<string>();
  const viktigste = [...nye].sort((a, b) => RANG[a.kategori] - RANG[b.kategori] || b.vekt - a.vekt)
    .filter((s) => { const k = s.prosess || s.dok; if (settV.has(k)) return false; settV.add(k); return true; }).slice(0, 5);
  const perId = new Map(r.signaler.map((s) => [s.id, s]));
  const vekt = (id: string) => perId.get(id)?.vekt || 0;
  // Salgsmuligheter til vurdering: ett selskap telles én gang, med den beste muligheten
  const perSelskap = new Map<string, RTilstand['muligheter'][number]>();
  for (const m of r.muligheter.filter((m) => !m.tilstand || m.tilstand.status === 'ny')) {
    const f = perSelskap.get(m.orgnr);
    if (!f || vekt(m.signal) > vekt(f.signal)) perSelskap.set(m.orgnr, m);
  }
  // Variasjon: høyst to virksomheter fra samme sak i sammendraget (resten ligger under Salgsmuligheter)
  const perSak = new Map<string, number>();
  const beste = [...perSelskap.values()].sort((a, b) => vekt(b.signal) - vekt(a.signal)).filter((m) => {
    const k = m.prosess || perId.get(m.signal)?.prosess || m.signal; const n = perSak.get(k) || 0; perSak.set(k, n + 1); return n < 2;
  });
  const sett = new Set<string>();
  const milepaler = r.signaler.filter((s) => s.niva === 'kommersiell' && s.milepael?.dato && s.milepael.dato >= idag && dagerTil(s.milepael.dato) <= 60 && s.vurdering !== 'irrelevant')
    .sort((a, b) => a.milepael!.dato!.localeCompare(b.milepael!.dato!))
    .filter((s) => { const k = `${s.prosess || s.dok}|${s.milepael!.dato}`; if (sett.has(k)) return false; sett.add(k); return true; });
  const kunder = new Map<string, { navn: string; antall: number; beste: number; signal: string; ansvarlig?: string }>();
  for (const k of r.kunder) {
    const s = perId.get(k.signal); if (!s) continue;
    const x = kunder.get(k.orgnr) || { navn: k.navn, antall: 0, beste: -1, signal: k.signal, ansvarlig: k.ansvarlig };
    x.antall++; if (s.vekt > x.beste) { x.beste = s.vekt; x.signal = k.signal; }
    kunder.set(k.orgnr, x);
  }
  const kundeListe = [...kunder.entries()].sort((a, b) => b[1].beste - a[1].beste).slice(0, 5);
  return (
    <div className="ov rd">
      <div className="stats">
        <Stat tall={nye.length} etikett="nye relevante signaler" hint="kommersielt relevante, siste 7 dager" onClick={() => tilRadar('ovsignaler')} />
        <Stat tall={perSelskap.size} etikett="nye salgsmuligheter til vurdering" hint="virksomheter med kandidater" onClick={() => tilRadar('ovmuligheter')} />
        <Stat tall={kunder.size} etikett="kunder med relevante oppdateringer" onClick={() => tilRadar('ovkunder')} />
        <Stat tall={milepaler.length} etikett="kommende relevante frister" hint="neste 60 dager" />
      </div>

      <div className="ov-to ov-to-lik">
        <div>
          <Seksjon tittel="Viktigste nye politiske signaler" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovsignaler')}>Alle signaler</button>}>
            {viktigste.length === 0 ? <p className="tomt">Ingen nye kommersielt relevante signaler den siste uken.</p> : <ul className="rd-liste">{viktigste.map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>}
          </Seksjon>
          <Seksjon tittel="Kommende milepæler">
            {milepaler.length === 0 ? <p className="tomt">Ingen dokumenterte frister de neste 60 dagene.</p> : (
              <ul className="ov-frister">{milepaler.slice(0, 5).map((s) => { const d = dagerTil(s.milepael!.dato!); return (
                <li key={s.id}><time className={d <= 14 ? 'haster' : ''}>{dato(s.milepael!.dato)}<span className="dempet"> om {d} d</span></time>
                  <span><button className="lenkeknapp" onClick={() => tilRadar('ovsignaler', { id: s.id })}>{s.tittel}</button><span className="dempet liten-tekst"> · {milepaelTekst(s.milepael)}</span></span></li>); })}</ul>
            )}
          </Seksjon>
        </div>
        <div>
          <Seksjon tittel="Nye salgsmuligheter" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter')}>Alle</button>}>
            {beste.length === 0 ? <p className="tomt">Ingen nye kandidater til vurdering.</p> : (
              <ul className="ov-sakliste">{beste.slice(0, 5).map((m) => { const s = perId.get(m.signal); return (
                <li key={m.id}><button className="ov-sak-tittel" onClick={() => tilRadar('ovmuligheter', { id: m.id })}>{m.navn}</button>
                  <span className="liten-tekst">{s && <KategoriMerke k={s.kategori} tidskritisk={s.tidskritisk} />} <span className="dempet">{s?.tittel}</span></span></li>); })}</ul>
            )}
          </Seksjon>
          <Seksjon tittel="Oppdateringer for kunder" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovkunder')}>Kundeoppfølging</button>}>
            {kundeListe.length === 0 ? <p className="tomt">Ingen nye signaler med konkret sammenheng til kundene.</p> : (
              <ul className="ov-sakliste">{kundeListe.map(([orgnr, k]) => <li key={orgnr}><button className="ov-sak-tittel" onClick={() => tilRadar('ovkunder', { orgnr })}>{k.navn}</button><span className="liten-tekst dempet">{k.antall} signal{k.antall === 1 ? '' : 'er'}{k.ansvarlig ? ` · ${k.ansvarlig}` : ''} · {perId.get(k.signal)?.tittel}</span></li>)}</ul>
            )}
          </Seksjon>
        </div>
      </div>
    </div>
  );
}
