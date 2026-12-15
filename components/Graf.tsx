'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { lagEchartsOpsjon, kopierBilde, lastNed, lagPowerPoint, lagPresentasjonsPng, filnavn, DATATYPE_NAVN, type GrafSpec } from '@/lib/graf';
import { useSamling } from './Samling';
import { S } from '@/lib/sektor';
import { partiId } from '@/lib/paParti';
import { partiLogo } from '@/lib/parti';

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent, CanvasRenderer]);

/** onPunkt: klikk på en stolpe eller et punkt (kategori- og serieindeks), for å vise sakene bak tallet. */
export function Graf({ spec: original, hoyde, kontroller, onPunkt }: { spec: GrafSpec; hoyde?: number; kontroller?: React.ReactNode; onPunkt?: (kategori: number, serie: number) => void }) {
  // WA Public Affairs: dataseriene kan slås av og på (partier vises med logo). Erstatter tegnforklaringen i grafen.
  const [skjult, setSkjult] = useState<string[]>([]);
  useEffect(() => { setSkjult([]); }, [original.id]);
  const velgbar = S().id === 'pa' && original.serier.length >= 2 && !original.skjulLegende;
  const spec: GrafSpec = useMemo(() => {
    let s = velgbar ? { ...original, skjulLegende: true, serier: original.serier.filter((x) => !skjult.includes(x.navn)) } : original;
    // Partier på kategoriaksen får partilogo (PA, stolpediagrammer der alle kategoriene er partier)
    if (S().id === 'pa' && !s.kategoriBilder && (s.form === 'stolpe' || s.form === 'liggende') && s.kategorier.length >= 2) {
      const b = s.kategorier.map((k) => partiLogo(partiId(String(k))));
      if (b.every(Boolean)) s = { ...s, kategoriBilder: b };
    }
    return s;
  }, [original, skjult, velgbar]);
  const veksle = (navn: string) => setSkjult((l) => (l.includes(navn) ? l.filter((x) => x !== navn) : l.length + 1 >= original.serier.length ? l : [...l, navn]));
  const bareDenne = (navn: string) => setSkjult(original.serier.map((x) => x.navn).filter((x) => x !== navn));
  const punkt = useRef(onPunkt);
  punkt.current = onPunkt;
  const ref = useRef<HTMLDivElement>(null);
  const specRef = useRef(spec);
  specRef.current = spec;
  const bredde = useRef(0);
  const tegn = () => inst.current?.setOption(lagEchartsOpsjon(specRef.current, ref.current?.clientWidth || undefined), true);
  const inst = useRef<echarts.ECharts | null>(null);
  const [melding, setMelding] = useState('');
  const [tabell, setTabell] = useState(false);
  const samling = useSamling();
  const autoHoyde = hoyde ?? (spec.form === 'liggende' ? Math.max(180, spec.kategorier.length * 28 + (spec.serier.length > 1 ? 60 : 30)) : 300);

  useEffect(() => {
    if (!ref.current) return;
    inst.current = echarts.init(ref.current, undefined, { renderer: 'canvas' });
    inst.current.on('click', (p: { dataIndex?: number; seriesIndex?: number }) => { if (punkt.current && p.dataIndex != null) punkt.current(p.dataIndex, p.seriesIndex || 0); });
    // Ved ny bredde: tegn på nytt (tegnforklaringen kan få flere eller færre linjer) og tilpass størrelsen
    const ro = new ResizeObserver(() => {
      const w = ref.current?.clientWidth || 0;
      if (Math.abs(w - bredde.current) > 40) { bredde.current = w; tegn(); }
      inst.current?.resize();
    });
    ro.observe(ref.current);
    // Tegn på nytt når fontene er lastet, så canvas bruker DM Sans
    document.fonts?.ready.then(tegn);
    return () => { ro.disconnect(); inst.current?.dispose(); inst.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    tegn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec]);

  const vis = (m: string) => { setMelding(m); setTimeout(() => setMelding(''), 2200); };
  // PNG med tittel, kilde og WA-logo, klar til å limes inn i en presentasjon
  const png = () => lagPresentasjonsPng(spec, inst.current!.getDataURL({ type: 'png', pixelRatio: 3, backgroundColor: '#FFFFFF' }), inst.current!.getWidth(), inst.current!.getHeight(), 3);
  const tom = spec.serier.every((s) => s.data.every((v) => !v));

  return (
    <figure className="graf">
      <figcaption className="graf-hode">
        <div>
          {spec.datatype && <span className={`datatype datatype-${spec.datatype}`}>{DATATYPE_NAVN[spec.datatype]}</span>}
          <h3>{spec.tittel}</h3>
          {spec.undertittel && <p className="dempet">{spec.undertittel}</p>}
        </div>
        {(() => { const verktoy = (
        <div className="graf-verktoy" role="toolbar" aria-label="Eksporter graf">
          <button title="Kopier som bilde og lim rett inn i PowerPoint" onClick={async () => {
            const bilde = png();
            try { await kopierBilde(bilde); vis('Kopiert. Lim inn i PowerPoint'); } catch { lastNed(await bilde, `${filnavn(spec.tittel)}.png`); vis('Lastet ned som PNG'); }
          }}>Kopier</button>
          <button title="Last ned PNG i høy oppløsning" onClick={async () => lastNed(await png(), `${filnavn(spec.tittel)}.png`)}>PNG</button>
          <button title="Last ned som redigerbar PowerPoint-graf" onClick={async () => { vis('Lager PowerPoint …'); await lagPowerPoint([spec], spec.tittel); vis('PowerPoint lastet ned'); }}>PPT</button>
          <button
            title="Legg til i samlet presentasjon"
            className={samling.har(spec.id) ? 'aktiv' : ''}
            onClick={() => { if (samling.har(spec.id)) { samling.fjern(spec.id); vis('Fjernet fra presentasjonen'); } else { samling.leggTil(spec); vis('Lagt til i presentasjonen'); } }}
          >{samling.har(spec.id) ? '✓ Presentasjon' : '+ Presentasjon'}</button>
          <button title="Vis tallene som tabell" className={tabell ? 'aktiv' : ''} onClick={() => setTabell(!tabell)}>Tabell</button>
        </div>);
          // WA Public Affairs: alle eksportvalg samlet bak én diskré knapp
          return S().id === 'pa' ? <details className="graf-eksport"><summary aria-label="Eksporter og vis som tabell">Eksporter <span aria-hidden>▾</span></summary>{verktoy}</details> : verktoy;
        })()}
      </figcaption>
      {kontroller && <div className="graf-kontroller">{kontroller}</div>}
      {velgbar && (
        <div className="graf-serier" role="group" aria-label="Velg dataserier">
          {original.serier.map((x) => {
            const pa = !skjult.includes(x.navn);
            const logo = partiLogo(partiId(x.navn));
            return (
              <button key={x.navn} type="button" className={`graf-serie${pa ? ' på' : ''}`} aria-pressed={pa} onClick={() => veksle(x.navn)} onDoubleClick={() => bareDenne(x.navn)}
                title={`${pa ? 'Skjul' : 'Vis'} ${x.navn}. Dobbeltklikk for å vise bare denne.`} style={{ ['--sf' as string]: x.fargerPerPunkt ? '#8A877F' : x.farge || '#2F86B8' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logo ? <img src={logo.src} alt="" style={{ width: Math.round(16 * Math.min(logo.forhold, 2)) }} /> : <i className="graf-serie-prikk" />}
                <span>{x.navn}</span>
              </button>
            );
          })}
          {skjult.length > 0 && <button type="button" className="lenkeknapp liten-tekst" onClick={() => setSkjult([])}>Vis alle</button>}
        </div>
      )}
      <div ref={ref} className={onPunkt ? 'graf-klikkbar' : undefined} title={onPunkt ? 'Klikk på et punkt eller en stolpe for å se sakene' : undefined} style={{ height: autoHoyde, width: '100%', display: tabell || tom ? 'none' : 'block' }} />
      {tom && !tabell && <p className="tomt">Ingen treff med valgte filtre.</p>}
      {tabell && (
        <div className="tabell-wrap">
          <table className="tabell">
            <thead><tr><th></th>{spec.serier.map((s) => <th key={s.navn}>{s.navn}</th>)}</tr></thead>
            <tbody>
              {spec.kategorier.map((k, i) => (
                <tr key={k}><td>{k}</td>{spec.serier.map((s) => <td key={s.navn} className="tall">{s.data[i] == null ? '–' : s.data[i]!.toLocaleString('nb-NO', { maximumFractionDigits: 2 })}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(spec.merknad || spec.datatype) && (S().id === 'pa'
        // WA Public Affairs: kort kilde under grafen, metode og forbehold under «Om tallene»
        ? <figcaption className="graf-fot">{spec.kilde && <span>Kilde: {spec.kilde.replace(/^Kilde:\s*/, '').split(/\.\s+(?=[A-ZÆØÅ])/)[0].replace(/\.$/, '')}.</span>}{(spec.merknad || /\.\s+[A-ZÆØÅ]/.test(spec.kilde || '')) && <details className="om-tallene"><summary>Om tallene</summary>{spec.kilde && /\.\s+[A-ZÆØÅ]/.test(spec.kilde) && <span>{spec.kilde.replace(/^Kilde:\s*/, '')} </span>}{spec.merknad}</details>}</figcaption>
        : <figcaption className="graf-fot">{spec.kilde && <span>Kilde: {spec.kilde.replace(/^Kilde:\s*/, '')}</span>}{spec.merknad && <span> {spec.merknad}</span>}</figcaption>)}
      {melding && <div className="toast" role="status">{melding}</div>}
    </figure>
  );
}
