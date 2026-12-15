// WA Public Affairs: stortingssaker uten komité (nylig varslet) får ofte «Partier, valg og regjering» fordi tittelen
// ikke treffer nøkkelordene. Når regjeringen har lagt fram samme proposisjon eller melding, brukes regjeringens
// politikkområde, slik at samme prosess har samme område på Stortinget og i regjeringen.
const ref = (t = '') => {
  const m = String(t).replace(/[‐-―]/g, '-').match(/^(Prop\.\s*\d+\s*[A-Z]{1,2}|Meld\.\s*St\.\s*\d+)\s*\((\d{4})-(\d{4})\)/);
  return m ? `${m[1].replace(/\s+/g, ' ')} (${m[2]}-${m[3]})` : null;
};
/** Endrer elementene på stedet. Returnerer antall som ble rettet. */
export function rettProsessKategori(elementer) {
  const reg = new Map();
  for (const e of elementer) if (e.type === 'regjering' && e.kategori && e.kategori !== 'politikk' && e.kategori !== 'kontroll') { const r = ref(e.tittel); if (r && !reg.has(r)) reg.set(r, e); }
  let n = 0;
  for (const e of elementer) {
    if (e.type !== 'sak' || !(e.kategori === 'politikk' || (e.kategori === 'kontroll' && !e.komite))) continue;
    const r = ref(e.henvisning); const k = r && reg.get(r);
    if (!k) continue;
    e.kategori = k.kategori; e.temaer = k.temaer?.length ? [...k.temaer] : e.temaer; n++;
  }
  return n;
}
