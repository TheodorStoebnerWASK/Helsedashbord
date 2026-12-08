// Verv i Stortingets komiteer med datoer, og parti per stortingsperiode, fra Stortingets kodede biografier.
// Brukes til å vise komiteens sammensetning (leder, nestledere, medlemmer) slik den var på en gitt dato.
// Bare komitéverv, parti og fravær for regjeringsverv lagres. Personalia (som fødselsdato) lagres aldri.

const dato = (s) => {
  const m = /\/Date\((-?\d+)/.exec(s || '');
  return m && Number(m[1]) > 0 ? new Date(Number(m[1])).toISOString().slice(0, 10) : undefined;
};

/**
 * @param ider personene som skal ha historikk
 * @param cache tidligere hentet: { [id]: { h, p, v, r } }
 * @param aktive personer som sitter nå (hentes på nytt etter en uke, fordi vervene deres kan endre seg)
 */
export async function hentKomiteHistorikk(ider, cache, { sth, logg, fraPeriode = '2017-2021', aktive = new Set(), maks = 700, parallelt = 6 }) {
  const uke = 7 * 864e5;
  const ko = [...new Set(ider)].filter((id) => !cache[id] || (aktive.has(id) && Date.now() - new Date(cache[id].h).getTime() > uke)).slice(0, maks);
  let ok = 0, feil = 0;
  const komiteNavn = {};
  const arbeider = async () => {
    while (ko.length) {
      const id = ko.shift();
      try {
        const b = await sth(`kodetbiografi?personid=${encodeURIComponent(id)}`);
        const p = {};
        for (const x of b.stortingsperiode_kodet_liste || []) if (x.stortingsperiode_id >= fraPeriode && x.parti_id) p[x.stortingsperiode_id] = x.parti_id;
        const v = (b.stortingsverv_kodet_liste || [])
          .filter((x) => x.stortingsperiode_id >= fraPeriode && (x.komite_type === 'FAG' || x.komite_type === 'KOMI') && x.komite_kode)
          .map((x) => { komiteNavn[x.komite_kode] = x.komite_navn; return { k: x.komite_kode, v: x.verv, f: dato(x.fra_dato), t: dato(x.til_dato), per: x.stortingsperiode_id }; });
        const r = (b.permisjon_kodet_liste || []).filter((x) => x.fravaer_grunn === 'REGJ').map((x) => ({ f: dato(x.fra_dato), t: dato(x.til_dato) }));
        cache[id] = { h: new Date().toISOString(), p, v, ...(r.length ? { r } : {}) };
        ok++;
      } catch (e) {
        feil++;
        if (feil <= 3) logg(`Komitéhistorikk: ${id} feilet (${e.message})`);
      }
    }
  };
  await Promise.all(Array.from({ length: parallelt }, arbeider));
  logg(`Komitéhistorikk: ${ok} personer hentet, ${feil} feilet, ${Object.keys(cache).length} i alt`);
  return komiteNavn;
}

/** Medlemmene i én komité med verv og datoer: [{ p, v, f, t }] sortert etter fra-dato. */
export function komiteVerv(cache, komite) {
  const ut = [];
  for (const [p, c] of Object.entries(cache)) for (const x of c.v || []) if (x.k === komite) ut.push({ p, v: x.v, f: x.f, t: x.t, per: x.per });
  return ut.sort((a, b) => String(a.f).localeCompare(String(b.f)));
}
