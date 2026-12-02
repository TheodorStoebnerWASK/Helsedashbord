'use client';
import { useMemo, useState } from 'react';
import { S, api } from '@/lib/sektor';
import { useHusk } from '../husk';
import { useData, Seksjon, Stat, KategoriMerke, Chips, Segment, PartiMerke, Portrett, RolleMerke, PersonLenke } from '../felles';
import { Graf } from '../Graf';
import { useLat } from './Innspill';
import { datoKort } from '@/lib/analyse';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiKort } from '@/lib/parti';
import type { DebattData, Debattdel, Innlegg } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';

interface Debatt extends Debattdel { refId: string; dato?: string; sesjon: string }

const referatUrl = (refId: string, sesjon: string) =>
  `https://www.stortinget.no/no/Saker-og-publikasjoner/Publikasjoner/Referater/Stortinget/${sesjon}/${refId}/`;

// Parti fra «(Sp)» i referatet; statsråder står uten parti
const partiAv = (i: Innlegg) => (i.parti === 'Ap' ? 'A' : i.parti);

export function Debatter({ statistikk = false }: { statistikk?: boolean }) {
  const { data: rå, feil } = useLat<DebattData>(api('debatter'));
  const { filtre, sesjoner, data } = useData();
  const [type, setType] = useHusk<'alle' | 'sak' | 'spørretime'>('deb.type', 'alle');
  const [partier, setPartier] = useHusk<string[]>('deb.partier', []);
  const [sok, setSok] = useHusk('deb.sok', '');

  const debatter: Debatt[] = useMemo(() => {
    if (!rå) return [];
    const ut: Debatt[] = [];
    for (const [refId, r] of Object.entries(rå)) for (const d of r.deler) ut.push({ ...d, refId, dato: r.dato, sesjon: r.sesjon });
    return ut.sort((a, b) => String(b.dato).localeCompare(String(a.dato)));
  }, [rå]);

  const q = (sok || filtre.sok).toLowerCase().trim();
  const utvalg = useMemo(() => debatter.filter((d) =>
    sesjoner.includes(d.sesjon) &&
    (!filtre.kategorier.length || (d.kategori && filtre.kategorier.includes(d.kategori))) &&
    (type === 'alle' || d.type === type) &&
    (!partier.length || d.innlegg.some((i) => partier.includes(partiAv(i) || ''))) &&
    (!q || `${d.tittel} ${d.innlegg.map((i) => `${i.navn} ${i.tekst}`).join(' ')}`.toLowerCase().includes(q)),
  ), [debatter, filtre, sesjoner, type, partier, q]);

  const innlegg = useMemo(() => utvalg.flatMap((d) => d.innlegg.filter((i) => !q || `${i.navn} ${i.tekst}`.toLowerCase().includes(q) || d.tittel.toLowerCase().includes(q))), [utvalg, q]);

  const partiSpec: GrafSpec = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of innlegg) { const p = partiAv(i); if (p && PARTIER[p]) m.set(p, (m.get(p) || 0) + 1); }
    const ps = PARTI_REKKEFOLGE.filter((p) => m.has(p)).sort((a, b) => m.get(b)! - m.get(a)!);
    return { id: `debatt-parti-${q}`, tittel: q ? `Innlegg som nevner «${q}», per parti` : `Innlegg i ${S().debattene} per parti`, undertittel: 'Hovedinnlegg og replikker. Statsråder uten parti er ikke med.', form: 'liggende', enhet: 'innlegg',
      kategorier: ps.map((p) => PARTIER[p].navn), serier: [{ navn: 'Innlegg', data: ps.map((p) => m.get(p)!), fargerPerPunkt: ps.map(partiFarge) }] };
  }, [innlegg, q]);
  const talerSpec: GrafSpec = useMemo(() => {
    const m = new Map<string, { n: number; parti?: string; p?: string }>();
    for (const i of innlegg) { const k = i.navn; const x = m.get(k) || { n: 0, parti: partiAv(i), p: i.p }; x.n++; m.set(k, x); }
    const topp = [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 15);
    const iKomite = (x: { p?: string }) => !!x.p && data.komite.medlemmer.includes(x.p);
    return { id: `debatt-talere-${q}`, tittel: `Mest aktive i ${S().debattene}`, form: 'liggende', enhet: 'innlegg',
      undertittel: `Antall innlegg og replikker${topp.some(([, x]) => !iKomite(x)) ? ` · Kursiv: ikke medlem av ${S().komite.toLowerCase()} (andre representanter, vara og statsråder)` : ''}`,
      kategoriStil: topp.map(([, x]) => (iKomite(x) ? null : 'dempet')),
      kategorier: topp.map(([n, x]) => (x.parti ? `${n} (${partiKort(x.parti)})` : n)), serier: [{ navn: 'Innlegg', data: topp.map(([, x]) => x.n), fargerPerPunkt: topp.map(([, x]) => partiFarge(x.parti)) }] };
  }, [innlegg, q, data]);

  if (feil) return <p className="tomt">Kunne ikke laste debatter.</p>;
  if (!rå) return <div className="laster"><span className="spinner" /> Laster debatter …</div>;

  return (
    <>
      {statistikk && <div className="stats">
        <Stat tall={utvalg.filter((d) => d.type === 'sak').length} etikett={`debatter om ${S().saker}`} />
        <Stat tall={utvalg.filter((d) => d.type === 'spørretime').length} etikett="spørsmål i spørretimen" />
        <Stat tall={innlegg.length} etikett={q ? `innlegg som nevner «${q}»` : 'innlegg og replikker'} />
        <Stat tall={new Set(innlegg.map((i) => i.navn)).size} etikett="talere" />
      </div>}
      <div className="lokale-filtre">
        <input className="sokefelt" type="search" placeholder="Hvem sa hva? Søk i debattene, for eksempel «fritt behandlingsvalg», «terskelverdi»" value={sok} onChange={(e) => setSok(e.target.value)} aria-label="Søk i debattene" />
        <Segment etikett="Type" verdi={type} sett={setType} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'sak', navn: 'Debatter' }, { id: 'spørretime', navn: 'Spørretimen' }]} />
        <div className="chips-med-etikett"><span className="eyebrow">Parti</span><Chips valg={PARTI_REKKEFOLGE.map((p) => ({ id: p, navn: partiKort(p) }))} valgt={partier} sett={setPartier} farge={partiFarge} /></div>
      </div>
      {statistikk ? (
      <div className="rutenett-2">
        <Graf spec={partiSpec} />
        <Graf spec={talerSpec} />
      </div>
      ) : (
      <Seksjon tittel={`Debatter og spørsmål (${utvalg.length})`}>
        <ul className="elementer">
          {utvalg.slice(0, 80).map((d, i) => <DebattRad key={`${d.refId}-${i}`} d={d} q={q} partier={partier} />)}
        </ul>
        {utvalg.length > 80 && <p className="dempet liten-tekst">Viser 80 av {utvalg.length}. Bruk søk eller filtre for å snevre inn.</p>}
      </Seksjon>
      )}
    </>
  );
}

