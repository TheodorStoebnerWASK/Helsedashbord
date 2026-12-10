'use client';
// WA Helse: profil for en politiker. Verv over tid, temaer, spørsmål, forslag, saksordførerskap og debattinnlegg, med søk.
import { useEffect, useMemo, useState } from 'react';
import { useData, Portrett, PartiMerke, Segment } from '../../felles';
import { useLat } from '../Innspill';
import { S, api } from '@/lib/sektor';
import { datoKort } from '@/lib/analyse';
import { PARTIER, representantUrl } from '@/lib/parti';
import { perioder, partiI, sokTekst, elementTekst } from '@/lib/politikk';
import type { DebattData, Element } from '@/lib/types';
import { SPORSMAL_TYPER } from '@/lib/types';
import { KortListe, PolRad, KildeMerke } from './felles';
import { debattRader } from './Saker';

type Fane = 'sporsmal' | 'forslag' | 'ordforer' | 'innlegg';

export function PolitikerPanel({ id, lukk }: { id: string; lukk: () => void }) {
  const { data, temaNavn, visTema } = useData();
  const { data: deb } = useLat<DebattData>(api('debatter'));
  const p = data.personer[id];
  const [periode, setPeriode] = useState('alle');
  const [q, setQ] = useState('');
  const [fane, setFane] = useState<Fane>('sporsmal');
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && lukk();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [lukk]);
  const pers = perioder(data);
  const per = pers.find((x) => x.id === periode);
  const iPer = (sesjon: string) => !per || (sesjon >= per.fra && sesjon <= per.til);
  const s = q.trim() ? sokTekst(q) : null;
  const mine = useMemo(() => data.elementer.filter((e) => iPer(e.sesjon) && (e.fra === id || e.forslagstillere?.includes(id) || e.saksordforere?.includes(id)) && (!s || s(elementTekst(e))))
    .sort((a, b) => String(b.dato).localeCompare(String(a.dato))), [data, id, periode, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const innlegg = useMemo(() => debattRader(deb).filter((r) => iPer(r.sesjon)).flatMap((r) => r.del.innlegg.filter((i) => i.p === id).map((i) => ({ r, i })))
    .filter(({ r, i }) => !s || s(`${r.del.tittel} ${i.tekst}`)).sort((a, b) => String(b.r.dato).localeCompare(String(a.r.dato))), [deb, id, periode, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const sp = mine.filter((e) => SPORSMAL_TYPER.includes(e.type) && e.fra === id);
  const fo = mine.filter((e) => e.forslagstillere?.includes(id));
  const so = mine.filter((e) => e.saksordforere?.includes(id));
  const temaer = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of mine) for (const t of e.temaer) if (t !== 'annet') m.set(t, (m.get(t) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [mine]);
  const verv = (data.verv?.[id] || []).slice().sort((a, b) => String(b.f).localeCompare(String(a.f)));
  const statsrad = (data.statsrader || []).filter((x) => x.id === id);
  if (!p) return null;
  const roller = data.komite.medlemmer.includes(id) ? `${data.komite.roller[id] || 'Medlem'} i ${data.komite.navn.toLowerCase()}` : p.vara ? 'Vararepresentant' : p.aktiv ? 'Stortingsrepresentant' : 'Tidligere representant';
  const liste: Element[] = fane === 'sporsmal' ? sp : fane === 'forslag' ? fo : fane === 'ordforer' ? so : [];
  return (
    <div className="panel-bakgrunn" onClick={lukk}>
      <aside className="panel profil-panel" role="dialog" aria-label={p.navn} onClick={(e) => e.stopPropagation()}>
        <button className="panel-lukk" onClick={lukk} aria-label="Lukk">×</button>
        <div className="panel-hode">
          <Portrett id={id} str={110} />
          <div>
            <h2>{p.navn}</h2>
            <p><PartiMerke parti={p.parti} /> {PARTIER[p.parti || '']?.navn}{p.fylke ? ` · ${p.fylke}` : ''}</p>
            <p className="rolle">{roller}</p>
            {p.komiteer?.length ? <p className="dempet liten-tekst">Komiteer nå: {p.komiteer.map((k) => data.komiteNavn[k] || k).join(', ')}</p> : null}
            <p className="liten-tekst"><a href={representantUrl(id)} target="_blank" rel="noreferrer">Profil på stortinget.no ↗</a></p>
          </div>
        </div>

        {(verv.length > 0 || statsrad.length > 0 || data.partiPer?.[id]) && (
          <details className="verv-historikk">
            <summary>Verv og roller over tid</summary>
            <ul className="kortliste">
              {statsrad.map((x) => <li key={x.tittel}><b>{x.tittel.charAt(0).toUpperCase() + x.tittel.slice(1)}</b> <span className="dempet liten-tekst">svarte på spørsmål {datoKort(x.fra)} til {datoKort(x.til)}</span></li>)}
              {verv.map((v, i) => <li key={i}><b>{v.k === 'REGJ' ? 'Permisjon fra Stortinget: medlem av regjeringen' : `${v.v}, ${data.komiteNavn[v.k] || v.k}`}</b> <span className="dempet liten-tekst">{v.f ? datoKort(v.f) : '?'} til {v.t ? datoKort(v.t) : 'nå'}</span></li>)}
              {Object.entries(data.partiPer?.[id] || {}).map(([per, pa]) => <li key={per} className="dempet liten-tekst">{per.replace('-', '–')}: {PARTIER[pa]?.navn || pa}</li>)}
            </ul>
            <p className="dempet liten-tekst"><KildeMerke type="kilde" /> Fra Stortingets biografier (fra 2017).</p>
          </details>
        )}

        <div className="lokale-filtre">
          <input className="sokefelt" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk i profilen, for eksempel «diabetes»" aria-label="Søk i profilen" />
          <select value={periode} onChange={(e) => setPeriode(e.target.value)} aria-label="Periode">
            <option value="alle">Alle perioder</option>
            {pers.slice().reverse().map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
          </select>
        </div>
        {per && partiI(data, id, per.id) !== p.parti && partiI(data, id, per.id) && <p className="dempet liten-tekst">I {per.navn} representerte {p.navn} {PARTIER[partiI(data, id, per.id)!]?.navn}.</p>}

        <div className="stats kompakt">
          <button className="stat klikkbar" onClick={() => setFane('sporsmal')}><div className="stat-tall">{sp.length}</div><div className="stat-etikett">spørsmål</div></button>
          <button className="stat klikkbar" onClick={() => setFane('forslag')}><div className="stat-tall">{fo.length}</div><div className="stat-etikett">forslag</div></button>
          <button className="stat klikkbar" onClick={() => setFane('ordforer')}><div className="stat-tall">{so.length}</div><div className="stat-etikett">saksordfører</div></button>
          <button className="stat klikkbar" onClick={() => setFane('innlegg')}><div className="stat-tall">{deb ? innlegg.length : '…'}</div><div className="stat-etikett">debattinnlegg</div></button>
        </div>
        <p className="dempet liten-tekst">Gjelder {S().id === 'helse' ? 'helsesakene' : `sakene i ${S().navn}`} i dataene. Aktivitet er ikke det samme som innflytelse.</p>
        {temaer.length > 0 && <p className="tema-rad">{temaer.map(([t, n]) => <button key={t} className="tema-merke" onClick={() => { lukk(); visTema(t); }}>{temaNavn(t)} {n}</button>)}</p>}

        <Segment etikett="Vis" verdi={fane} sett={setFane} valg={[{ id: 'sporsmal', navn: 'Spørsmål' }, { id: 'forslag', navn: 'Forslag' }, { id: 'ordforer', navn: 'Saksordfører' }, { id: 'innlegg', navn: 'Debattinnlegg' }]} />
        {fane !== 'innlegg' ? (
          <KortListe liste={liste} start={10} tom={q ? `Ingen treff på «${q}».` : 'Ingen i valgt periode.'} render={(e) => <PolRad key={e.id} e={e} visTemaer={false} />} />
        ) : !deb ? <p className="laster liten"><span className="spinner" /> Henter debattene …</p> : (
          <KortListe liste={innlegg} start={8} tom={q ? `Ingen innlegg om «${q}».` : 'Ingen innlegg i valgt periode.'} render={({ r, i }) => (
            <li key={`${r.id}-${i.tid}-${i.tekst.slice(0, 12)}`} className="innlegg-kort">
              <p className="dempet liten-tekst">{r.dato ? datoKort(r.dato.slice(0, 10)) : ''} · {r.del.tittel}{i.type === 'replikk' ? ' · replikk' : ''}</p>
              <p className="innlegg-tekst">{i.tekst}{i.lengde > i.tekst.length ? ' …' : ''}</p>
              {r.del.sakId && data.elementer.some((e) => e.id === `sak-${r.del.sakId}`) && <a className="liten-tekst" href={`#politikk/polalle/sak-${r.del.sakId}`} onClick={lukk}>Til saken</a>}
            </li>
          )} />
        )}
        <p className="dempet liten-tekst">Stemmegivning per representant hentes ikke; partiets stemmer står på hver sak.</p>
      </aside>
    </div>
  );
}
