'use client';
// WA Public Affairs: alle Stortingets fagkomiteer. Oversikt med medlemmer, saker, høringer og spørsmål på komiteens
// område (spørsmål har ingen komité, så de følger statsrådens område), og detaljer for én komité.
import { useMemo, useState } from 'react';
import { useData, ElementListe, PersonLenke, PartiMerke, Portrett, Stat, Segment, useUnderside } from '../../felles';
import { NyhetRad, useNyheter } from '../Nyheter';
import { maneder, mndNavn, mndNokkel } from '@/lib/analyse';
import { Graf } from '../../Graf';
import { PARTI_REKKEFOLGE, PARTIER, partiFarge } from '@/lib/parti';
import type { GrafSpec } from '@/lib/graf';
import { SPORSMAL_TYPER, type Element } from '@/lib/types';
import { useStortinget, komiteRolle, rolleRang, erLedelse, gaTil } from './stortinget/felles';
import { sesjonKort } from '@/lib/analyse';
import { useHusk } from '../../husk';

const SPESIELLE = new Set(['KOR', 'EOS', 'UUFK', 'FULLMAKT', 'PRES', 'VALG']);

export function Komiteer() {
  const c = useData();
  const { data, filtrert, filtre } = c;
  // Komitéområdet er en kategori i dashbordet (spørsmålene får området til statsråden de er stilt til)
  const temaFor = useMemo(() => Object.fromEntries((data.taksonomi.kategorier as { id: string; komite?: string }[]).filter((k) => k.komite).map((k) => [k.komite!, k.id])), [data]);
  const komiteer = useMemo(() => {
    return Object.entries(data.komiteNavn)
      .filter(([id]) => !SPESIELLE.has(id))
      .map(([id, navn]) => {
        const medlemmer = Object.entries(data.personer).filter(([, p]) => p.aktiv && p.komiteer?.includes(id)).map(([pid]) => pid);
        const tema = temaFor[id];
        const saker = filtrert.filter((e) => e.type === 'sak' && e.komite === id);
        const horinger = filtrert.filter((e) => e.type === 'horing' && e.komite === id);
        const sporsmal = tema ? filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && e.kategori === tema) : [];
        const aapne = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet');
        return { id, navn, medlemmer, tema, saker, horinger, sporsmal, aapne };
      })
      // Med et politikkområde valgt vises bare komiteene for området, ikke alle med null treff
      .filter((x) => !filtre.kategorier.length || (x.tema && filtre.kategorier.includes(x.tema)))
      .sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
  }, [data, filtrert, temaFor, filtre.kategorier]);
  const [valgtLiten, setValgt] = useUnderside();
  const valgt = (komiteer.length ? komiteer : []).find((x) => x.id.toLowerCase() === valgtLiten.toLowerCase())?.id || '';
  const k = komiteer.find((x) => x.id === valgt);

  const oversikt: GrafSpec = useMemo(() => ({
    id: 'pa-komite-sporsmal', tittel: 'Skriftlige spørsmål etter komiteens område', undertittel: 'Spørsmålene følger området til statsråden de er stilt til',
    kilde: 'Stortinget', form: 'liggende',
    kategorier: komiteer.filter((x) => x.tema).map((x) => x.navn.replace('komiteen', '')),
    serier: [{ navn: 'Skriftlige spørsmål', data: komiteer.filter((x) => x.tema).map((x) => x.sporsmal.filter((e) => e.type === 'skriftlig').length), farge: '#2F86B8' }],
  }), [komiteer]);
  const sakerGraf: GrafSpec = useMemo(() => ({
    id: 'pa-komite-saker', tittel: 'Saker og høringer per komité', kilde: 'Stortinget', form: 'liggende', stablet: true,
    kategorier: komiteer.map((x) => x.navn.replace('komiteen', '')),
    serier: [
      { navn: 'Til behandling', data: komiteer.map((x) => x.aapne.length), farge: '#E5402A' },
      { navn: 'Behandlet', data: komiteer.map((x) => x.saker.length - x.aapne.length), farge: '#2F86B8' },
      { navn: 'Høringer', data: komiteer.map((x) => x.horinger.length), farge: '#DDA21A' },
    ],
  }), [komiteer]);

  if (k) return <KomiteProfil k={k} komiteer={komiteer} setValgt={setValgt} />;
  return (
    <>
      <div className="komite-rutenett">
        {komiteer.map((x) => (
          <button key={x.id} className="komite-kort" onClick={() => setValgt(x.id.toLowerCase())}>
            <strong className="komite-kort-navn">{x.navn}</strong>
            <span className="partifordeling">
              {PARTI_REKKEFOLGE.map((p) => [p, x.medlemmer.filter((m) => data.personer[m]?.parti === p).length] as const).filter(([, n]) => n).map(([p, n]) => (
                <span key={p} className="partistolpe" style={{ background: partiFarge(p), flex: n }} title={`${PARTIER[p]?.navn}: ${n}`}>{n}</span>
              ))}
            </span>
            <span className="komite-kort-tall">
              <span><b>{x.medlemmer.length}</b> medlemmer</span>
              <span><b>{x.aapne.length}</b> til behandling</span>
              <span><b>{x.horinger.length}</b> høringer</span>
              {x.tema ? <span><b>{x.sporsmal.length}</b> spørsmål</span> : <span />}
            </span>
          </button>
        ))}
      </div>
      <div className="rutenett-2">
        <Graf spec={sakerGraf} />
        <Graf spec={oversikt} />
      </div>
    </>
  );
}


