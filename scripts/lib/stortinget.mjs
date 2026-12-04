// WA Public Affairs: utfyllende data fra Stortingets åpne data (data.stortinget.no) til Stortinget-fanen.
//  - Biografier for representantene: verv i komiteer og partigrupper, utdanning og yrke, politiske verv og tidligere
//    stortingsperioder. Fødselsdato, fødested og foreldre tas IKKE med.
//  - Historikk: antall spørsmål, saker, representantforslag og høringer per sesjon tilbake til 2009–2010, slik at
//    aktiviteten kan sammenlignes mellom stortingsperioder. Avsluttede sesjoner endres ikke og hentes bare én gang.
//  - Seter per parti i hver stortingsperiode (faste representanter), for tall per representant.

const FORSTE_HIST = '2009-2010';
const PERIODER_HIST = ['2009-2013', '2013-2017', '2017-2021', '2021-2025', '2025-2029'];
const DOKGRUPPE = { 1: 'Proposisjon', 2: 'Melding', 4: 'Representantforslag', 5: 'Grunnlovsforslag', 6: 'Riksrevisjon/kontroll', 7: 'Innstilling', 8: 'Innberetning' };
const SP = [['skriftligesporsmal', 'skriftlig'], ['sporretimesporsmal', 'muntlig'], ['interpellasjoner', 'interpellasjon']];

const dato = (s) => {
  const m = /\/Date\((-?\d+)/.exec(s || '');
  return m && Number(m[1]) > 0 ? new Date(Number(m[1])).toISOString() : null;
};
const aar = (x) => (x == null || x < 0 ? undefined : x);
const fjernTomme = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));

/** Biografien til én representant, uten sensitive personopplysninger. */
function biografi(o) {
  const uy = o.utdanning_yrke_kodet_liste || [];
  const liste = (type) => uy.filter((x) => String(x.type) === type).map((x) => fjernTomme({ n: String(x.navn || '').trim(), fra: aar(x.fra_aar), til: aar(x.til_aar) })).filter((x) => x.n);
  return fjernTomme({
    ansiennitet: o.personalia_kodet?.ansiennitet_aar ?? undefined,
    utdanning: liste('10'),
    yrke: liste('20'),
    // Stortingsverv: komiteer, partigruppe (gruppestyret), presidentskap, delegasjoner og regjeringsverv
    sverv: (o.stortingsverv_kodet_liste || []).map((v) => fjernTomme({
      k: v.komite_kode, n: v.komite_navn, t: v.komite_type, v: v.verv, per: v.stortingsperiode_id || undefined,
    })),
    // Politiske verv i partiet og offentlige/organisasjonsverv
    verv: (o.verv_kodet_liste || []).map((v) => fjernTomme({ type: v.type, v: v.verv || undefined, org: String(v.organisasjon || '').trim(), fra: aar(v.fra_aar), til: aar(v.til_aar) })).filter((v) => v.org),
    perioder: (o.stortingsperiode_kodet_liste || []).map((p) => fjernTomme({ per: p.stortingsperiode_id, fylke: p.fylke, parti: p.parti_id, verv: p.verv })),
  });
}