/** Hvem som deltok: i spørretimen hvem som spurte hvem, i debatter de mest aktive talerne. */
function Deltakere({ d }: { d: Debatt }) {
  const { data } = useData();
  const person = (i: Innlegg) => (i.p && data.personer[i.p] ? <PersonLenke key={i.navn} id={i.p} /> : <span key={i.navn} className="navn-parti">{i.navn.replace(/^Statsråd\s+/i, '')} {partiAv(i) && <PartiMerke parti={partiAv(i)} />}</span>);
  if (d.type === 'spørretime') {
    const spor = d.innlegg[0];
    const svar = d.innlegg.find((i) => i.navn !== spor?.navn && (/statsråd/i.test(i.navn) || !i.parti));
    if (!spor) return null;
    return <span className="deltakere"><span className="dempet">Spørsmål fra</span>{person(spor)}{svar && <><span className="dempet">til statsråd</span>{person(svar)}</>}</span>;
  }
  const antall = new Map<string, { i: Innlegg; n: number }>();
  for (const i of d.innlegg) { const x = antall.get(i.navn) || { i, n: 0 }; x.n++; antall.set(i.navn, x); }
  const topp = [...antall.values()].sort((a, b) => b.n - a.n);
  return (
    <span className="deltakere">
      <span className="dempet">Talere:</span>
      {topp.slice(0, 3).map((x) => person(x.i))}
      {topp.length > 3 && <span className="dempet">og {topp.length - 3} til</span>}
    </span>
  );
}

function DebattRad({ d, q, partier }: { d: Debatt; q: string; partier: string[] }) {
  const { temaNavn, data } = useData();
  const [apen, setApen] = useState(false);
  const treff = q || partier.length ? d.innlegg.filter((i) => (!q || `${i.navn} ${i.tekst}`.toLowerCase().includes(q)) && (!partier.length || partier.includes(partiAv(i) || ''))) : [];
  const vis = apen ? d.innlegg : treff.slice(0, 3);
  const sakUrl = d.sakId ? `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${d.sakId}` : referatUrl(d.refId, d.sesjon);
  return (
    <li className="element">
      <div className="element-meta">
        <span className="type">{d.type === 'sak' ? 'Debatt' : 'Spørretimen'}</span>
        <time>{datoKort(d.dato)}</time>
      </div>
      <div className="element-innhold">
        <p className="element-tittel"><a href={sakUrl} target="_blank" rel="noreferrer">{d.tittel}</a></p>
        <div className="element-detaljer">
          <Deltakere d={d} />
          <span className="dempet">{d.innlegg.length} innlegg</span>
          <a className="dempet" href={referatUrl(d.refId, d.sesjon)} target="_blank" rel="noreferrer">Referat ↗</a>
        </div>
        <div className="element-merker">
          {d.kategori && <KategoriMerke id={d.kategori} />}
          {(d.temaer || []).filter((t) => t !== 'annet').map((t) => <span key={t} className="tema-merke">{temaNavn(t)}</span>)}
        </div>
        {vis.length > 0 && (
          <div className="innspill-liste">
            {vis.map((i, n) => (
              <div key={n} className="innspill innlegg">
                <div className="innlegg-hode">
                  {i.p ? <Portrett id={i.p} str={40} /> : <span className="portrett tom" aria-hidden />}
                  <div className="innlegg-person">
                    <strong>{i.navn}</strong> {partiAv(i) && <PartiMerke parti={partiAv(i)} />}
                    <RolleMerke id={i.p} navn={i.navn} />
                    <span className="dempet liten-tekst">{i.type === 'replikk' ? 'replikk' : 'innlegg'}{i.tid ? ` kl. ${i.tid}` : ''}</span>
                  </div>
                </div>
                <p>{i.tekst}{i.lengde > i.tekst.length ? ' …' : ''}</p>
              </div>
            ))}
          </div>
        )}
        <button className="lenkeknapp liten" onClick={() => setApen(!apen)}>{apen ? 'Skjul innleggene' : `Vis alle ${d.innlegg.length} innlegg`}</button>
      </div>
    </li>
  );
}