type Komite = { id: string; navn: string; medlemmer: string[]; tema?: string; saker: Element[]; horinger: Element[]; sporsmal: Element[]; aapne: Element[] };
type Visning = 'aapne' | 'horinger' | 'sporsmal' | 'behandlet' | 'medier';
const datoKort = (s?: string) => (s ? new Date(s).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : '');
const til = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

function KomiteProfil({ k, komiteer, setValgt }: { k: Komite; komiteer: Komite[]; setValgt: (v: string) => void }) {
  const c = useData();
  const { data, visPerson } = c;
  const { d: st } = useStortinget();
  const { liste: nyheter } = useNyheter();
  const [visning, setVisning] = useHusk<Visning>('Komiteer:visning', 'aapne');
  const [gruppert, setGruppert] = useState(false);
  const idag = new Date().toISOString().slice(0, 10);
  const naa = new Date().toISOString();
  const visListe = (v: Visning) => { setVisning(v); setTimeout(() => til('komite-lister'), 0); };

  // ---------- Frister og saker ----------
  const innspill = k.horinger.filter((h) => h.frist && h.frist >= idag);
  const kommendeHoringer = k.horinger.filter((h) => (h.tider?.[0]?.tid || '') >= naa);
  const innstillinger = k.aapne.filter((e) => e.frister?.avgivelsesfrist && e.frister.avgivelsesfrist >= idag);
  const behandlet = k.saker.filter((e) => !k.aapne.includes(e));
  const neste = (e: Element) => (e.frister?.avgivelsesfrist && e.frister.avgivelsesfrist >= idag ? { t: 'Innstilling', d: e.frister.avgivelsesfrist } : e.frister?.horing && e.frister.horing >= idag ? { t: 'Høring', d: e.frister.horing } : e.frister?.horingsfrist && e.frister.horingsfrist >= idag ? { t: 'Innspillsfrist', d: e.frister.horingsfrist } : null);
  const tilBeh = [...k.aapne].sort((a, b) => (neste(a)?.d || '9999').localeCompare(neste(b)?.d || '9999') || String(b.dato).localeCompare(String(a.dato)));
  const fremover = [
    ...innspill.map((h) => ({ d: h.frist!, t: 'Innspillsfrist', e: h })),
    ...kommendeHoringer.map((h) => ({ d: h.tider![0].tid, t: 'Høring', e: h })),
    ...innstillinger.map((e) => ({ d: e.frister!.avgivelsesfrist!, t: 'Innstilling', e })),
  ].sort((a, b) => a.d.localeCompare(b.d));

  // ---------- Sammensetning ----------
  const roller = k.medlemmer.map((m) => ({ m, r: komiteRolle(st?.bio[m], k.id) }));
  const ledelse = roller.filter((x) => erLedelse(x.r)).sort((a, b) => rolleRang(a.r) - rolleRang(b.r));
  const lederIder = new Set(ledelse.map((x) => x.m));
  const partiRang = (m: string) => PARTI_REKKEFOLGE.indexOf(data.personer[m]?.parti || '');
  const ovrige = roller.filter((x) => !lederIder.has(x.m)).sort((a, b) => partiRang(a.m) - partiRang(b.m) || (data.personer[a.m]?.navn || '').localeCompare(data.personer[b.m]?.navn || '', 'nb'));
  const ordforer = new Map<string, number>();
  for (const e of k.saker) for (const id of e.saksordforere || []) ordforer.set(id, (ordforer.get(id) || 0) + 1);
  const mandater: Record<string, number> = Object.fromEntries(PARTI_REKKEFOLGE.map((p) => [p, k.medlemmer.filter((m) => data.personer[m]?.parti === p).length]).filter(([, n]) => n));
  const regjering = useMemo(() => new Set((data.hod?.personer || []).filter((p) => p.statsraad && p.parti).map((p) => (p.parti === 'Ap' ? 'A' : p.parti!))), [data.hod]);
  const Medlem = ({ m, r, stor }: { m: string; r?: string; stor?: boolean }) => {
    const p = data.personer[m];
    return (
      <button className={`medlem-kort${stor ? ' stor' : ''}`} onClick={() => visPerson(m)}>
        <Portrett id={m} str={stor ? 64 : 44} />
        <span className="medlem-tekst">
          {r && r !== 'Medlem' && <span className="eyebrow">{r}</span>}
          <strong>{p?.navn || m}</strong>
          <span className="medlem-meta"><PartiMerke parti={p?.parti} />{p?.fylke && <span className="dempet">{p.fylke}</span>}</span>
          {ordforer.get(m) ? <span className="dempet liten-tekst">Saksordfører for {ordforer.get(m)} {ordforer.get(m) === 1 ? 'sak' : 'saker'}</span> : null}
        </span>
      </button>
    );
  };

  // ---------- Aktivitet ----------
  const mnd = maneder().slice(-18);
  const komiteGraf: GrafSpec = {
    id: `komite-mnd-${k.id}`, tittel: 'Saker og høringer per måned', undertittel: 'Formelt behandlet av komiteen', form: 'stolpe', kilde: 'Stortinget',
    kategorier: mnd.map(mndNavn),
    serier: [
      { navn: 'Nye saker', farge: '#2F86B8', data: mnd.map((m) => k.saker.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
      { navn: 'Høringer', farge: '#DDA21A', data: mnd.map((m) => k.horinger.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
    ],
  };
  const ordforerTopp = [...ordforer.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const ordforerGraf: GrafSpec = {
    id: `komite-ordforer-${k.id}`, tittel: 'Saksordførerskap per representant', undertittel: 'Saker i valgt periode', form: 'liggende', kilde: 'Stortinget',
    kategorier: ordforerTopp.map(([id]) => `${data.personer[id]?.navn || id} (${PARTIER[data.personer[id]?.parti || '']?.kort || ''})`),
    serier: [{ navn: 'Saker', data: ordforerTopp.map(([, n]) => n), fargerPerPunkt: ordforerTopp.map(([id]) => partiFarge(data.personer[id]?.parti)) }],
  };
  const ordPartier = PARTI_REKKEFOLGE.filter((p) => [...ordforer.keys()].some((id) => data.personer[id]?.parti === p));
  const ordPartiGraf: GrafSpec = {
    id: `komite-ordforer-parti-${k.id}`, tittel: 'Saksordførerskap per parti', form: 'stolpe', kilde: 'Stortinget',
    kategorier: ordPartier.map((p) => PARTIER[p]?.kort || p),
    serier: [{ navn: 'Saker', data: ordPartier.map((p) => [...ordforer.entries()].filter(([id]) => data.personer[id]?.parti === p).reduce((s, [, n]) => s + n, 0)), fargerPerPunkt: ordPartier.map(partiFarge) }],
  };
  const spGraf: GrafSpec = {
    id: `komite-sp-mnd-${k.id}`, tittel: 'Spørsmål til regjeringen per måned', undertittel: 'Stilt til statsråden for komiteens område', form: 'stolpe', kilde: 'Stortinget',
    kategorier: mnd.map(mndNavn), serier: [{ navn: 'Spørsmål', farge: '#E5402A', data: mnd.map((m) => k.sporsmal.filter((e) => e.dato && mndNokkel(e.dato) === m).length) }],
  };
  const spPartier = PARTI_REKKEFOLGE.filter((p) => k.sporsmal.some((e) => e.fra && data.personer[e.fra]?.parti === p));
  const partiGraf: GrafSpec = {
    id: `komite-parti-${k.id}`, tittel: 'Spørsmål per parti', form: 'stolpe', kilde: 'Stortinget',
    kategorier: spPartier.map((p) => PARTIER[p]?.kort || p),
    serier: [{ navn: 'Spørsmål', data: spPartier.map((p) => k.sporsmal.filter((e) => e.fra && data.personer[e.fra]?.parti === p).length), fargerPerPunkt: spPartier.map(partiFarge) }],
  };
  const aktive = (() => { const m = new Map<string, number>(); for (const e of k.sporsmal) if (e.fra) m.set(e.fra, (m.get(e.fra) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10); })();
  const aktiveGraf: GrafSpec = {
    id: `komite-aktive-${k.id}`, tittel: 'Mest aktive representanter på området', undertittel: 'Spørsmål til regjeringen', form: 'liggende', kilde: 'Stortinget',
    kategorier: aktive.map(([id]) => `${data.personer[id]?.navn || id} (${PARTIER[data.personer[id]?.parti || '']?.kort || ''})`),
    serier: [{ navn: 'Spørsmål', data: aktive.map(([, n]) => n), fargerPerPunkt: aktive.map(([id]) => partiFarge(data.personer[id]?.parti)) }],
  };
  const temaer = (() => { const m = new Map<string, number>(); for (const e of [...k.saker, ...k.sporsmal]) for (const t of e.temaer || []) m.set(t, (m.get(t) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10); })();
  const temaGraf: GrafSpec = {
    id: `komite-temaer-${k.id}`, tittel: 'Mest behandlede temaer', undertittel: 'Saker i komiteen og spørsmål på området', form: 'liggende', kilde: 'Stortinget, dashbordets klassifisering',
    kategorier: temaer.map(([t]) => c.temaNavn(t)), serier: [{ navn: 'Saker og spørsmål', farge: '#2F86B8', data: temaer.map(([, n]) => n) }],
  };
  const hist = st ? Object.entries(st.historikk).sort(([a], [b]) => a.localeCompare(b)) : [];
  const histGraf: GrafSpec | null = hist.length ? {
    id: `komite-hist-${k.id}`, tittel: 'Saker og høringer per sesjon', undertittel: 'Fra 2009–2010', form: 'stolpe', kilde: 'Stortinget (data.stortinget.no)',
    kategorier: hist.map(([s, t]) => `${sesjonKort(s)}${t.komplett ? '' : '*'}`),
    serier: [{ navn: 'Saker', farge: '#2F86B8', data: hist.map(([, t]) => t.sakKomite[k.id] ?? 0) }, { navn: 'Høringer', farge: '#DDA21A', data: hist.map(([, t]) => t.horKomite[k.id] ?? 0) }],
    merknad: '* Sesjonen pågår. Komiteinndelingen er endret siden 2009; komiteer som ikke fantes, har null.',
  } : null;
  const komiteNyheter = k.tema ? nyheter.filter((n) => n.kat === k.tema) : [];
  const temaListe = k.tema ? data.taksonomi.temaer.filter((t) => t.kategori === k.tema).map((t) => t.navn) : [];
  const sakUrl = (e: Element) => (e.type === 'sak' ? `#stortinget/saker/${e.id}` : e.url || '#stortinget/horinger');

  return (
    <div className="komite-profil">
      <div className="lokale-filtre">
        <button className="knapp knapp--naken" onClick={() => setValgt('')}>← Alle komiteene</button>
        <select className="sesjonvelger" value={k.id} onChange={(e) => setValgt(e.target.value.toLowerCase())} aria-label="Velg komité">
          {komiteer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
        </select>
      </div>
      <h2 className="pa-tittel">{k.navn}</h2>
      <p className="komite-ansvar dempet">
        {k.tema ? <>Politikkområde: <strong>{c.katNavn(k.tema)}</strong>{temaListe.length ? ` (${temaListe.slice(0, 6).join(', ')}${temaListe.length > 6 ? ' m.fl.' : ''})` : ''}. </> : null}
        <a href="https://www.stortinget.no/no/Representanter-og-komiteer/Komiteene/" target="_blank" rel="noreferrer">Ansvarsområdet på stortinget.no ↗</a>
      </p>
      <div className="stats kompakt">
        <Stat tall={k.medlemmer.length} etikett="medlemmer" onClick={() => til('komite-sammensetning')} />
        <Stat tall={k.aapne.length} etikett="saker til behandling" onClick={() => visListe('aapne')} />
        <Stat tall={innspill.length} etikett="åpne innspillsfrister" onClick={() => visListe('horinger')} />
        <Stat tall={innstillinger.length} etikett="kommende innstillinger" hint="Med kjent frist" onClick={() => til('komite-aktuelt')} />
        <Stat tall={behandlet.length} etikett="saker behandlet" hint="I valgt periode" onClick={() => visListe('behandlet')} />
      </div>

      <div className="pa-to-kolonner like" id="komite-aktuelt">
        <section className="pa-kort">
          <div className="pa-kort-hode"><h3 className="pa-kort-tittel">Saker til behandling ({k.aapne.length})</h3><button className="lenkeknapp" onClick={() => visListe('aapne')}>Se alle</button></div>
          {tilBeh.length ? <ul className="pa-utvikling">{tilBeh.slice(0, 8).map((e) => { const n = neste(e); const so = (e.saksordforere || [])[0]; return (
            <li key={e.id}>
              <span className="pa-dato">{n ? datoKort(n.d) : ''}</span>
              <span className="pa-utv-innhold">
                <span className="pa-utv-meta">{n && <span className="eyebrow">{n.t}</span>}<span className="dempet">{e.status}</span>{e.henvisning && <span className="dempet">{e.henvisning}</span>}</span>
                <a className="pa-utv-tittel" href={sakUrl(e)}>{e.tittel}</a>
                {so && data.personer[so] && <span className="pa-utv-fot">Saksordfører: <PersonLenke id={so} bilde={false} /></span>}
              </span>
            </li>); })}</ul> : <p className="tomt">Ingen saker til behandling.</p>}
        </section>
        <section className="pa-kort">
          <div className="pa-kort-hode"><h3 className="pa-kort-tittel">Kommende høringer og innstillinger</h3><button className="lenkeknapp" onClick={() => gaTil('horinger')}>Høringer</button></div>
          {fremover.length ? <ul className="pa-utvikling">{fremover.slice(0, 8).map((x, i) => (
            <li key={i}>
              <span className="pa-dato">{datoKort(x.d)}</span>
              <span className="pa-utv-innhold">
                <span className="pa-utv-meta"><span className="eyebrow">{x.t}</span>{x.e.status && x.t === 'Innstilling' && <span className="dempet">{x.e.henvisning}</span>}</span>
                <a className="pa-utv-tittel" href={sakUrl(x.e)} target={x.e.type === 'sak' ? undefined : '_blank'} rel="noreferrer">{x.e.tittel}</a>
              </span>
            </li>))}</ul> : <p className="tomt">Ingen kjente frister fremover.</p>}
        </section>
      </div>

      <section className="pa-kort komite-sammensetning" id="komite-sammensetning">
        <div className="pa-kort-hode">
          <h3 className="pa-kort-tittel">Sammensetning ({k.medlemmer.length})</h3>
          <Segment etikett="Vis" verdi={gruppert ? 'parti' : 'alle'} sett={(v) => setGruppert(v === 'parti')} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'parti', navn: 'Gruppert etter parti' }]} />
        </div>
        <div className="komite-topp">
          <div className="komite-mandater">
            <span className="partifordeling stor">
              {Object.entries(mandater).map(([p, n]) => <span key={p} className="partistolpe" style={{ background: partiFarge(p), flex: n }} title={`${PARTIER[p]?.navn || p}: ${n}`}>{n}</span>)}
            </span>
            <ul className="komite-mandat-liste">
              {Object.entries(mandater).map(([p, n]) => <li key={p}><PartiMerke parti={p} /> {PARTIER[p]?.navn || p} <b>{n}</b>{regjering.has(p) ? <span className="dempet"> · regjering</span> : null}</li>)}
            </ul>
            {(() => { const r = Object.entries(mandater).filter(([p]) => regjering.has(p)).reduce((a, [, n]) => a + n, 0); return <p className="dempet liten-tekst">Regjeringspartiene: {r} av {k.medlemmer.length}. Flertall i komiteen: {Math.floor(k.medlemmer.length / 2) + 1}.</p>; })()}
          </div>
          <div className="komite-ledelse">
            {ledelse.length ? ledelse.map(({ m, r }) => <Medlem key={m} m={m} r={r} stor />) : <p className="dempet">{st ? 'Ledelsen er ikke registrert i Stortingets data.' : 'Henter verv …'}</p>}
          </div>
        </div>
        {!gruppert ? <div className="medlem-rutenett">{ovrige.map(({ m, r }) => <Medlem key={m} m={m} r={r} />)}</div> : PARTI_REKKEFOLGE.filter((p) => ovrige.some((x) => data.personer[x.m]?.parti === p)).map((p) => (
          <div key={p} className="medlem-gruppe">
            <h4 className="eyebrow"><PartiMerke parti={p} /> {PARTIER[p]?.navn || p} ({mandater[p]}{ledelse.some((x) => data.personer[x.m]?.parti === p) ? ', inkl. ledelsen' : ''})</h4>
            <div className="medlem-rutenett">{ovrige.filter((x) => data.personer[x.m]?.parti === p).map(({ m, r }) => <Medlem key={m} m={m} r={r} />)}</div>
          </div>
        ))}
        <p className="dempet liten-tekst">Ledelsen står bare øverst. Verv fra Stortingets biografier; saksordførerskap gjelder valgt periode.</p>
      </section>

      <h2 className="pa-del-tittel">Aktivitet i komiteen</h2>
      <div className="rutenett-2 tett">
        <Graf spec={komiteGraf} />
        {histGraf && <Graf spec={histGraf} />}
        {ordforerTopp.length > 0 && <Graf spec={ordforerGraf} />}
        {ordPartier.length > 0 && <Graf spec={ordPartiGraf} />}
      </div>
      {k.tema && <>
        <h2 className="pa-del-tittel">Parlamentarisk aktivitet på fagområdet</h2>
        <p className="dempet liten-tekst">Spørsmål behandles ikke av komiteen; de er stilt til statsråden for komiteens område og hører til området tematisk.</p>
        <div className="rutenett-2 tett">
          <Graf spec={spGraf} />
          <Graf spec={partiGraf} />
          {aktive.length > 0 && <Graf spec={aktiveGraf} />}
          {temaer.length > 0 && <Graf spec={temaGraf} />}
        </div>
      </>}

      <div className="lokale-filtre" id="komite-lister">
        <Segment etikett="Vis" verdi={visning} sett={setVisning} valg={[
          { id: 'aapne', navn: `Til behandling (${k.aapne.length})` }, { id: 'horinger', navn: `Høringer (${k.horinger.length})` },
          ...(k.tema ? [{ id: 'sporsmal' as const, navn: `Spørsmål på området (${k.sporsmal.length})` }] : []),
          { id: 'behandlet', navn: `Innstillinger og vedtak (${behandlet.length})` }, ...(k.tema ? [{ id: 'medier' as const, navn: `I mediene (${komiteNyheter.length})` }] : []),
        ]} />
      </div>
      {visning === 'aapne' && <ElementListe liste={k.aapne} tom="Ingen saker til behandling." />}
      {visning === 'horinger' && <ElementListe liste={k.horinger} side={15} />}
      {visning === 'sporsmal' && <ElementListe liste={k.sporsmal} side={20} />}
      {visning === 'behandlet' && <ElementListe liste={behandlet} side={15} />}
      {visning === 'medier' && (komiteNyheter.length ? <ul className="elementer">{komiteNyheter.slice(0, 60).map((n) => <NyhetRad key={n.url} n={n} />)}</ul> : <p className="tomt">Ingen politiske nyheter på området de siste ukene.</p>)}
    </div>
  );
}
