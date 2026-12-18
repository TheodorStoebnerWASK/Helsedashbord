// Felles kø for alle kall til SSB (data.ssb.no). SSB tillater omtrent 30 forespørsler i minuttet per adresse,
// og flere moduler (nøkkeltall, økonomi, velgere, PA) henter derfra, dels samtidig. Importeres først i skriptene
// som henter fra SSB. Kø og ventetid gjelder bare SSB. Andre kall går rett gjennom.
const MELLOMROM = 2100;
const VENT_429 = 65000;
const original = globalThis.fetch;
let neste = 0;

async function iKo() {
  const na = Date.now();
  const start = Math.max(na, neste);
  neste = start + MELLOMROM;
  if (start > na) await new Promise((r) => setTimeout(r, start - na));
}

globalThis.fetch = async function ssbFetch(input, init) {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url || '';
  if (!url.includes('data.ssb.no')) return original(input, init);
  for (let forsok = 0; ; forsok++) {
    await iKo();
    const r = await original(input, init);
    if (r.status !== 429 || forsok === 2) return r;
    // For mange forespørsler: vent til minuttet er omme før neste forsøk, og hold resten av køen tilbake så lenge
    const vent = (Number(r.headers.get('retry-after')) || 0) * 1000 || VENT_429;
    neste = Math.max(neste, Date.now() + vent);
  }
};
