// Første lasting holdes liten: voteringene (2-3 MB) og sakene fra tidligere stortingsperioder sendes i egne svar
// som dashbordet henter etter at siden er vist.
type El = { sesjon?: string };
type Rå = { voteringer?: unknown[]; elementer: El[]; meta: { periode?: string; perioder?: { id: string; fra: string; til: string }[] } };

export function delOpp<T extends Rå>(d: T) {
  const { voteringer = [], ...resten } = d;
  const p = d.meta.perioder?.find((x) => x.id === d.meta.periode);
  const gjeldende = (e: El) => !p || !e.sesjon || (e.sesjon >= p.fra && e.sesjon <= p.til);
  const eldre = d.elementer.filter((e) => !gjeldende(e));
  return {
    start: { ...resten, elementer: d.elementer.filter(gjeldende), meta: { ...d.meta, voteringer: voteringer.length, eldre: eldre.length } },
    eldre: { elementer: eldre },
    voteringer: { voteringer },
  };
}

export const CACHE = { 'Cache-Control': 'private, max-age=300, stale-while-revalidate=86400' };
