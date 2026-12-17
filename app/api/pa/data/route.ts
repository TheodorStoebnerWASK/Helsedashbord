import data from '@/data/pa/dashboard.json';
import taksonomi from '@/config/pa/taksonomi.json';

// Bygges inn ved deploy (GitHub Actions committer nye data). Beskyttet av middleware.
export const dynamic = 'force-static';

// Området «Partier, valg og regjering» er fjernet. Data som er generert før endringen rettes her: utenrikssaker
// (toppmøter, andre land) til Utenriks og forsvar, resten til Kontroll, konstitusjon og valg.
const UTENRIKS = /\b(toppmøte\w*|g20|g7|nato|eu|ukraina\w*|zelenskyj|russland|president\w*|nordisk\w*|statsbesøk\w*|fredspris\w*|utenriks\w*|sverige|danmark|finland|tyskland|usa|kina)\b/i;
type El = { kategori?: string; temaer?: string[]; tittel?: string; til?: string; tilId?: string; besvartAvId?: string };
const kat = new Set(taksonomi.kategorier.map((k) => k.id));
const rettet = {
  ...data,
  taksonomi: { ...(data as { taksonomi: object }).taksonomi, kategorier: taksonomi.kategorier, temaer: taksonomi.temaer },
  // tilId og besvartAvId brukes ikke i grensesnittet og sendes ikke til nettleseren.
  elementer: (data.elementer as El[]).map(({ tilId: _t, besvartAvId: _b, ...e }) => {
    if (!e.kategori || kat.has(e.kategori)) return e;
    const ut = UTENRIKS.test(`${e.tittel || ''} ${e.til || ''}`);
    return { ...e, kategori: ut ? 'utenriks' : 'kontroll', temaer: ut ? ['utenriks', ...(e.temaer || []).filter((t) => t !== 'partier')] : e.temaer };
  }),
};

export function GET() {
  return Response.json(rettet, { headers: { 'Cache-Control': 'private, max-age=300, stale-while-revalidate=86400' } });
}
