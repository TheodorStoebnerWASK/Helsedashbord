'use client';
// WA Helse › Politikk › Se all politisk statistikk: aktivitet over tid og sammenligning av like lange tidsrom i hver periode.
import { S } from '@/lib/sektor';
import { useMemo, useState } from 'react';
import { useData, Segment } from '../../felles';
import { Graf } from '../../Graf';
import { maneder, mndNavn, mndNokkel } from '@/lib/analyse';
import { maanederI, perioder, plussMnd, iDag } from '@/lib/politikk';
import type { Element } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { PeriodeVelger, polType, usePeriode, type PolType } from './felles';
import { DekningMerknad } from './Periode';
import { TYPE_FARGE, Utvalg } from './Oversikt';

const NAVN: Record<PolType, string> = { sporsmal: 'Spørsmål', sak: 'Stortingssaker', horing: 'Høringer', regjering: 'Regjeringen', debatt: 'Debatter' };

export function PolStatistikk() {
  const { data } = useData();
  const [periode, setPeriode] = usePeriode();
  const [lengde, setLengde] = useState<'samme' | '12'>('samme');
  const [utvalg, setUtvalg] = useState<{ tittel: string; liste: Element[] } | null>(null);
  const pers = perioder(data);
  const p = pers.find((x) => x.id === periode)!;
  const slutt = p.slutt && p.slutt < iDag() ? p.slutt : iDag();
  const mnd = maneder(p.start.slice(0, 7), new Date(new Date(slutt).getTime() - 864e5).toISOString().slice(0, 7));
  const iPer = useMemo(() => data.elementer.filter((e) => e.sesjon >= p.fra && e.sesjon <= p.til), [data, p]);
  const typer: PolType[] = ['sporsmal', 'sak', 'horing', 'regjering'];
  const harReg = (m: string) => m >= '2024-01'; // regjeringen.no-arkivet starter i 2024
  const tid: GrafSpec = {
    id: `polstat-tid-${periode}`, tittel: 'Politisk aktivitet over tid', undertittel: `Per måned, stortingsperioden ${p.navn}. Klikk på et punkt for å se sakene.`, form: 'linje', enhet: 'stk', kobleHull: false,
    kategorier: mnd.map((m) => mndNavn(m) + (m === iDag().slice(0, 7) ? '*' : '')),
    serier: typer.map((t) => ({ navn: NAVN[t], farge: TYPE_FARGE[t], data: mnd.map((m) => (t === 'regjering' && !harReg(m) ? null : iPer.filter((e) => e.dato && mndNokkel(e.dato) === m && polType(e) === t).length)) })) as GrafSpec['serier'],
    merknad: '* Inneværende måned er ikke komplett. Regjeringen mangler før 2024 (vises som hull, ikke null). Saker telles i måneden de sist ble oppdatert.',
    kilde: 'Stortinget og regjeringen.no',
  };
  // Like lange tidsrom: de første N månedene i hver periode (N = måneder så langt i inneværende periode, eller 12)
  const naa = pers.find((x) => x.pagar)!;
  const n = lengde === '12' ? 12 : Math.max(1, maanederI(naa));
  const sammen = pers.map((x) => {
    const s = plussMnd(x.start, n);
    const komplett = s <= iDag() && (!x.slutt || s <= x.slutt);
    const l = data.elementer.filter((e) => e.dato && e.dato.slice(0, 10) >= x.start && e.dato.slice(0, 10) < s && (!x.slutt || e.dato.slice(0, 10) < x.slutt));
    const harData = data.elementer.some((e) => e.sesjon >= x.fra && e.sesjon <= x.til);
    return { x, l, komplett, harData };
  });
  const sammenSpec: GrafSpec = {
    id: `polstat-sammen-${n}`, tittel: `De første ${n} månedene i hver stortingsperiode`, undertittel: 'Like lange tidsrom fra periodens start (1. oktober). Klikk på en stolpe for å se sakene.', form: 'stolpe', enhet: 'stk',
    kategorier: sammen.map(({ x, komplett, harData }) => `${x.navn}${!harData ? ' (mangler data)' : !komplett ? ' (ufullstendig)' : ''}`),
    serier: (['sporsmal', 'sak', 'horing'] as PolType[]).map((t) => ({ navn: NAVN[t], farge: TYPE_FARGE[t], data: sammen.map((s) => (s.harData ? s.l.filter((e) => polType(e) === t).length : null)) })) as GrafSpec['serier'],
    merknad: `Regjeringens dokumenter er utelatt fordi de bare finnes fra 2024. 2017–2021 er sortert med nøkkelord, senere perioder med KI, så utvalget av saker utenfor ${S().id === 'helse' ? 'helsekomiteen' : S().komite.toLowerCase()} kan avvike noe.`,
    kilde: 'Stortinget',
  };
  return (
    <>
      <div className="lokale-filtre"><PeriodeVelger verdi={periode} sett={(v) => { setPeriode(v); setUtvalg(null); }} /></div>
      <DekningMerknad periode={periode} />
      <Graf spec={tid} onPunkt={(k, s) => setUtvalg({ tittel: `${NAVN[typer[s]]} i ${mndNavn(mnd[k])}`, liste: iPer.filter((e) => e.dato && mndNokkel(e.dato) === mnd[k] && polType(e) === typer[s]) })} />
      {utvalg && <Utvalg tittel={utvalg.tittel} liste={utvalg.liste} lukk={() => setUtvalg(null)} />}
      {pers.length > 1 && (
        <Graf spec={sammenSpec} kontroller={<Segment etikett="Tidsrom" verdi={lengde} sett={setLengde} valg={[{ id: 'samme', navn: `Like langt som nå (${maanederI(naa)} mnd.)` }, { id: '12', navn: 'Første 12 måneder' }]} />}
          onPunkt={(k, s) => { const t = (['sporsmal', 'sak', 'horing'] as PolType[])[s]; setUtvalg({ tittel: `${NAVN[t]}, ${sammen[k].x.navn} (første ${n} måneder)`, liste: sammen[k].l.filter((e) => polType(e) === t) }); }} />
      )}
      <p className="dempet liten-tekst">Hver sak telles én gang, selv om den hører til flere temaer. Mer statistikk: spørsmål, saker og høringer, debatter og voteringer i valgene øverst.</p>
    </>
  );
}
