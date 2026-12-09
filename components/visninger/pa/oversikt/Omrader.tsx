'use client';
// WA Public Affairs › Oversikt › Politikkområder: de overordnede politikkområdene i et kompakt rutenett, og en egen
// side per område med underkategorier, saker, høringer, aktører og utvikling over tid.
import { useMemo } from 'react';
import { useData, Seksjon, Stat, PersonLenke, useUnderside } from '../../../felles';
import { Graf } from '../../../Graf';
import { maneder, mndNavn } from '@/lib/analyse';
import { SPORSMAL_TYPER, type Element } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { depAvRss } from '../regjering/felles';
import { kalenderPa, KalRadKompakt } from './Kalender';
import { utvikling, UTVIKLING_NAVN, ansvarlig, kortTittel, dagerSiden, Trend, Endring, paGaTil } from './felles';

const i90 = (e: Element) => dagerSiden(e.dato) <= 90 && dagerSiden(e.dato) >= 0;
const f90 = (e: Element) => dagerSiden(e.dato) > 90 && dagerSiden(e.dato) <= 180;

function useMnd() {
  const { data } = useData();
  return useMemo(() => maneder(data.meta.perioder?.[data.meta.perioder.length - 1]?.start?.slice(0, 7) || '2025-10'), [data]);
}

export function PaOmrader() {
  const [side, setSide] = useUnderside();
  const { data } = useData();
  if (side && data.taksonomi.kategorier.some((k) => k.id === side)) return <OmradeSide id={side} tilbake={() => setSide('')} />;
  return <OmradeRutenett apne={setSide} />;
}

function OmradeRutenett({ apne }: { apne: (id: string) => void }) {
  const { data } = useData();
  const mnd = useMnd();
  const naMnd = new Date().toISOString().slice(0, 7);
  const kort = useMemo(() => data.taksonomi.kategorier.map((k) => {
    const l = data.elementer.filter((e) => e.kategori === k.id);
    return {
      k, na: l.filter(i90).length, for: l.filter(f90).length,
      store: l.filter((e) => i90(e) && e.storEndring && utvikling(e)).length,
      // Inneværende måned er ikke ferdig og tas ikke med i trenden
      trend: mnd.filter((m) => m !== naMnd).map((m) => l.filter((e) => (e.dato || '').startsWith(m)).length),
    };
  }), [data, mnd, naMnd]);
  return (
    <>
      <p className="dempet liten-tekst pa-forklaring">Aktivitet = saker, spørsmål og høringer på Stortinget og dokumenter fra regjeringen. Endringen er mot de 90 dagene før, og sier bare at det skjer mer eller mindre. Trendlinjen viser hver hele måned i stortingsperioden.</p>
      <div className="pa-omrade-rutenett">
        {kort.map(({ k, na, for: f, store, trend }) => (
          <button key={k.id} className="pa-omrade-kort" style={{ ['--kf' as string]: k.farge }} onClick={() => apne(k.id)}>
            <span className="pa-omrade-navn">{k.navn}</span>
            <span className="pa-omrade-tall"><b>{na}</b> <span className="dempet">siste 90 dager</span></span>
            <span className="pa-omrade-endring"><Endring na={na} for={f} minimum={10} /> <span className="dempet">fra 90 dager før</span></span>
            <span className="pa-omrade-store">{store} {store === 1 ? 'stor endring' : 'store endringer'} siste 90 dager</span>
            <Trend data={trend} farge={k.farge} bredde={200} hoyde={30} />
          </button>
        ))}
      </div>
    </>
  );
}

