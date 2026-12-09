'use client';
// Regjeringen › Sammendrag: politiske prioriteringer, regulatoriske endringer og kommende beslutninger.
// Nøkkeltall åpner riktig underfane med filter. Status og faser bygger bare på dokumenterte steg i kildene.
import { useMemo } from 'react';
import { useData, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { FilterRad, useRegFilter, usePubliseringer, vesentlig, grupper, sokTreff, depTreff, depAvRss, datoKort, Laster, Kilde, dokNr, forsteSetning, forhandsvelg, DEPER, type Pub } from './felles';
import { useHoringer, dagerTil } from './Horinger';
import { useProsess, prosessStatus, faserFor, MiniTidslinje, useUtvalg } from './Utredninger';
import { dekning } from './Publiseringer';
import { paGaTil } from '../oversikt/felles';

const siden = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
const LOVFORSLAG = (p: Pub) => p.type === 'Proposisjon' && /\b\d+\s*LS?\s*\(/.test(p.tittel);
const FORSKRIFTSFORSLAG = (p: Pub) => p.type === 'Høring' && /forskrift/i.test(p.tittel);
const LOVHORING = (p: Pub) => p.type === 'Høring' && /\blov(a|en|er|ene)?\b|lovendring|endringer i .*loven|-loven\b|loven\b/i.test(p.tittel);
const UTREDNING = (p: Pub) => p.type === 'NOU' || p.type === 'Strategi/plan' || p.type === 'Stortingsmelding';
// Prioritet i «Siste politiske utvikling»: regelverk foran finansiering, utredning og strategi, og andre tiltak
const PRIORITET: [RegExp, number][] = [[/^Lovforslag|^Forskrift|^EU\/EØS|^Regelendring/, 0], [/^Budsjett|^Finansiering/, 1], [/^Utredning|^Melding|^Strategi|^Handlingsplan|^Proposisjon/, 2]];
const prioritet = (grunn: string) => PRIORITET.find(([rx]) => rx.test(grunn))?.[1] ?? 3;
const dato = (s?: string) => (s ? new Date(s).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : '');
const til = (side: string, filter: Record<string, string>) => { forhandsvelg(side, filter); location.hash = `regjering/${side}`; window.scrollTo({ top: 0 }); };

export function RegSammendrag() {
  const { data, katNavn, katFarge } = useData();
  const fl = useRegFilter('rsammendrag');
  const { f } = fl;
  const { liste, laster, feil } = usePubliseringer();
  const { horinger } = useHoringer();
  const prosess = useProsess();
  const utvalg = useUtvalg();
  const treff = (p: Pub) => depTreff(f, p.dep) && (!f.omrade || p.kategori === f.omrade) && sokTreff(`${p.tittel} ${p.beskrivelse || ''}`, f.sok);
  const utvalgt = useMemo(() => liste.filter(treff), [liste, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const etter = (n: number) => utvalgt.filter((p) => p.dato >= siden(n));

  // ---------- Nøkkeltall ----------
  const ves30 = useMemo(() => grupper(etter(30)).filter((g) => vesentlig(g.hoved) || g.andre.some((x) => vesentlig(x))), [utvalgt]); // eslint-disable-line react-hooks/exhaustive-deps
  const regelverk90 = useMemo(() => grupper(etter(90).filter((p) => LOVFORSLAG(p) || FORSKRIFTSFORSLAG(p) || LOVHORING(p))), [utvalgt]); // eslint-disable-line react-hooks/exhaustive-deps
  const hor = useMemo(() => horinger.filter((h) => treff(h.p)), [horinger, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const apne = hor.filter((h) => h.status === 'apen').sort((a, b) => a.frist!.localeCompare(b.frist!));
  const utenFrist = hor.filter((h) => h.status === 'ukjent' && h.p.dato >= siden(91)).length;
  const pagaende = utvalg.filter((u) => u.status === 'pagar' && (u.oppnevnt?.dato || '') >= siden(3 * 365) && depTreff(f, u.dep) && sokTreff(u.navn, f.sok));
  const utredninger90 = useMemo(() => grupper(etter(90).filter(UTREDNING)), [utvalgt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Siste politiske utvikling: 6 vesentlige saker, regelverk først innenfor siste 14 dager ----------
  const siste = useMemo(() => grupper(etter(45))
    .map((g) => { const p = [g.hoved, ...g.andre].find((x) => vesentlig(x)) || g.hoved; return { g, p, v: vesentlig(p) }; })
    .filter((x) => x.v)
    .sort((a, b) => {
      const nyA = a.p.dato >= siden(14), nyB = b.p.dato >= siden(14);
      return Number(nyB) - Number(nyA) || prioritet(a.v!.grunn) - prioritet(b.v!.grunn) || b.p.dato.localeCompare(a.p.dato);
    }).slice(0, 6), [utvalgt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Kommende frister: kjente høringsfrister og Stortingets behandling av regjeringens forslag ----------
  const frister = useMemo(() => {
    const idag = new Date().toISOString().slice(0, 10);
    const ut: { dato: string; hva: string; tekst: string; url: string; dep?: number; intern?: boolean }[] = apne.map((h) => ({ dato: h.frist!, hva: 'Høringsfrist', tekst: h.p.tittel, url: h.p.url, dep: h.p.dep }));
    for (const e of data.elementer) if (e.type === 'sak' && /^(Prop\.|Meld\. St\.)/.test(e.henvisning || '') && e.frister?.avgivelsesfrist && e.frister.avgivelsesfrist >= idag && (!f.omrade || e.kategori === f.omrade) && sokTreff(`${e.tittel} ${e.henvisning}`, f.sok)) ut.push({ dato: e.frister.avgivelsesfrist, hva: 'Innstilling fra komiteen', tekst: `${e.henvisning}: ${e.tittel}`, url: `#stortinget/saker/${e.id}`, intern: true });
    for (const s of data.kalender?.salen || []) if (s.dato >= idag && /^(Prop\.|Meld\. St\.)/.test(s.henvisning || '') && sokTreff(`${s.tekst} ${s.henvisning}`, f.sok)) ut.push({ dato: s.dato, hva: 'Behandles i Stortinget', tekst: `${s.henvisning}: ${s.tekst}`, url: s.sakId ? `#stortinget/saker/sak-${s.sakId}` : '#oversikt/kalender', intern: true });
    const sett = new Set<string>();
    return ut.sort((a, b) => a.dato.localeCompare(b.dato)).filter((m) => { const k = `${dokNr(m.tekst)[0] || m.tekst}|${m.hva}`; if (sett.has(k)) return false; sett.add(k); return true; }).slice(0, 8);
  }, [apne, data, f]);

  // ---------- Politikk under utvikling: dokumenter med dokumenterte steg eller kjent neste milepæl ----------
  const prosesser = useMemo(() => {
    const idag = new Date().toISOString().slice(0, 10);
    const brukt = new Set<string>();
    const kandidater = grupper(utvalgt.filter((p) => p.dato >= siden(540) && (p.type === 'NOU' || p.type === 'Stortingsmelding' || LOVHORING(p) || FORSKRIFTSFORSLAG(p) || LOVFORSLAG(p))));
    const rader = kandidater.map(({ hoved: p }) => {
      const steg = prosess(p);
      const st = prosessStatus(p, steg);
      const sisteSteg = [...steg].reverse().find((s) => s.dato) || { navn: p.type === 'NOU' ? 'NOU levert' : p.type === 'Høring' ? 'Sendt på høring' : p.type === 'Stortingsmelding' ? 'Melding lagt fram' : 'Lagt fram', dato: p.dato, url: p.url };
      const neste = [
        ...(p.type === 'Høring' ? [{ navn: 'Høringsfrist', frist: horinger.find((h) => h.p.id === p.id)?.frist || null }] : []),
        ...steg.map((s) => ({ navn: s.navn === 'Høring' ? 'Høringsfrist' : 'Innstilling fra komiteen', frist: s.frist })),
      ].filter((s) => s.frist && s.frist >= idag).sort((a, b) => a.frist!.localeCompare(b.frist!))[0];
      return { p, steg, st, sisteSteg, neste, sist: sisteSteg.dato || p.dato };
    }).filter((r) => r.st.klasse !== 'fulgt' || r.steg.some((s) => /^Stortinget:/.test(s.navn)))
      .sort((a, b) => Number(!!b.neste) - Number(!!a.neste) || b.sist.localeCompare(a.sist));
    const ut: typeof rader = [];
    const perType = new Map<string, number>();
    for (const r of rader) {
      // Høyst fire av samme dokumenttype, slik at høringer, NOU-er og meldinger også kommer med
      if ((perType.get(r.p.type) || 0) >= 4) continue;
      if (brukt.has(r.p.url) || r.steg.some((s) => s.url && brukt.has(s.url))) continue;
      brukt.add(r.p.url); r.steg.forEach((s) => s.url && brukt.add(s.url));
      ut.push(r); perType.set(r.p.type, (perType.get(r.p.type) || 0) + 1);
      if (ut.length >= 8) break;
    }
    return ut;
  }, [utvalgt, prosess, horinger]);

  // ---------- Politisk aktivitet ----------
  const depSpec: GrafSpec = useMemo(() => {
    const l = grupper(etter(90)).filter((g) => vesentlig(g.hoved));
    const rader = DEPER.filter((d) => d.rss).map((d) => ({ d, n: l.filter((g) => g.hoved.dep === d.rss).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 12);
    return { id: 'reg-sam-dep', tittel: 'Vesentlige saker per departement', undertittel: 'Siste 90 dager', form: 'liggende', enhet: 'saker', kilde: 'regjeringen.no (RSS)', kategorier: rader.map((x) => x.d.kort), serier: [{ navn: 'Vesentlige saker', farge: '#2F86B8', data: rader.map((x) => x.n) }] };
  }, [utvalgt]); // eslint-disable-line react-hooks/exhaustive-deps
  const dek = useMemo(() => dekning(liste), [liste]);
  const tidSpec: GrafSpec = useMemo(() => {
    const mnd: string[] = [];
    for (let i = 23; i >= 0; i--) { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - i); mnd.push(d.toISOString().slice(0, 7)); }
    const na = new Date().toISOString().slice(0, 7);
    const serie = (navn: string, farge: string, test: (p: Pub) => boolean, typer: string[]) => ({
      navn, farge, data: mnd.map((m) => (typer.every((t) => !dek.perType[t] || dek.perType[t].slice(0, 7) < m) ? grupper(utvalgt.filter((p) => p.dato.startsWith(m) && test(p))).length : null)),
    });
    return {
      id: 'reg-sam-tid', tittel: 'Regelverk, høringer og utredninger over tid', undertittel: 'Per måned, siste 24 måneder', form: 'linje', enhet: 'dokumenter', kilde: 'regjeringen.no (RSS)',
      kategorier: mnd.map((m) => new Date(`${m}-15`).toLocaleDateString('nb-NO', { month: 'short', year: '2-digit' }) + (m === na ? '*' : '')),
      serier: [
        serie('Lovforslag (Prop. L)', '#1F5F8B', LOVFORSLAG, ['Proposisjon']),
        serie('Forskriftsforslag på høring', '#C2410C', FORSKRIFTSFORSLAG, ['Høring']),
        serie('Alle høringer', '#8A877F', (p) => p.type === 'Høring', ['Høring']),
        serie('NOU-er, meldinger og strategier', '#2E8B57', UTREDNING, ['NOU', 'Stortingsmelding', 'Strategi/plan']),
      ],
      merknad: '* Inneværende måned er ikke ferdig. Måneder før vi har komplett historikk for dokumenttypen vises uten verdi.',
    };
  }, [utvalgt, dek]);
  const omrader = useMemo(() => {
    const l = grupper(etter(180)).filter((g) => vesentlig(g.hoved)).map((g) => g.hoved);
    const skille = siden(90);
    return data.taksonomi.kategorier.map((k) => ({ k, na: l.filter((p) => p.kategori === k.id && p.dato >= skille).length, for: l.filter((p) => p.kategori === k.id && p.dato < skille).length }))
      .filter((r) => r.na + r.for >= 3).sort((a, b) => Math.abs(b.na - b.for) - Math.abs(a.na - a.for)).slice(0, 7);
  }, [utvalgt, data.taksonomi.kategorier]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <FilterRad fl={fl} felt={['sok', 'dep', 'omrade']} sokTekst="Avgrens sammendraget, for eksempel «sykehus» eller «skatt»" />
      <Laster laster={laster} feil={feil} tekst="Henter regjeringens publiseringer …" />
      {!laster && (
        <div className="pa-forside">
          <div className="stats kompakt">
            <Stat tall={ves30.length} etikett="vesentlige saker" hint="Siste 30 dager" onClick={() => til('rpubliseringer', { status: 'v', periode: '30d', dep: f.dep, omrade: f.omrade, sok: f.sok })} />
            <Stat tall={regelverk90.length} etikett="nye lov- og forskriftsforslag" hint="Siste 90 dager: Prop. L og høringer om lov eller forskrift" onClick={() => til('rpubliseringer', { status: 'v', periode: '90d', dep: f.dep, omrade: f.omrade, sok: f.sok || 'lov' })} />
            <Stat tall={apne.length} etikett="åpne høringer med kjent frist" hint={utenFrist ? `Pluss ${utenFrist} fra siste 3 mnd. uten oppgitt frist` : 'Frist hentet fra kilden'} onClick={() => { forhandsvelg('rhoringer', { dep: f.dep, omrade: f.omrade, sok: f.sok }); paGaTil('regjering/rhoringer', { vis: 'apne' }); }} />
            <Stat tall={pagaende.length} etikett="pågående offentlige utvalg" hint="Oppnevnt siste 3 år, ingen dokumentert leveranse" onClick={() => { forhandsvelg('rutredninger', { dep: f.dep, sok: f.sok }); paGaTil('regjering/rutredninger', { del: 'utvalg' }); }} />
            <Stat tall={utredninger90.length} etikett="nye utredninger og strategier" hint="Siste 90 dager: NOU-er, meldinger, strategier" onClick={() => { forhandsvelg('rutredninger', { periode: '90d', dep: f.dep, omrade: f.omrade, sok: f.sok }); paGaTil('regjering/rutredninger', { del: 'nou' }); }} />
          </div>

          <div className="pa-to-kolonner">
            <section className="pa-kort">
              <div className="pa-kort-hode">
                <h3 className="pa-kort-tittel">Siste politiske utvikling</h3>
                <button className="lenkeknapp" onClick={() => til('rpubliseringer', { status: 'v', periode: '30d', dep: f.dep, omrade: f.omrade, sok: f.sok })}>Se alle</button>
              </div>
              {siste.length ? (
                <ul className="pa-utvikling">
                  {siste.map(({ p, v }) => (
                    <li key={p.id}>
                      <span className="pa-dato">{dato(p.dato)}</span>
                      <span className="pa-utv-innhold">
                        <span className="pa-utv-meta">
                          <span className="reg-vesentlig">{v!.grunn}</span>
                          <span className="dempet">{depAvRss(p.dep)?.kort}</span>
                        </span>
                        <a href={p.url} target="_blank" rel="noreferrer" className="pa-utv-tittel">{p.tittel}</a>
                        {(v!.nytt || p.beskrivelse) && <span className="reg-ingress">{v!.nytt || forsteSetning(p.beskrivelse, 180)}</span>}
                        {p.kategori && <span className="pa-utv-fot"><span className="merke"><i className="prikk" style={{ background: katFarge(p.kategori) }} />{katNavn(p.kategori)}</span></span>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="tomt">Ingen vesentlige saker siste 45 dager med disse filtrene.</p>}
            </section>
            <section className="pa-kort">
              <div className="pa-kort-hode">
                <h3 className="pa-kort-tittel">Kommende frister</h3>
                <a className="lenkeknapp" href="#regjering/rhoringer">Høringer</a>
              </div>
              {frister.length ? (
                <ul className="pa-utvikling">
                  {frister.map((m, i) => {
                    const d = dagerTil(m.dato);
                    return (
                      <li key={i}>
                        <span className={`pa-dato${d <= 7 ? ' snart' : ''}`}>{dato(m.dato)}</span>
                        <span className="pa-utv-innhold">
                          <span className="pa-utv-meta"><span className="eyebrow">{m.hva}</span><span className="dempet">{d <= 0 ? 'i dag' : `om ${d} d`}{m.dep ? ` · ${depAvRss(m.dep)?.kort}` : ''}</span></span>
                          <a href={m.url} target={m.intern ? undefined : '_blank'} rel="noreferrer" className="pa-utv-tittel">{m.tekst}</a>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="tomt">Ingen kjente frister med disse filtrene.</p>}
              <p className="dempet liten-tekst">Høringsfristen står sjelden i regjeringens RSS, og høringssidene kan ikke hentes automatisk. {utenFrist > 0 && <>{utenFrist} nye høringer mangler derfor frist; <a href="#regjering/rhoringer">se dem under Høringer</a>.</>}</p>
            </section>
          </div>

          <section className="pa-kort">
            <div className="pa-kort-hode">
              <h3 className="pa-kort-tittel">Politikk under utvikling</h3>
              <a className="lenkeknapp" href="#regjering/rutredninger">Utredninger og strategier</a>
            </div>
            <p className="dempet liten-tekst">Lovforslag, høringer om regelverk, NOU-er og meldinger fra de siste 18 månedene. Fasene viser bare det som er dokumentert; hule punkter betyr ikke at steget kommer.</p>
            {prosesser.length ? (
              <div className="tabell-ramme">
                <table className="tabell kompakt reg-dok">
                  <thead><tr><th>Tema</th><th>Departement</th><th>Siste dokumenterte utvikling</th><th>Fase</th><th>Neste kjente milepæl</th><th>Forløp</th></tr></thead>
                  <tbody>
                    {prosesser.map(({ p, steg, st, sisteSteg, neste }) => (
                      <tr key={p.id}>
                        <td><a href={p.url} target="_blank" rel="noreferrer">{p.tittel}</a>{p.kategori && <span className="dempet liten-tekst"> · {katNavn(p.kategori)}</span>}</td>
                        <td className="nowrap">{depAvRss(p.dep)?.kort || ''}</td>
                        <td>{sisteSteg.navn} <span className="dempet nowrap">{datoKort(sisteSteg.dato)}</span></td>
                        <td><span className={`reg-pstatus reg-pstatus-${st.klasse}`}>{p.type === 'Høring' && st.klasse === 'levert' ? 'Sendt på høring' : st.status}</span></td>
                        <td>{neste ? <>{neste.navn} <span className="nowrap">{datoKort(neste.frist!)}</span></> : <span className="dempet">Ikke kjent</span>}</td>
                        <td><MiniTidslinje faser={faserFor(p, steg)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="tomt">Ingen prosesser med disse filtrene.</p>}
          </section>

          <h2 className="pa-del-tittel">Politisk aktivitet</h2>
          <div className="pa-to-kolonner">
            <Graf spec={depSpec} />
            <section className="pa-kort">
              <h3 className="pa-kort-tittel">Politikkområder med størst endring</h3>
              <p className="dempet liten-tekst">Vesentlige saker siste 90 dager mot de 90 dagene før.</p>
              {omrader.length ? (
                <table className="tabell kompakt">
                  <thead><tr><th>Politikkområde</th><th className="tall">Siste 90 d</th><th className="tall">90 d før</th><th className="tall">Endring</th></tr></thead>
                  <tbody>{omrader.map((r) => (
                    <tr key={r.k.id} className="klikkbar" onClick={() => til('rpubliseringer', { status: 'v', periode: '90d', omrade: r.k.id, dep: f.dep, sok: '' })}>
                      <td><i className="prikk" style={{ background: katFarge(r.k.id) }} /> {katNavn(r.k.id)}</td><td className="tall">{r.na}</td><td className="tall">{r.for}</td>
                      <td className="tall">{r.na - r.for > 0 ? '+' : ''}{r.na - r.for}</td>
                    </tr>
                  ))}</tbody>
                </table>
              ) : <p className="tomt">For få vesentlige saker til å sammenligne.</p>}
            </section>
          </div>
          <Graf spec={tidSpec} />
        </div>
      )}
      <Kilde kilde="regjeringen.no (RSS) og Stortingets åpne data" oppdatert={data.meta.oppdatert} merknad="«Vesentlig» settes ut fra dokumenttypen og innholdet, ikke antall publiseringer. Fase og oppfølging bygger på dokumenterte henvisninger mellom dokumentene. Les originaldokumentene før du konkluderer." />
    </>
  );
}
