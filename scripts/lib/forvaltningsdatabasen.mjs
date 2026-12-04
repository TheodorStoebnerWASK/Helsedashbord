// Forvaltningsdatabasen (Sikt, åpne API-endepunkter uten innlogging): offisiell organisering av staten.
// Per departement: organisasjonskartet (avdelinger og seksjoner i departementet, underliggende virksomheter med
// tilknytningsform). Per underliggende virksomhet: tilknytningsform, COFOG-område, etableringsår, organisasjonsnummer,
// tildelingsbrev (lenker til PDF) og de siste dokumenterte endringene (sammenslåinger, omorganiseringer).
// Massenedlasting (enheterkomplett) krever token fra Sikt og brukes ikke.
const B = 'https://forvaltningsdatabasen-api.sikt.no/api/v1';
const UA = { 'User-Agent': 'WA-PublicAffairs-dashbord (datainnhenting)', Accept: 'application/json' };

async function hent(sti) {
  for (let forsok = 0; forsok < 3; forsok++) {
    try {
      const r = await fetch(B + sti, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (r.ok) return r.json();
      if (r.status === 404) return null;
    } catch { /* prøv igjen */ }
    await new Promise((x) => setTimeout(x, 1500 * (forsok + 1)));
  }
  return null;
}

async function iParallell(liste, n, f) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < liste.length) { const x = liste[i++]; await f(x); } }));
}

// Treet fra /hierarki: behold bare departementets egen gren, med navn, id og tilknytningsform
function gren(node, maksDybde, dybde = 0) {
  const ut = { id: node.id, n: node.name, tf: node.tilknytningsform };
  if (node.children?.length && dybde < maksDybde) ut.c = node.children.map((c) => gren(c, maksDybde, dybde + 1));
  return ut;
}
function finnGjeldende(node) {
  if (node.currentUnit) return node;
  for (const c of node.children || []) { const f = finnGjeldende(c); if (f) return f; }
  return null;
}

/**
 * departementer: [{ navn, orgnr }] fra config/pa/etater.json. tidligere: forrige resultat (id-oppslag gjenbrukes).
 */
export async function hentForvaltningsdatabasen({ departementer, tidligere = {}, logg = console.log }) {
  const koder = await hent('/enheter/koder');
  const tfNavn = Object.fromEntries((koder?.tilknytningsformer || []).map((k) => [k.kode, k.tekst]));
  const ut = { oppdatert: new Date().toISOString(), kilde: 'Forvaltningsdatabasen (Sikt), forvaltningsdatabasen-api.sikt.no', koder: tfNavn, departementer: {}, enheter: {} };
  for (const d of departementer) {
    if (!d.orgnr) continue;
    let id = tidligere.departementer?.[d.orgnr]?.id;
    if (!id) {
      const navn = d.navn.replace(/\s*\(.*\)\s*/, '').trim();
      const treff = (await hent(`/enheter?q=${encodeURIComponent(navn)}`)) || [];
      for (const t of treff.filter((x) => x.active !== false && x.affiliationType === 10).slice(0, 4)) {
        const e = await hent(`/enheter/${t.id}`);
        if (e?.organizationNumbers?.map(String).includes(d.orgnr)) { id = t.id; break; }
      }
    }
    if (!id) { logg(`Forvaltningsdatabasen: fant ikke ${d.navn}`); continue; }
    const [info, h] = await Promise.all([hent(`/enheter/${id}`), hent(`/enheter/${id}/hierarki`)]);
    const g = h?.root && finnGjeldende(h.root);
    ut.departementer[d.orgnr] = {
      id, navn: info?.name, kort: info?.shortName, etablert: info?.established, forlopere: (info?.creationRelations || []).map((x) => x.name),
      tre: g ? gren(g, 3) : undefined, tidspunkt: h?.date,
    };
  }
  // Underliggende virksomheter: alle noder i trærne som ikke er en del av departementet selv (tilknytningsform 10)
  const ids = new Set();
  const samle = (n, iDep) => { for (const c of n.c || []) { if (c.tf && c.tf !== 10) ids.add(c.id); samle(c, iDep && c.tf === 10); } };
  for (const d of Object.values(ut.departementer)) if (d.tre) samle(d.tre, true);
  await iParallell([...ids], 4, async (id) => {
    const [e, tb, eh] = await Promise.all([hent(`/enheter/${id}`), hent(`/enheter/${id}/tildelingsbrev`), hent(`/enheter/${id}/endringshistorie`)]);
    if (!e) return;
    ut.enheter[id] = {
      n: e.name, kort: e.shortName !== e.name ? e.shortName : undefined, tf: e.affiliationType, tfFra: e.affiliationTypeFrom, cofog: e.cofogName,
      etablert: e.established, forNavn: e.nameAtFounding !== e.name ? e.nameAtFounding : undefined, orgnr: (e.organizationNumbers || []).map(String), over: e.parentId, overNavn: e.parentName,
      tildelingsbrev: (tb || []).sort((a, b) => b.year - a.year).slice(0, 8).map((x) => ({ aar: x.year, url: x.fileUrl })),
      endringer: (eh || []).sort((a, b) => String(b.tidspunkt).localeCompare(String(a.tidspunkt))).slice(0, 4)
        .map((x) => ({ dato: x.tidspunkt, type: x.endringskodeNavn, tekst: String(x.dok || '').replace(/[_\r]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim().slice(0, 500) || undefined })),
    };
  });
  logg(`Forvaltningsdatabasen: ${Object.keys(ut.departementer).length} departementer, ${Object.keys(ut.enheter).length} underliggende virksomheter`);
  return ut;
}
