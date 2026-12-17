// Voteringene (2-3 MB per dashbord) brukes bare i noen visninger. De sendes i et eget svar som dashbordet
// henter etter at siden er vist, så første lasting blir mindre.
type MedVot = { voteringer?: unknown[]; meta: object };

export function utenVoteringer<T extends MedVot>(d: T) {
  const { voteringer, ...resten } = d;
  return { ...resten, meta: { ...d.meta, voteringer: voteringer?.length || 0 } };
}

export const CACHE = { 'Cache-Control': 'private, max-age=300, stale-while-revalidate=86400' };