/** Tall for én sesjon. katFor gir dashbordets politikkområde ut fra komiteen eller statsråden. */
async function sesjonTall(sesjon, { sth, katFor }) {
  const t = { sp: {}, spParti: {}, spKat: {}, svar: [0, 0], ubesvart: 0, saker: 0, behandlet: 0, sakKomite: {}, sakKat: {}, sakDok: {}, rfParti: {}, rf: 0, horinger: 0, horKomite: {}, horKat: {} };
  for (const [sti, type] of SP) {
    const liste = (await sth(`${sti}?sesjonid=${sesjon}&status=alle`)).sporsmal_liste || [];
    t.sp[type] = liste.length;
    for (const q of liste) {
      const p = q.sporsmal_fra?.parti?.id || 'ukjent';
      t.spParti[p] ??= {}; t.spParti[p][type] = (t.spParti[p][type] || 0) + 1;
      const k = katFor({ til: q.sporsmal_til_minister_tittel }) || 'politikk';
      t.spKat[k] = (t.spKat[k] || 0) + 1;
      if (type === 'skriftlig') {
        const a = dato(q.datert_dato) || dato(q.sendt_dato); const b = dato(q.besvart_dato);
        if (a && b) { const d = (new Date(b) - new Date(a)) / 864e5; if (d >= 0 && d < 200) { t.svar[0] += d; t.svar[1]++; } }
        else if (!b) t.ubesvart++;
      }
    }
  }
  const saker = (await sth(`saker?sesjonid=${sesjon}`)).saker_liste || [];
  t.saker = saker.length;
  for (const s of saker) {
    if (s.status === 1) t.behandlet++;
    const kom = s.komite?.id || 'ingen';
    t.sakKomite[kom] = (t.sakKomite[kom] || 0) + 1;
    const k = katFor({ komite: s.komite?.id }) || 'politikk';
    t.sakKat[k] = (t.sakKat[k] || 0) + 1;
    const dok = DOKGRUPPE[s.dokumentgruppe] || 'Annet';
    t.sakDok[dok] = (t.sakDok[dok] || 0) + 1;
    if (dok === 'Representantforslag') {
      t.rf++;
      for (const p of new Set((s.forslagstiller_liste || []).map((x) => x.parti?.id).filter(Boolean))) t.rfParti[p] = (t.rfParti[p] || 0) + 1;
    }
  }
  const hor = (await sth(`horinger?sesjonid=${sesjon}`)).horinger_liste || [];
  t.horinger = hor.length;
  for (const h of hor) {
    const kom = h.komite?.id || 'ingen';
    t.horKomite[kom] = (t.horKomite[kom] || 0) + 1;
    const k = katFor({ komite: h.komite?.id }) || 'politikk';
    t.horKat[k] = (t.horKat[k] || 0) + 1;
  }
  t.svar = t.svar[1] ? Math.round((t.svar[0] / t.svar[1]) * 10) / 10 : null;
  return t;
}

export async function hentStortinget({ sth, logg, personer, alleSesjoner, innevaerende, katFor, gammel = {}, ekstra = [] }) {
  const ut = { oppdatert: new Date().toISOString(), bio: { ...(gammel.bio || {}) }, historikk: { ...(gammel.historikk || {}) }, seter: { ...(gammel.seter || {}) }, feil: [] };

  // Biografier: nye representanter hentes med en gang, de andre fornyes etter 14 dager
  // ekstra: statsrådene (Stortingets person-id), som ofte har permisjon og ikke er blant de aktive representantene
  const ids = [...new Set([...Object.entries(personer).filter(([, p]) => p.aktiv || !p.vara).map(([id]) => id), ...ekstra])];
  let n = 0;
  for (const id of ids) {
    const g = ut.bio[id];
    if (g?.hentet && Date.now() - new Date(g.hentet).getTime() < 14 * 864e5) continue;
    try { ut.bio[id] = { ...biografi(await sth(`kodetbiografi?personid=${encodeURIComponent(id)}`)), hentet: new Date().toISOString() }; n++; }
    catch (e) { ut.feil.push(`biografi ${id}: ${e.message.slice(0, 80)}`); }
  }
  for (const id of Object.keys(ut.bio)) if (!personer[id] && !ekstra.includes(id)) delete ut.bio[id];
  logg(`Stortinget: ${n} biografier hentet, ${Object.keys(ut.bio).length} totalt`);

  // Seter per parti i hver stortingsperiode (faste representanter)
  for (const per of PERIODER_HIST) {
    if (ut.seter[per] && per !== PERIODER_HIST[PERIODER_HIST.length - 1]) continue;
    try {
      const liste = (await sth(`representanter?stortingsperiodeid=${per}`)).representanter_liste || [];
      const m = {};
      for (const p of liste) if (!p.vara_representant && p.parti?.id) m[p.parti.id] = (m[p.parti.id] || 0) + 1;
      ut.seter[per] = m;
    } catch (e) { ut.feil.push(`seter ${per}: ${e.message.slice(0, 80)}`); }
  }

  // Historikk per sesjon. Avsluttede sesjoner hentes én gang, de to siste på nytt hver gang.
  const hist = alleSesjoner.filter((s) => s >= FORSTE_HIST && s <= innevaerende).sort();
  for (const s of hist) {
    const ferdig = s < innevaerende && hist.indexOf(s) < hist.length - 2;
    if (ut.historikk[s] && ferdig) continue;
    try { ut.historikk[s] = { ...(await sesjonTall(s, { sth, katFor })), komplett: s < innevaerende }; }
    catch (e) { ut.feil.push(`historikk ${s}: ${e.message.slice(0, 80)}`); }
  }
  logg(`Stortinget: historikk for ${Object.keys(ut.historikk).length} sesjoner${ut.feil.length ? `, ${ut.feil.length} feil` : ''}`);
  return ut;
}
