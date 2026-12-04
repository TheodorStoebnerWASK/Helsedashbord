'use client';
// Sammendrag: hva skjer i regjeringen og statsforvaltningen nå. Politisk substans (forslag, høringsfrister, utredninger,
// beslutninger, lederskifter og milepæler) foran antall publiseringer. Hvert punkt har en kort, kildebasert begrunnelse.
import { useMemo, type ReactNode } from 'react';
import { useData } from '../../../felles';
import H from '@/config/pa/hendelser.json';
import { FilterRad, useRegFilter, usePubliseringer, vesentlig, grupper, sokTreff, depTreff, depAvRss, datoKort, useFdb, Laster, Kilde, dokNr, type Pub } from './felles';
import { useHoringer } from './Horinger';

const dager = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

function Kort({ tittel, lenke, lenkeTekst = 'Se alle', children, tom }: { tittel: string; lenke?: string; lenkeTekst?: string; children: ReactNode; tom: boolean }) {
  return (
    <section className="reg-kort">
      <header><h3>{tittel}</h3>{lenke && <a className="lenkeknapp liten" href={lenke}>{lenkeTekst} ›</a>}</header>
      {tom ? <p className="dempet liten-tekst">Ingenting i perioden med disse filtrene.</p> : children}
    </section>
  );
}
function Punkt({ p, grunn, meta }: { p: { tittel: string; url: string; dato: string; dep?: number }; grunn?: string; meta?: string }) {
  return (
    <li>
      <span className="dempet liten-tekst">{[meta || datoKort(p.dato), depAvRss(p.dep)?.kort].filter(Boolean).join(' · ')}</span>
      <a href={p.url} target={p.url.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{p.tittel}</a>
      {grunn && <span className="reg-grunn">{grunn}</span>}
    </li>
  );
}

export function RegSammendrag() {
  const { data } = useData();
  const fl = useRegFilter('rsammendrag');
  const { f } = fl;
  const { liste, laster, feil } = usePubliseringer();
  const { horinger } = useHoringer();
  const { d: fdb } = useFdb();
  const treff = (p: Pub) => depTreff(f, p.dep) && (!f.omrade || p.kategori === f.omrade) && sokTreff(`${p.tittel} ${p.beskrivelse || ''}`, f.sok);
  const siste = useMemo(() => liste.filter((p) => p.dato >= dager(90) && treff(p)), [liste, f]); // eslint-disable-line react-hooks/exhaustive-deps

  const vesentlige = useMemo(() => grupper(siste.filter((p) => p.dato >= dager(30))).map((g) => ({ g, v: vesentlig(g.hoved) || g.andre.map(vesentlig).find(Boolean) })).filter((x) => x.v).slice(0, 7), [siste]);
  const frister = horinger.filter((h) => h.status === 'apen' && treff(h.p)).sort((a, b) => a.frist!.localeCompare(b.frist!)).slice(0, 7);
  const nyeHoringer = horinger.filter((h) => h.status === 'ny' && treff(h.p)).length;
  const utredninger = grupper(siste.filter((p) => ['NOU', 'Strategi/plan', 'Stortingsmelding'].includes(p.type))).slice(0, 7);
  const utvalg = grupper(siste.filter((p) => p.nyhet && /\b(utvalg|ekspertgrupp|ekspertutval|granskingskommisjon)/i.test(p.tittel))).slice(0, 5);
  const regelverk = grupper(siste.filter((p) => p.dato >= dager(60) && ((p.type === 'Proposisjon' && /\b\d+\s*(L|LS)\s*\(/.test(p.tittel)) || (p.type === 'Høring' && /(lov|lova|loven|forskrift)/i.test(p.tittel)) || p.type === 'Forskrift'))).slice(0, 7);
  // Stortingets vedtak i saker regjeringen har lagt fram
  const vedtak = useMemo(() => data.elementer.filter((e) => e.type === 'sak' && /behandlet|vedtatt/i.test(e.status || '') && /^(Prop\.|Meld\. St\.)/.test(e.henvisning || '') && (e.dato || '') >= dager(45) && (!f.omrade || e.kategori === f.omrade) && sokTreff(`${e.tittel} ${e.henvisning}`, f.sok))
    .sort((a, b) => String(b.dato).localeCompare(String(a.dato))).slice(0, 6), [data.elementer, f]);
  // Administrative endringer i Forvaltningsdatabasen siste år, og endringer i regjeringen
  const admin = useMemo(() => Object.values(fdb?.enheter || {}).flatMap((x) => x.endringer.filter((e) => e.dato >= dager(400).slice(0, 10)).map((e) => ({ ...e, n: x.n, orgnr: x.orgnr[0] })))
    .sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 5), [fdb]);
  const regjEndring = H.hendelser.filter((h) => h.type === 'regjering').slice(-2).reverse();
  // Kommende milepæler: Stortingets behandling av regjeringens forslag (frist for innstilling og debatt i salen)
  const milepaeler = useMemo(() => {
    const idag = new Date().toISOString().slice(0, 10);
    const ut: { dato: string; tekst: string; url: string; hva: string }[] = [];
    for (const e of data.elementer) if (e.type === 'sak' && /^(Prop\.|Meld\. St\.)/.test(e.henvisning || '') && e.frister?.avgivelsesfrist && e.frister.avgivelsesfrist >= idag && (!f.omrade || e.kategori === f.omrade)) ut.push({ dato: e.frister.avgivelsesfrist, tekst: `${e.henvisning}: ${e.tittel}`, url: `#stortinget/saker/${e.id}`, hva: 'Komiteen avgir innstilling' });
    for (const s of data.kalender?.salen || []) if (s.dato >= idag && /^(Prop\.|Meld\. St\.)/.test(s.henvisning || '')) ut.push({ dato: s.dato, tekst: `${s.henvisning}: ${s.tekst}`, url: s.sakId ? `#stortinget/saker/sak-${s.sakId}` : '#oversikt/kalender', hva: 'Debatt i Stortinget' });
    // Ett punkt per dokument og hendelse (statsbudsjettet har én innstilling per komité)
    const sett = new Set<string>();
    return ut.sort((a, b) => a.dato.localeCompare(b.dato)).filter((m) => { const k = `${dokNr(m.tekst)[0] || m.tekst}|${m.hva}`; if (sett.has(k)) return false; sett.add(k); return true; }).slice(0, 7);
  }, [data, f.omrade]);

  return (
    <>
      <FilterRad fl={fl} felt={['sok', 'dep', 'omrade']} sokTekst="Avgrens sammendraget, for eksempel «sykehus» eller «skatt»" />
      <Laster laster={laster} feil={feil} tekst="Henter regjeringens publiseringer …" />
      {!laster && (
        <div className="reg-sammendrag">
          <Kort tittel="Vesentlige forslag og endringer siste 30 dager" lenke="#regjering/rpubliseringer" tom={!vesentlige.length}>
            <ul className="reg-punkter">{vesentlige.map(({ g, v }) => <Punkt key={g.hoved.id} p={{ tittel: g.hoved.tittel, url: g.hoved.url, dato: g.hoved.dato, dep: g.hoved.dep }} grunn={v!.grunn} />)}</ul>
          </Kort>
          <Kort tittel="Kommende høringsfrister" lenke="#regjering/rhoringer" tom={!frister.length && !nyeHoringer}>
            <ul className="reg-punkter">{frister.map((h) => <Punkt key={h.p.id} p={h.p} meta={`Frist ${datoKort(h.frist!)}`} />)}</ul>
            {nyeHoringer > 0 && <p className="dempet liten-tekst">I tillegg {nyeHoringer} høringer sendt de siste tre månedene der fristen ikke står i kilden. <a href="#regjering/rhoringer">Se høringene</a>.</p>}
          </Kort>
          <Kort tittel="Nye lov- og forskriftsforslag" lenke="#regjering/rhoringer" tom={!regelverk.length}>
            <ul className="reg-punkter">{regelverk.map((g) => <Punkt key={g.hoved.id} p={g.hoved} grunn={vesentlig(g.hoved)?.grunn} />)}</ul>
          </Kort>
          <Kort tittel="NOU-er, meldinger, strategier og handlingsplaner" lenke="#regjering/rutredninger" tom={!utredninger.length}>
            <ul className="reg-punkter">{utredninger.map((g) => <Punkt key={g.hoved.id} p={g.hoved} grunn={dokNr(g.hoved.tittel)[0] || (g.hoved.type === 'Strategi/plan' ? 'Strategi eller plan' : g.hoved.type)} />)}</ul>
          </Kort>
          <Kort tittel="Offentlige utvalg og ekspertgrupper" lenke="#regjering/rutredninger" tom={!utvalg.length}>
            <ul className="reg-punkter">{utvalg.map((g) => <Punkt key={g.hoved.id} p={g.hoved} />)}</ul>
            <p className="dempet liten-tekst">Nyheter om nye og leverte utvalg de siste tre månedene. Mandat og frist står på utvalgets side.</p>
          </Kort>
          <Kort tittel="Stortingets vedtak i regjeringens saker" lenke="#stortinget/saker" lenkeTekst="Stortinget" tom={!vedtak.length}>
            <ul className="reg-punkter">{vedtak.map((e) => <Punkt key={e.id} p={{ tittel: `${e.henvisning}: ${e.tittel}`, url: `#stortinget/saker/${e.id}`, dato: e.dato || '' }} meta={`${e.status} ${datoKort(e.dato)}`} />)}</ul>
          </Kort>
          <Kort tittel="Kommende milepæler" lenke="#oversikt/kalender" lenkeTekst="Kalender" tom={!milepaeler.length}>
            <ul className="reg-punkter">{milepaeler.map((m, i) => <Punkt key={i} p={{ tittel: m.tekst, url: m.url, dato: m.dato }} meta={`${datoKort(m.dato)}: ${m.hva}`} />)}</ul>
            <p className="dempet liten-tekst">Fra Stortingets saksbehandling av regjeringens proposisjoner og meldinger. Budsjettåret står under <a href="#okonomi/bprosess">Økonomi</a>.</p>
          </Kort>
          <Kort tittel="Endringer i ledelse og organisering" lenke="#regjering/rledelse" lenkeTekst="Politisk ledelse" tom={!admin.length && !regjEndring.length}>
            <ul className="reg-punkter">
              {regjEndring.map((h) => <Punkt key={h.dato} p={{ tittel: h.tekst, url: '#regjering/rledelse', dato: h.dato }} />)}
              {admin.map((a, i) => <Punkt key={i} p={{ tittel: `${a.n}: ${a.type.toLowerCase()}`, url: a.orgnr ? `#regjering/rforvaltning/${a.orgnr}` : '#regjering/rforvaltning', dato: a.dato }} grunn={a.tekst ? `${a.tekst.slice(0, 160)}${a.tekst.length > 160 ? ' …' : ''}` : undefined} />)}
            </ul>
            {!fdb?.oppdatert && <p className="dempet liten-tekst">Organisatoriske endringer i etatene hentes fra Forvaltningsdatabasen ved neste ukentlige oppdatering.</p>}
          </Kort>
        </div>
      )}
      <Kilde kilde="regjeringen.no (RSS), Stortingets åpne data og Forvaltningsdatabasen (Sikt)" oppdatert={data.meta.oppdatert} merknad="«Vesentlig» settes ut fra dokumenttypen og innholdet, ikke antall publiseringer. Les originaldokumentene før du konkluderer." />
    </>
  );
}
