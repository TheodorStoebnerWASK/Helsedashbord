// WA Public Affairs: klassifisering av nyhetsartikler. Brukes både av den fulle dataoppdateringen
// (scripts/update-data.mjs) og av den hyppige nyhetsoppdateringen (scripts/pa-nyheter.mjs).
import { regelKlassifiser, finnUndertemaer } from './klassifiser.mjs';
import { lagPolitiskFilter } from './politisk.mjs';
import { rettKategori } from '../../lib/pa/nyhetKlasse.mjs';

export const PARTILEDERE = ['Jonas Gahr Støre', 'Sylvi Listhaug', 'Ine Eriksen Søreide', 'Trygve Slagsvold Vedum', 'Kirsti Bergstø', 'Marie Sneve Martinussen', 'Dag Inge Ulstein', 'Guri Melby', 'Arild Hermstad', 'Jens Stoltenberg'];

/** representanter: navn på aktive stortingsrepresentanter. regjering: navn på statsrådene. */
export function lagPaNyhetKlassifiser({ regler, kategoriAv, representanter, regjering = [] }) {
  const politiskNyhet = lagPolitiskFilter(representanter, [...PARTILEDERE, ...regjering]);
  return (a, url) => {
    const k = regelKlassifiser({ tittel: a.t, ekstra: a.i, type: 'nyhet' }, regler, kategoriAv);
    // Bare saker som handler om politikk (sektorordene); de andre fjernes fra de brede mediene
    if (!politiskNyhet(a.t, a.i, a.k, url)) return { kat: k.kategori, tem: ['annet'] };
    // Ingen tema: Kontroll, konstitusjon og valg bare når saken handler om partier, valg, regjering eller Stortinget
    if (k.temaer[0] === 'annet') return rettKategori({ t: a.t, i: a.i, kat: 'politikk' }) === 'kontroll' ? { kat: 'kontroll', tem: ['partier'] } : { kat: null, tem: ['ovrige'] };
    const und = finnUndertemaer({ tittel: a.t, ekstra: a.i }, k.temaer, regler);
    return { kat: k.kategori, tem: k.temaer, und: und.length ? und : undefined, se: k.storEndring || undefined };
  };
}
