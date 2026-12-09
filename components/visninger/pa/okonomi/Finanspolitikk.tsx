'use client';
// Finanspolitikk: oljepengebruk, handlingsregelen, budsjettindikatoren og Statens pensjonsfond utland over tid,
// med anslagene slik de sto i hvert nasjonalbudsjett og regjeringenes egne begrunnelser.
import { useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { Seksjon, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useLat } from '../../Innspill';
import { regjeringerAar, regjeringForBudsjett, BegrepLinje, fmt } from './felles';

export interface FinAar { oljekorrigert: number | null; strukturelt: number | null; pstBnp: number | null; indikator: number | null; fond: number | null; tre: number | null; treFast: number | null; struktureltFast: number | null; avvik: number | null; pstFond: number | null }
export interface FinFil {
  kilde: string; vintage: number; enhet: Record<string, string>;
  serie: Record<string, FinAar>; anslag: Record<string, { nb?: number; rnb?: number }>;
  perDok: Record<string, { dokument: string; oljekorrigert: number | null; spuVerdi: number | null; totaleUtgifter: number | null; utgifterUtenomPetro: number | null }>;
}
export interface Begrunnelse { tema?: string; tekst: string; sitat?: string; kilde?: 'gulbok' | 'nb' | 'ls'; side?: number }
export interface PrioAar { aar: number; regjering: string; hovedbudskap: string; prioriteringer: Begrunnelse[]; innsparinger: Begrunnelse[]; finanspolitikk?: Begrunnelse }

export const useFinans = () => useLat<FinFil>(api('finanspolitikk')).data;
export const usePrioriteringer = () => useLat<PrioAar[]>(api('budsjettprioriteringer')).data;

export const DOK = (aar: number, k?: string) => {
  const s = `${aar - 1}–${aar}`;
  return k === 'nb' ? `Meld. St. 1 (${s}) Nasjonalbudsjettet ${aar}` : k === 'ls' ? `Prop. 1 LS (${s}) Skatter, avgifter og toll ${aar}` : `Prop. 1 S (${s}) Statsbudsjettet (Gul bok)`;
};
/** Et sitat med kildehenvisning. */
export function Sitat({ b, aar }: { b: Begrunnelse; aar: number }) {
  if (!b.sitat) return null;
  return <blockquote className="budsjett-sitat">«{b.sitat.replace(/[.\s]+$/, '')}.» <cite>{DOK(aar, b.kilde)}{b.side ? `, s. ${b.side}` : ''}</cite></blockquote>;
}

const KILDE = 'Finansdepartementet, Nasjonalbudsjettet. Bearbeidet av Wergeland Apenes.';
const r1 = (v: number | null | undefined) => (v == null ? null : Math.round(v * 10) / 10);

export function Finanspolitikk() {
  const f = useFinans();
  const p = usePrioriteringer();
  if (!f?.serie) return f === null ? <p className="dempet"><span className="spinner" /> Laster finanspolitikken …</p> : <p className="tomt">Tallene for finanspolitikken mangler.</p>;
  return <Innhold f={f} p={p || []} />;
}

function Innhold({ f, p }: { f: FinFil; p: PrioAar[] }) {
  // Fra første budsjett regjeringsperiodene dekker
  const aar = useMemo(() => Object.keys(f.serie).filter((a) => +a >= 2006).sort(), [f]);
  const [valgt, setValgt] = useState(aar[aar.length - 1]);
  const s = f.serie[valgt]; const fo = f.serie[String(+valgt - 1)];
  const reg = regjeringForBudsjett(+valgt);
  const pr = p.find((x) => String(x.aar) === valgt);
  const doc = f.perDok[valgt];
  const omr = regjeringerAar(aar);
  const regel = (a: string) => (+a >= 2017 ? 3 : 4);

  const g: Record<string, GrafSpec> = useMemo(() => ({
    fond: {
      id: 'pa-fin-pstfond', tittel: 'Bruk av oljepenger i prosent av fondet', undertittel: 'Strukturelt oljekorrigert underskudd i prosent av Statens pensjonsfond utland ved inngangen til året',
      kilde: KILDE, form: 'linje', datatype: 'registerdata', kategorier: aar, skraEtiketter: true, desimaler: 1, enhet: 'prosent', omrader: omr,
      referanselinjer: [{ verdi: 4, tekst: 'Handlingsregelen 4 % (til 2016)' }, { verdi: 3, tekst: '3 % (fra 2017)' }],
      merknad: `Tall fra Nasjonalbudsjettet ${f.vintage} (tabell 3.15), som er siste revisjon. Handlingsregelen ble endret fra 4 til 3 prosent forventet realavkastning i 2017. Skyggelagt: regjeringen som la fram budsjettet.`,
      serier: [{ navn: 'Bruk av fondsmidler', farge: '#2F86B8', data: aar.map((a) => f.serie[a].pstFond) }],
    },
    mrd: {
      id: 'pa-fin-mrd', utenEndeEtikett: true, tittel: 'Oljepengebruken og 3-prosentbanen', undertittel: `Milliarder ${f.vintage}-kroner (faste priser)`,
      kilde: KILDE, form: 'linje', datatype: 'registerdata', kategorier: aar, skraEtiketter: true, desimaler: 1, omrader: omr, kobleHull: true,
      merknad: `Nasjonalbudsjettet ${f.vintage}, tabell 3.15. 3-prosentbanen er 3 prosent av fondet ved inngangen til året. Finansdepartementet viser banen fra 2017.`,
      serier: [{ navn: 'Strukturelt underskudd (oljepengebruk)', farge: '#E5402A', data: aar.map((a) => f.serie[a].struktureltFast) }, { navn: '3 prosent av fondet', farge: '#7D7A74', data: aar.map((a) => f.serie[a].treFast) }],
    },
    impuls: {
      id: 'pa-fin-impuls', tittel: 'Budsjettimpulsen: hvor ekspansivt var budsjettet?', undertittel: 'Endring i strukturelt underskudd, prosentenheter av trend-BNP for Fastlands-Norge. Positivt tall: ekspansivt',
      kilde: KILDE, form: 'stolpe', datatype: 'registerdata', kategorier: aar, skraEtiketter: true, desimaler: 1, omrader: omr,
      merknad: `Etterfølgende tall fra Nasjonalbudsjettet ${f.vintage} (tabell 1.3). Anslaget da budsjettet ble lagt fram kan avvike, se grafen over anslag og utfall.`,
      serier: [{ navn: 'Budsjettimpuls', data: aar.map((a) => f.serie[a].indikator), fargerPerPunkt: aar.map((a) => ((f.serie[a].indikator || 0) >= 0 ? '#E5402A' : '#2F86B8')) }],
    },
    bnp: {
      id: 'pa-fin-anslag', utenEndeEtikett: true, tittel: 'Oljepengebruken i prosent av trend-BNP: anslag og utfall', undertittel: 'Strukturelt underskudd i prosent av trend-BNP for Fastlands-Norge',
      kilde: KILDE, form: 'linje', datatype: 'registerdata', kategorier: aar, skraEtiketter: true, desimaler: 1, omrader: omr, kobleHull: true,
      merknad: `Anslag i nasjonalbudsjettet (oktober året før) og i revidert nasjonalbudsjett (mai samme år), og siste tall fra Nasjonalbudsjettet ${f.vintage} (tabell 1.2 og 1.3). Avstanden viser hvor mye anslagene ble revidert, blant annet under pandemien i 2020.`,
      serier: [
        { navn: 'Anslag i nasjonalbudsjettet', farge: '#2F86B8', data: aar.map((a) => f.anslag[a]?.nb ?? null) },
        { navn: 'Anslag i revidert nasjonalbudsjett', farge: '#DDA21A', data: aar.map((a) => f.anslag[a]?.rnb ?? null) },
        { navn: `Siste tall (NB ${f.vintage})`, farge: '#0A0A0A', data: aar.map((a) => f.serie[a].pstBnp) },
      ],
    },
    spu: {
      id: 'pa-fin-spu', tittel: 'Statens pensjonsfond utland', undertittel: 'Markedsverdi ved inngangen til året, milliarder kroner (løpende)',
      kilde: KILDE, form: 'linje', datatype: 'registerdata', kategorier: aar, skraEtiketter: true, desimaler: 0, omrader: omr,
      serier: [{ navn: 'Fondsverdi', farge: '#2E9E6E', data: aar.map((a) => f.serie[a].fond) }],
    },
  }), [f, aar, omr]);

  // Vekst i statsbudsjettets utgifter utenom petroleum, slik nasjonalbudsjettene anslo dem
  const utgifter: GrafSpec = useMemo(() => {
    const a2 = Object.keys(f.perDok).sort();
    return {
      id: 'pa-fin-utg', tittel: 'Statsbudsjettet og overføringen fra fondet ved framleggelsen', undertittel: 'Milliarder kroner (løpende), anslag for budsjettåret i hvert nasjonalbudsjett',
      kilde: KILDE, form: 'stolpe', datatype: 'registerdata', kategorier: a2, skraEtiketter: true, desimaler: 0, omrader: regjeringerAar(a2),
      merknad: 'Utgifter utenom petroleumsvirksomhet og oljekorrigert underskudd (som dekkes med overføring fra fondet) slik de sto i hovedtallene i hvert nasjonalbudsjett. Tallene er ikke korrigert for senere endringer.',
      serier: [{ navn: 'Utgifter utenom petroleumsvirksomhet', farge: '#2F86B8', data: a2.map((a) => f.perDok[a].utgifterUtenomPetro ?? f.perDok[a].totaleUtgifter) }, { navn: 'Oljekorrigert underskudd', farge: '#E5402A', data: a2.map((a) => f.perDok[a].oljekorrigert) }],
    };
  }, [f]);

  return (
    <>
      <div className="lokale-filtre">
        <label className="velger-etikett">Budsjettår<select className="sesjonvelger" value={valgt} onChange={(e) => setValgt(e.target.value)}>{[...aar].reverse().map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
        <span className="dempet liten-tekst">Nøkkeltallene er siste revisjon (Nasjonalbudsjettet {f.vintage}){+valgt >= f.vintage ? '. Valgt år er anslag' : ''}. Opprinnelige og reviderte anslag står i tabellen.</span>
      </div>
      <div className="stats kompakt">
        <Stat tall={s?.struktureltFast != null ? `${fmt(s.struktureltFast, 0)} mrd.` : '–'} etikett="oljepengebruk" hint={`${f.vintage}-kroner, strukturelt underskudd`} />
        <Stat tall={s?.pstFond != null ? `${fmt(s.pstFond)} %` : '–'} etikett="av fondet" hint={`Handlingsregelen: ${regel(valgt)} %`} />
        <Stat tall={s?.pstBnp != null ? `${fmt(s.pstBnp)} %` : '–'} etikett="av trend-BNP" hint={[f.anslag[valgt]?.nb != null ? `opprinnelig ${fmt(f.anslag[valgt].nb)} %` : '', f.anslag[valgt]?.rnb != null ? `revidert ${fmt(f.anslag[valgt].rnb!)} %` : ''].filter(Boolean).join(', ') || undefined} />
        <Stat tall={s?.indikator != null ? `${s.indikator > 0 ? '+' : ''}${fmt(s.indikator)}` : '–'} etikett="budsjettimpuls" hint={s?.indikator == null ? undefined : s.indikator > 0.3 ? 'ekspansivt' : s.indikator < -0.3 ? 'innstrammende' : 'om lag nøytralt'} />
        <Stat tall={s?.fond != null ? `${fmt(s.fond / 1000, 1)} bill.` : '–'} etikett="fondsverdi" hint="kroner ved inngangen til året" />
      </div>
      <Seksjon tittel={`Budsjettåret ${valgt}${reg ? `: forslag fra ${reg.navn}` : ''}`}>
        {pr?.finanspolitikk ? <>
          <p className="liten-tekst">{(pr.finanspolitikk.tekst.match(/[^.!?]+[.!?]+/g) || [pr.finanspolitikk.tekst]).slice(0, 2).join(' ').trim()}</p>
          <Sitat b={pr.finanspolitikk} aar={+valgt} />
        </> : <p className="dempet">Begrunnelsen er hentet fra nasjonalbudsjettene vi har (budsjettårene {p.length ? `${p[0].aar}-${p[p.length - 1].aar}` : 'ingen ennå'}).</p>}
        {s && fo && s.pstFond != null && fo.pstFond != null && <p className="dempet liten-tekst">Oljepengebruken var {fmt(s.pstFond)} prosent av fondet, mot {fmt(fo.pstFond)} prosent året før. {s.avvik != null ? `Det er ${fmt(Math.abs(s.avvik))} mrd. ${s.avvik < 0 ? 'under' : 'over'} 3-prosentbanen.` : ''}</p>}
        {doc && <p className="dempet liten-tekst">Da budsjettet ble lagt fram ({doc.dokument}) var anslaget et oljekorrigert underskudd på {fmt(doc.oljekorrigert)} mrd. kroner{doc.spuVerdi ? ` og en fondsverdi på ${fmt(doc.spuVerdi, 0)} mrd.` : ''}.</p>}
      </Seksjon>
      <div className="rutenett-2 tett">
        <Graf spec={g.fond} hoyde={340} />
        <Graf spec={g.mrd} hoyde={340} />
        <Graf spec={g.impuls} hoyde={340} />
        <Graf spec={g.bnp} hoyde={340} />
        <Graf spec={g.spu} hoyde={340} />
        <Graf spec={utgifter} hoyde={340} />
      </div>
      <Seksjon tittel="Tallene år for år">
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th style={{ textAlign: 'left' }}>År</th><th style={{ textAlign: 'left' }}>Regjering (forslag)</th><th>Oljepengebruk, mrd. {f.vintage}-kr</th><th>Av fondet</th><th>Av trend-BNP, siste tall</th><th>Opprinnelig anslag (NB)</th><th>Revidert anslag (RNB)</th><th>Budsjettimpuls</th><th>Fond, mrd.</th></tr></thead>
            <tbody>{[...aar].reverse().map((a) => { const x = f.serie[a]; return (
              <tr key={a} className={a === valgt ? 'valgt' : undefined}><td style={{ textAlign: 'left' }}>{a}</td><td style={{ textAlign: 'left' }}>{regjeringForBudsjett(+a)?.navn.replace(/ \(.*$/, '') || ''}</td>
                <td>{fmt(x.struktureltFast)}</td><td>{x.pstFond != null ? `${fmt(x.pstFond)} %` : '–'}</td><td>{x.pstBnp != null ? `${fmt(x.pstBnp)} %` : '–'}</td>
                <td>{f.anslag[a]?.nb != null ? `${fmt(f.anslag[a].nb)} %` : '–'}</td><td>{f.anslag[a]?.rnb != null ? `${fmt(f.anslag[a].rnb!)} %` : '–'}</td><td>{x.indikator != null ? `${x.indikator > 0 ? '+' : ''}${fmt(r1(x.indikator))}` : '–'}</td><td>{fmt(x.fond, 0)}</td></tr>
            ); })}</tbody>
          </table>
        </div>
      </Seksjon>
      <details className="kilde-metode">
        <summary>Kilde og metode</summary>
        <ul className="enkel-liste liten-tekst">
          <li>Handlingsregelen: 4 prosent forventet realavkastning til 2016, 3 prosent fra 2017. Strukturelt underskudd er målt mot regelen.</li>
          <li>Budsjettimpuls: endring i strukturelt underskudd, prosentenheter av trend-BNP for Fastlands-Norge.</li>
          <li>Siste tall er fra Nasjonalbudsjettet {f.vintage} og revideres i flere år. Opprinnelig anslag er fra nasjonalbudsjettet (oktober året før), revidert fra revidert nasjonalbudsjett (mai).</li>
          <li>Skyggeleggingen viser regjeringen som la fram budsjettforslaget. Utfallet påvirkes også av Stortingets vedtak, konjunkturer, regnskapsomlegginger og regjeringsskifter i budsjettåret, så endringene kan ikke tilskrives forslagsstilleren alene.</li>
          <li>Kilde: {f.kilde} Dokumentene lastes ned manuelt og leses med scripts/verktoy/finanspolitikk.mjs.</li>
        </ul>
        <BegrepLinje ider={['handlingsregelen', 'oljepengebruk', 'budsjettimpuls', 'spu', 'finanspolitikk', 'rnb']} />
      </details>
    </>
  );
}
