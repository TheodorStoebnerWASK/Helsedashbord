'use client';
// Periodevalg for en side: elementene, statistikken og komiteens sammensetning følger valgt stortingsperiode.
// Valget gjelder bare siden det står på, og starter alltid på inneværende periode.
import { useEffect, useMemo, type ReactNode } from 'react';
import { DataCtx, useData } from '../../felles';
import { settMndStart } from '@/lib/analyse';
import { komiteIPeriode, komiteVed, periodeAv, sesjonerI, iDag, maanederI } from '@/lib/politikk';
import { PeriodeVelger, usePeriode } from './felles';

/** Kontekst der alt er avgrenset til perioden. Komiteen er slik den var ved periodens slutt (eller i dag). */
export function PeriodeKontekst({ periode, children }: { periode: string; children: ReactNode }) {
  const c = useData();
  const p = periodeAv(c.data, periode);
  const ctx = useMemo(() => {
    const ses = sesjonerI(c.data, periode);
    const sett = new Set(ses);
    const filtrert = c.data.elementer.filter((e) => sett.has(e.sesjon));
    let data = c.data;
    if (p && !p.pagar) {
      const k = komiteIPeriode(c.data, periode);
      const slutt = p.slutt ? new Date(new Date(p.slutt).getTime() - 864e5).toISOString().slice(0, 10) : iDag();
      const ved = komiteVed(k.verv, slutt);
      data = { ...c.data, komite: { ...c.data.komite, medlemmer: ved.map((x) => x.p), roller: Object.fromEntries(ved.filter((x) => x.v !== 'Medlem').map((x) => [x.p, x.v])) } };
    }
    return { ...c, data, filtrert, sesjoner: ses, filtre: { ...c.filtre, sesjon: `p:${periode}` } };
  }, [c, periode, p]);
  // Tidsseriene går fra periodens start til slutten (eller i dag). Tilbakestilles når siden lukkes.
  if (p) settMndStart(p.start.slice(0, 7), p.slutt ? new Date(new Date(p.slutt).getTime() - 864e5).toISOString().slice(0, 7) : undefined);
  useEffect(() => () => settMndStart(`${c.data.meta.periode.slice(0, 4)}-10`), [c.data.meta.periode]);
  return <DataCtx.Provider value={ctx}>{children}</DataCtx.Provider>;
}

/** Merknad om dekningen i en periode: historiske perioder er klassifisert med nøkkelord, og inneværende er ikke ferdig. */
export function DekningMerknad({ periode }: { periode: string }) {
  const { data } = useData();
  const p = periodeAv(data, periode);
  if (!p) return null;
  const n = data.elementer.filter((e) => sesjonerI(data, periode).includes(e.sesjon)).length;
  if (!n && data.meta.eldre) return <p className="merknad">Laster sakene fra {p.navn} …</p>;
  if (!n) return <p className="merknad">Dataene for {p.navn} er ikke hentet ennå. De hentes inn i bakgrunnen ved de neste oppdateringene.</p>;
  return (
    <p className="dempet liten-tekst">
      {p.pagar ? `${p.navn} pågår: ${maanederI(p)} måneder så langt. Sammenlign med samme antall måneder i andre perioder.` : `${p.navn}: avsluttet periode.`}
      {p.historisk && ' Sakene fra denne perioden er sortert i temaer med nøkkelord (ikke KI), og regjeringens dokumenter er bare med fra 2024.'}
      {!p.historisk && !p.pagar && ' Regjeringens dokumenter er bare med fra 2024.'}
    </p>
  );
}

/** Statistikk med periodevalg øverst (brukes på sidene under «Se all politisk statistikk»). */
export function PeriodeRamme({ children }: { children: ReactNode }) {
  const [periode, setPeriode] = usePeriode();
  return (
    <>
      <div className="lokale-filtre"><PeriodeVelger verdi={periode} sett={setPeriode} /></div>
      <DekningMerknad periode={periode} />
      <PeriodeKontekst key={periode} periode={periode}>{children}</PeriodeKontekst>
    </>
  );
}