function OmradeSide({ id, tilbake }: { id: string; tilbake: () => void }) {
  const { data, visTema } = useData();
  const k = data.taksonomi.kategorier.find((x) => x.id === id)!;
  const mnd = useMnd();
  const naMnd = new Date().toISOString().slice(0, 7);
  const l = useMemo(() => data.elementer.filter((e) => e.kategori === id), [data, id]);
  const saker = l.filter((e) => utvikling(e) && dagerSiden(e.dato) >= -1).sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
  const frister = useMemo(() => kalenderPa(data).filter((h) => h.kategori === id && !h.omtrentlig && new Date(h.dato).getTime() >= Date.now() - 864e5 / 2).sort((a, b) => a.dato.localeCompare(b.dato)), [data, id]);
  const under = data.taksonomi.temaer.filter((t) => t.kategori === id)
    .map((t) => ({ t, n: l.filter((e) => i90(e) && e.temaer?.includes(t.id)).length, f: l.filter((e) => f90(e) && e.temaer?.includes(t.id)).length }))
    .sort((a, b) => b.n - a.n);
  const sp = l.filter((e) => i90(e) && SPORSMAL_TYPER.includes(e.type) && e.fra);
  const aktive = [...sp.reduce((m, e) => m.set(e.fra!, (m.get(e.fra!) || 0) + 1), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const deper = [...l.filter((e) => i90(e) && e.type === 'regjering').reduce((m, e) => { const n = depAvRss(e.dep)?.rent; if (n) m.set(n, (m.get(n) || 0) + 1); return m; }, new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const tidSpec: GrafSpec = {
    id: `pa-omrade-tid-${id}`, tittel: `Aktivitet over tid: ${k.navn}`, undertittel: 'Per måned. Stortinget: saker, spørsmål og høringer. Regjeringen: dokumenter på regjeringen.no', form: 'linje', enhet: 'stk',
    kategorier: mnd.map((m) => mndNavn(m) + (m === naMnd ? '*' : '')),
    serier: [
      { navn: 'Stortinget', farge: '#2F86B8', data: mnd.map((m) => l.filter((e) => e.type !== 'regjering' && (e.dato || '').startsWith(m)).length) },
      { navn: 'Regjeringen', farge: '#8A877F', data: mnd.map((m) => l.filter((e) => e.type === 'regjering' && (e.dato || '').startsWith(m)).length) },
    ],
    merknad: '* Inneværende måned er ikke ferdig.', kilde: 'Stortinget (data.stortinget.no) og regjeringen.no. Bearbeidet av Wergeland Apenes.',
  };
  const n90 = l.filter(i90).length;
  return (
    <div className="pa-omrade-side">
      <button className="lenkeknapp tilbake" onClick={tilbake}>← Alle politikkområder</button>
      <h2 className="pa-side-tittel"><i className="prikk" style={{ background: k.farge }} /> {k.navn}</h2>
      <div className="stats kompakt">
        <Stat tall={n90} etikett="aktivitet siste 90 dager" hint={<Endring na={n90} for={l.filter(f90).length} minimum={10} />} />
        <Stat tall={l.filter((e) => i90(e) && e.storEndring && utvikling(e)).length} etikett="store endringer siste 90 dager" onClick={() => paGaTil('oversikt/endringer', { periode: '90', store: true, kat: id })} />
        <Stat tall={frister.filter((h) => h.type === 'frist').length} etikett="åpne innspillsfrister" onClick={() => paGaTil('oversikt/kalender', { type: 'frist' })} />
        <Stat tall={l.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet')).length} etikett="saker til behandling" />
      </div>
      <div className="pa-to-kolonner">
        <Seksjon tittel="Relevante saker" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/endringer', { periode: '90', store: false, kat: id })}>Se alle</button>}>
          {saker.length === 0 ? <p className="tomt">Ingen saker i perioden.</p> : (
            <ul className="pa-utvikling">
              {saker.slice(0, 7).map((e) => (
                <li key={e.id}>
                  <span className="pa-dato">{e.dato ? new Date(e.dato).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : ''}</span>
                  <span className="pa-utv-innhold">
                    <span className="pa-utv-meta"><span className={`utv-merke utv-${utvikling(e)}`}>{UTVIKLING_NAVN[utvikling(e)!]}</span><span className="dempet">{ansvarlig(e, data)}</span></span>
                    <a href={e.url} target="_blank" rel="noreferrer" className="pa-utv-tittel">{kortTittel(e.tittel)}</a>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Seksjon>
        <Seksjon tittel="Høringer og frister" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/kalender')}>Kalender</button>}>
          {frister.length === 0 ? <p className="tomt">Ingen kjente frister fremover.</p> : <ul className="pa-kal-kompakt">{frister.slice(0, 6).map((h) => <KalRadKompakt key={h.id} h={h} />)}</ul>}
        </Seksjon>
      </div>
      <div className="pa-tre-kolonner">
        <Seksjon tittel="Underkategorier">
          <ul className="pa-underkat">
            {under.filter((u) => u.n || u.f).map(({ t, n, f }) => (
              <li key={t.id}><button className="lenkeknapp" onClick={() => visTema(t.id)}>{t.navn}</button><span className="tall">{n}</span><span className="dempet liten-tekst">{f ? `${n - f > 0 ? '+' : ''}${n - f}` : ''}</span></li>
            ))}
          </ul>
          <p className="dempet liten-tekst">Siste 90 dager, og endring fra perioden før.</p>
        </Seksjon>
        <Seksjon tittel="Mest aktive representanter">
          {aktive.length === 0 ? <p className="tomt">Ingen spørsmål siste 90 dager.</p> : (
            <ol className="toppliste">{aktive.map(([p, n]) => <li key={p}><PersonLenke id={p} /><span className="tall">{n}</span></li>)}</ol>
          )}
          <p className="dempet liten-tekst">Antall spørsmål til regjeringen siste 90 dager.</p>
        </Seksjon>
        <Seksjon tittel="Departementer">
          {deper.length === 0 ? <p className="tomt">Ingen dokumenter siste 90 dager.</p> : (
            <ol className="toppliste">{deper.map(([n, a]) => <li key={n}><span>{n}</span><span className="tall">{a}</span></li>)}</ol>
          )}
          <p className="dempet liten-tekst">Dokumenter på regjeringen.no om området siste 90 dager.</p>
        </Seksjon>
      </div>
      <Graf spec={tidSpec} />
    </div>
  );
}
