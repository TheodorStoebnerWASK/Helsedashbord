// Datagrunnlaget for WA Public Affairs slik API-rutene sender det.
import data from '@/data/pa/dashboard.json';
import taksonomi from '@/config/pa/taksonomi.json';


// Området «Partier, valg og regjering» er fjernet. Data som er generert før endringen rettes her: utenrikssaker
// (toppmøter, andre land) til Utenriks og forsvar, resten til Kontroll, konstitusjon og valg.
const UTENRIKS = /\b(toppmøte\w*|g20|g7|nato|eu|ukraina\w*|zelenskyj|russland|president\w*|nordisk\w*|statsbesøk\w*|fredspris\w*|utenriks\w*|sverige|danmark|finland|tyskland|usa|kina)\b/i;
type El = { kategori?: string; temaer?: string[]; tittel?: string; til?: string; tilId?: string; besvartAvId?: string };
const kat = new Set(taksonomi.kategorier.map((k) => k.id));
const alle = {
  ...data,
  taksonomi: { ...(data as { taksonomi: object }).taksonomi, kategorier: taksonomi.kategorier, temaer: taksonomi.temaer },
  // tilId og besvartAvId brukes ikke i grensesnittet og sendes ikke til nettleseren.
  elementer: (data.elementer as El[]).map(({ tilId: _t, besvartAvId: _b, ...e }) => {
    if (!e.kategori || kat.has(e.kategori)) return e;
    const ut = UTENRIKS.test(`${e.tittel || ''} ${e.til || ''}`);
    return { ...e, kategori: ut ? 'utenriks' : 'kontroll', temaer: ut ? ['utenriks', ...(e.temaer || []).filter((t) => t !== 'partier')] : e.temaer };
  }),
};

// Elementer fra tidligere stortingsperioder (regjeringsdokumenter fra 2021 til 2025) sendes i et eget svar som
// dashbordet henter etter at siden er vist. Første lasting blir da mindre.
const gjeldende = new Set(data.meta.sesjoner);
type MedSesjon = { sesjon?: string };
export const paEldre = (alle.elementer as MedSesjon[]).filter((e) => !gjeldende.has(e.sesjon || ''));
// Voteringene sendes også separat (/api/pa/data/voteringer).
export const paVoteringer = (alle as { voteringer?: unknown[] }).voteringer || [];
const { voteringer: _v, ...utenVot } = alle as typeof alle & { voteringer?: unknown[] };
export const paData = { ...utenVot, meta: { ...alle.meta, eldre: paEldre.length, voteringer: paVoteringer.length }, elementer: (alle.elementer as MedSesjon[]).filter((e) => gjeldende.has(e.sesjon || '')) };
