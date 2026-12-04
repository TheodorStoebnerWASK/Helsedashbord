'use client';
// Statsforvaltningen: hvordan staten er organisert. Alle statlige virksomheter fra Enhetsregisteret, organisasjonskart og
// offisiell tilknytningsform fra Forvaltningsdatabasen, budsjett fra statsregnskapet (DFØ) og publiseringer fra regjeringen.no.
import { useMemo, useState, type ReactNode } from 'react';
import { useData, Seksjon, Stat, Segment, useUnderside } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useBudsjettposter } from '../okonomi/felles';
import { postNr } from '../okonomi/budsjettdata';
import { useStatsforvaltning, useFdb, usePubliseringer, DEPER, depAvOrgnr, sokTreff, Laster, Kilde, CsvKnapp, lastNedCsv, datoKort, PubListe, grupper, type SfFil, type FdbFil, type FdbNode, type SfEnhet } from './felles';
import { Virksomhetstyper, Etatsstyring, DepartementetsRolle } from './laering';

// ---------- Typer og styringsform ----------
export const TYPE_NAVN: Record<string, string> = {
  departement: 'Departement', direktorat: 'Direktorat', tilsyn: 'Tilsyn', etat: 'Etat og annet forvaltningsorgan', domstol: 'Domstol', nemnd: 'Nemnd, råd og ombud',
  statsforvalter: 'Statsforvalter', politi: 'Politi, påtalemyndighet og kriminalomsorg', utdanning: 'Universitet og høyskole', kultur: 'Museum, arkiv og kultur',
  forsvar: 'Forsvar og sikkerhet', statsforetak: 'Statsforetak', helseforetak: 'Helseforetak', aksjeselskap: 'Statlig aksjeselskap', stiftelse: 'Stiftelse', saerlov: 'Særlovsselskap',
};
/** Styringsform ut fra Forvaltningsdatabasens tilknytningsform (offisiell) eller organisasjonsformen i Enhetsregisteret. */
export function styring(tf?: number, type?: string): { gruppe: string; tekst: string } {
  if (tf === 10 || type === 'departement') return { gruppe: 'Departement', tekst: 'Statsrådens sekretariat. Politisk ledet.' };
  if (tf === 46 || type === 'helseforetak') return { gruppe: 'Statlig eierskap', tekst: 'Eget rettssubjekt eid av staten (helseforetaksloven). Styres gjennom foretaksmøtet og oppdragsdokumentet, ikke instrukser i enkeltsaker.' };
  if (tf === 43 || type === 'statsforetak') return { gruppe: 'Statlig eierskap', tekst: 'Statsforetak: eget rettssubjekt eid av staten (statsforetaksloven). Departementet styrer gjennom foretaksmøtet, ikke instrukser i enkeltsaker.' };
  if (tf === 41 || tf === 45 || type === 'aksjeselskap') return { gruppe: 'Statlig eierskap', tekst: 'Aksjeselskap der staten eier alt eller en del. Styres etter aksjeloven gjennom generalforsamlingen.' };
  if (tf === 42 || tf === 44 || type === 'saerlov') return { gruppe: 'Statlig eierskap', tekst: 'Særlovsselskap: opprettet ved egen lov, som bestemmer hvordan staten styrer.' };
  if (tf === 50 || tf === 51 || type === 'stiftelse') return { gruppe: 'Selvstendig', tekst: 'Stiftelse: selveiende, staten eier den ikke. Påvirkes gjennom vedtekter og tilskudd.' };
  if (type === 'domstol') return { gruppe: 'Uavhengig', tekst: 'Domstolene er uavhengige av regjeringen i sin dømmende virksomhet.' };
  if (tf === 21 || tf === 31 || type === 'utdanning') return { gruppe: 'Forvaltningsorgan', tekst: 'Forvaltningsorgan med særskilte fullmakter: del av staten, men med friere økonomistyring. Faglig selvstendighet etter egen lov (for eksempel universitets- og høyskoleloven).' };
  if (tf === 32) return { gruppe: 'Forvaltningsorgan', tekst: 'Forvaltningsbedrift: del av staten med forretningsmessig drift.' };
  if (type === 'tilsyn' || type === 'nemnd') return { gruppe: 'Forvaltningsorgan', tekst: 'Del av staten under departementet. Tilsyn, nemnder og ombud har ofte lovfestet faglig uavhengighet i enkeltsaker; se virksomhetens egen lov.' };
  return { gruppe: 'Forvaltningsorgan', tekst: 'Ordinært forvaltningsorgan: del av staten. Departementet har instruksjonsmyndighet, med mindre en lov gir faglig uavhengighet.' };
}

// Politikkområde → COFOG-område i Forvaltningsdatabasen
const COFOG: Record<string, RegExp> = {
  helse: /helse/i, utdanning: /utdanning|forskning/i, okonomi: /alminnelig offentlig|finans/i, naering: /økonomisk virksomhet|næring|landbruk|fiske/i, arbeid: /sosial|trygd|arbeid/i,
  familie: /kultur|fritid|religion|sosial/i, kommunal: /alminnelig offentlig|bolig/i, energi: /miljø|energi|brensel/i, samferdsel: /transport|samferdsel/i, justis: /orden|sikkerhet|rettsvesen/i, utenriks: /forsvar|utenriks/i,
};

export interface Virk { orgnr: string; e: SfEnhet; fdbId?: string; tf?: number; tfNavn?: string; cofog?: string; type: string; dep?: string }
export function useVirksomheter() {
  const { d: sf, feil: f1 } = useStatsforvaltning();
  const { d: fdb, feil: f2 } = useFdb();
  const liste = useMemo(() => {
    if (!sf) return [];
    const fdbAvOrg = new Map<string, string>();
    for (const [id, x] of Object.entries(fdb?.enheter || {})) for (const o of x.orgnr) fdbAvOrg.set(o, id);
    return Object.entries(sf.enheter).map(([orgnr, e]): Virk => {
      const fid = fdbAvOrg.get(orgnr);
      const x = fid ? fdb!.enheter[fid] : undefined;
      return { orgnr, e, fdbId: fid, tf: x?.tf, tfNavn: x?.tf ? fdb!.koder[String(x.tf)] : undefined, cofog: x?.cofog, type: e.t, dep: e.d };
    });
  }, [sf, fdb]);
  return { liste, sf, fdb, laster: !sf && !f1, feil: f1 || f2 };
}
export const virkTypeNavn = (v: Virk) => v.tfNavn || TYPE_NAVN[v.type] || v.type;

// ---------- Organisasjonskart (interaktivt tre) ----------
interface Node { id: string; n: string; orgnr?: string; tf?: number; type?: string; a?: number; c: Node[] }
/** Treet under et departement: offisielt fra Forvaltningsdatabasen når det finnes, ellers fra overordnet enhet i Enhetsregisteret. */
export function byggTre(depOrgnr: string, sf: SfFil | null, fdb: FdbFil | null, medEmbetsverk = false): { rot: Node | null; kilde: 'fdb' | 'brreg' } {
  const tre = fdb?.departementer[depOrgnr]?.tre;
  if (tre) {
    // Avdelinger i departementet (tilknytningsform 10) er embetsverket; resten er underliggende virksomheter
    const conv = (x: FdbNode): Node[] => {
      const intern = x.tf === 10;
      const fe = fdb!.enheter[String(x.id)];
      const orgnr = fe?.orgnr.find((o) => sf?.enheter[o]);
      const barn = (x.c || []).flatMap(conv);
      const node: Node = { id: String(x.id), n: x.n.trim(), orgnr, tf: x.tf, a: orgnr ? sf?.enheter[orgnr]?.a : undefined, type: orgnr ? sf?.enheter[orgnr]?.t : undefined, c: barn };
      if (x === tre) return [node];
      if (intern && !medEmbetsverk) return barn;
      if (!intern && medEmbetsverk) return [];
      return [node];
    };
    return { rot: conv(tre)[0], kilde: 'fdb' };
  }
  if (!sf || medEmbetsverk) return { rot: null, kilde: 'brreg' };
  const barnAv = new Map<string, string[]>();
  for (const [nr, e] of Object.entries(sf.enheter)) if (e.d === depOrgnr && nr !== depOrgnr) {
    const o = e.o && sf.enheter[e.o]?.d === depOrgnr ? e.o : depOrgnr;
    barnAv.set(o, [...(barnAv.get(o) || []), nr]);
  }
  const lag = (nr: string, dybde: number): Node => ({ id: nr, n: sf.enheter[nr]?.n || nr, orgnr: nr, type: sf.enheter[nr]?.t, a: sf.enheter[nr]?.a, c: dybde > 3 ? [] : (barnAv.get(nr) || []).map((b) => lag(b, dybde + 1)).sort((x, y) => (y.a || 0) - (x.a || 0)) });
  return { rot: lag(depOrgnr, 0), kilde: 'brreg' };
}
const tellNoder = (n: Node): number => 1 + n.c.reduce((s, c) => s + tellNoder(c), 0);
const somTekst = (n: Node, inn = ''): string => [`${inn}${n.n}${n.a ? ` (${n.a} ansatte)` : ''}`, ...n.c.map((c) => somTekst(c, inn + '  '))].join('\n');

export function OrgKart({ rot, koder, kilde, tittel }: { rot: Node; koder?: Record<string, string>; kilde: string; tittel: string }) {
  const [apne, setApne] = useState<Set<string>>(() => new Set([rot.id]));
  const [kopiert, setKopiert] = useState(false);
  const bytt = (id: string) => setApne((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const alle = () => { const s = new Set<string>(); const g = (n: Node) => { s.add(n.id); n.c.forEach(g); }; g(rot); setApne(s); };
  const Rad = ({ n, niva }: { n: Node; niva: number }): ReactNode => (
    <li className={`org-node niva-${Math.min(niva, 3)}`}>
      <div className="org-rad">
        {n.c.length > 0 ? <button className="org-pil" aria-expanded={apne.has(n.id)} aria-label={apne.has(n.id) ? 'Lukk' : 'Åpne'} onClick={() => bytt(n.id)}>{apne.has(n.id) ? '▾' : '▸'}</button> : <span className="org-pil tom" />}
        {n.orgnr && niva > 0 ? <a href={`#regjering/rforvaltning/${n.orgnr}`}>{n.n}</a> : <span>{n.n}</span>}
        <span className="dempet liten-tekst">{[n.tf && n.tf !== 10 && koder?.[String(n.tf)], !n.tf && n.type && niva > 0 && TYPE_NAVN[n.type], n.a && `${n.a.toLocaleString('nb-NO')} ansatte`, n.c.length && !apne.has(n.id) && `${n.c.length} under`].filter(Boolean).join(' · ')}</span>
      </div>
      {apne.has(n.id) && n.c.length > 0 && <ul className="org-tre">{n.c.map((c) => <Rad key={c.id} n={c} niva={niva + 1} />)}</ul>}
    </li>
  );
  return (
    <div className="org-kart">
      <div className="org-verktoy">
        <button className="knapp knapp--stille liten" onClick={alle}>Åpne alle ({tellNoder(rot) - 1})</button>
        <button className="knapp knapp--stille liten" onClick={() => setApne(new Set([rot.id]))}>Lukk alle</button>
        <button className="knapp knapp--stille liten" onClick={async () => { try { await navigator.clipboard.writeText(`${tittel}\n\n${somTekst(rot)}\n\nKilde: ${kilde}`); setKopiert(true); setTimeout(() => setKopiert(false), 2000); } catch { /* utklippstavlen er ikke tilgjengelig */ } }}>{kopiert ? 'Kopiert' : 'Kopier som tekst'}</button>
        <button className="knapp knapp--stille liten" onClick={() => { const r: (string | number | undefined)[][] = []; const g = (n: Node, sti: string[]) => { r.push([sti.length, [...sti, n.n].join(' › '), n.n, n.tf ? koder?.[String(n.tf)] : n.type ? TYPE_NAVN[n.type] : '', n.orgnr, n.a]); n.c.forEach((c) => g(c, [...sti, n.n])); }; g(rot, []); lastNedCsv(`organisasjonskart-${rot.n}`, ['Nivå', 'Plassering', 'Navn', 'Type', 'Org.nr.', 'Ansatte'], r); }}>Last ned (CSV)</button>
      </div>
      <ul className="org-tre rot"><Rad n={rot} niva={0} /></ul>
      <p className="dempet liten-tekst">Kilde: {kilde}.</p>
    </div>
  );
}

// ---------- Hovedvisning ----------
type Vis = 'kart' | 'alle' | 'omrade';
export function Statsforvaltning() {
  const [valgt, setValgt] = useUnderside();
  const { liste, sf, fdb, laster, feil } = useVirksomheter();
  const [vis, setVis] = useState<Vis>('kart');
  if (valgt && sf?.enheter[valgt]) return <VirksomhetProfil orgnr={valgt} lukk={() => setValgt('')} liste={liste} sf={sf} fdb={fdb} />;
  return (
    <>
      <div className="laer-rad"><Virksomhetstyper /><DepartementetsRolle /><Etatsstyring /></div>
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'kart', navn: 'Organisasjonskart per departement' }, { id: 'alle', navn: 'Alle virksomheter' }, { id: 'omrade', navn: 'Hvem har ansvar for …' }]} /></div>
      <Laster laster={laster} feil={feil} tekst="Henter statsforvaltningen …" />
      {sf && vis === 'kart' && <Kart sf={sf} fdb={fdb} />}
      {sf && vis === 'alle' && <Alle liste={liste} />}
      {sf && vis === 'omrade' && <Omrade liste={liste} />}
      {sf && <Kilde kilde={`${sf.kilde}${fdb?.oppdatert ? `; tilknytningsform, organisasjonskart og tildelingsbrev fra ${fdb.kilde}` : ''}`} oppdatert={sf.oppdatert}
        merknad={fdb?.oppdatert ? `Forvaltningsdatabasen sist hentet ${datoKort(fdb.oppdatert)}.` : 'Organisasjonskartene fra Forvaltningsdatabasen hentes ved neste ukentlige oppdatering. Til da vises kartet ut fra overordnet enhet i Enhetsregisteret, og virksomhetstypen er avledet av organisasjonsform og navn.'} />}
    </>
  );
}

function Kart({ sf, fdb }: { sf: SfFil; fdb: FdbFil | null }) {
  const [dep, setDep] = useState(DEPER.find((d) => d.kort === 'HOD')?.orgnr || DEPER[0].orgnr!);
  const d = depAvOrgnr(dep)!;
  const { rot, kilde } = useMemo(() => byggTre(dep, sf, fdb), [dep, sf, fdb]);
  const ansatte: GrafSpec | null = useMemo(() => {
    if (!rot) return null;
    const flat: Node[] = []; const g = (n: Node) => { if (n !== rot && n.a) flat.push(n); n.c.forEach(g); }; g(rot);
    const topp = flat.sort((a, b) => (b.a || 0) - (a.a || 0)).slice(0, 15);
    if (topp.length < 3) return null;
    return { id: `reg-ansatte-${d.kort}`, tittel: `Største virksomheter under ${d.rent}`, undertittel: 'Antall ansatte i Enhetsregisteret', kilde: 'Brønnøysundregistrene', form: 'liggende', datatype: 'registerdata', kategorier: topp.map((n) => n.n), serier: [{ navn: 'Ansatte', farge: '#2F86B8', data: topp.map((n) => n.a!) }] };
  }, [rot, d]);
  return (
    <>
      <div className="st-filter reg-filter">
        <label className="velger"><span className="eyebrow">Departement</span>
          <select value={dep} onChange={(e) => setDep(e.target.value)}>{DEPER.filter((x) => x.orgnr).map((x) => <option key={x.orgnr} value={x.orgnr}>{x.rent}</option>)}</select>
        </label>
        <a className="lenkeknapp" href={`#regjering/etater/${d.nokkel}`}>Åpne departementsprofilen ›</a>
      </div>
      <div className="rutenett-2 reg-kart-rad">
        {rot ? <OrgKart rot={rot} koder={fdb?.koder} tittel={`Underliggende virksomheter: ${d.rent}`} kilde={kilde === 'fdb' ? 'Forvaltningsdatabasen (Sikt) og Enhetsregisteret' : 'Enhetsregisteret, overordnet enhet (Brønnøysundregistrene)'} /> : <p className="tomt">Ingen underliggende virksomheter registrert.</p>}
        {ansatte && <Graf spec={ansatte} />}
      </div>
    </>
  );
}

function Alle({ liste }: { liste: Virk[] }) {
  const [sok, setSok] = useState('');
  const [type, setType] = useState('');
  const [dep, setDep] = useState('');
  const [gruppe, setGruppe] = useState('');
  const [antall, setAntall] = useState(60);
  const typer = useMemo(() => [...new Set(liste.map(virkTypeNavn))].sort(), [liste]);
  const vis = useMemo(() => liste.filter((v) => v.type !== 'departement' && (!type || virkTypeNavn(v) === type) && (!dep || v.dep === dep) && (!gruppe || styring(v.tf, v.type).gruppe === gruppe) && sokTreff(`${v.e.n} ${v.e.nk || ''} ${v.cofog || ''}`, sok)).sort((a, b) => (b.e.a || 0) - (a.e.a || 0)), [liste, sok, type, dep, gruppe]);
  return (
    <>
      <div className="st-filter reg-filter">
        <label className="velger st-sok"><span className="eyebrow">Søk</span><input type="search" value={sok} placeholder="Navn, næring eller område" onChange={(e) => setSok(e.target.value)} /></label>
        <label className="velger"><span className="eyebrow">Departement</span><select value={dep} onChange={(e) => setDep(e.target.value)}><option value="">Alle</option>{DEPER.filter((x) => x.orgnr).map((x) => <option key={x.orgnr} value={x.orgnr}>{x.rent}</option>)}</select></label>
        <label className="velger"><span className="eyebrow">Virksomhetstype</span><select value={type} onChange={(e) => setType(e.target.value)}><option value="">Alle typer</option>{typer.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
        <label className="velger"><span className="eyebrow">Styring</span><select value={gruppe} onChange={(e) => setGruppe(e.target.value)}><option value="">Alle</option>{['Forvaltningsorgan', 'Statlig eierskap', 'Uavhengig', 'Selvstendig'].map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
      </div>
      <div className="rad-hoyre"><span className="dempet liten-tekst">{vis.length} virksomheter</span> <CsvKnapp onClick={() => lastNedCsv('statlige-virksomheter', ['Org.nr.', 'Navn', 'Type', 'Styring', 'Departement', 'Ansatte', 'Nettsted'], vis.map((v) => [v.orgnr, v.e.n, virkTypeNavn(v), styring(v.tf, v.type).gruppe, depAvOrgnr(v.dep)?.rent, v.e.a, v.e.w]))} /></div>
      <div className="tabell-rull">
        <table className="pa-tabell reg-tabell">
          <thead><tr><th style={{ textAlign: 'left' }}>Virksomhet</th><th style={{ textAlign: 'left' }}>Type</th><th style={{ textAlign: 'left' }}>Departement</th><th>Ansatte</th></tr></thead>
          <tbody>{vis.slice(0, antall).map((v) => (
            <tr key={v.orgnr}><td style={{ textAlign: 'left' }}><a href={`#regjering/rforvaltning/${v.orgnr}`}>{v.e.n}</a></td><td style={{ textAlign: 'left' }} className="dempet">{virkTypeNavn(v)}</td>
              <td style={{ textAlign: 'left' }}>{depAvOrgnr(v.dep) ? <a href={`#regjering/etater/${depAvOrgnr(v.dep)!.nokkel}`}>{depAvOrgnr(v.dep)!.kort}</a> : <span className="dempet">{v.e.s === '6100' ? 'ikke knyttet' : 'utenfor'}</span>}</td><td>{v.e.a?.toLocaleString('nb-NO') ?? ''}</td></tr>
          ))}</tbody>
        </table>
      </div>
      {antall < vis.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 200)}>Vis flere ({vis.length - antall} igjen)</button>}
    </>
  );
}

function Omrade({ liste }: { liste: Virk[] }) {
  const { data } = useData();
  const [omr, setOmr] = useState('helse');
  const [sok, setSok] = useState('');
  const deper = DEPER.filter((d) => d.kat.includes(omr));
  const treff = useMemo(() => liste.filter((v) => v.type !== 'departement' && (sok ? sokTreff(`${v.e.n} ${v.e.nk || ''} ${v.cofog || ''}`, sok) : (deper.some((d) => d.orgnr === v.dep) || (v.cofog && COFOG[omr]?.test(v.cofog))))).sort((a, b) => (b.e.a || 0) - (a.e.a || 0)), [liste, omr, sok, deper]);
  return (
    <>
      <div className="st-filter reg-filter">
        <label className="velger"><span className="eyebrow">Politikkområde</span><select value={omr} onChange={(e) => { setOmr(e.target.value); setSok(''); }}>{data.taksonomi.kategorier.filter((k) => k.id !== 'kontroll').map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}</select></label>
        <label className="velger st-sok"><span className="eyebrow">Eller søk etter oppgave</span><input type="search" value={sok} placeholder="For eksempel «legemidler», «fiske» eller «vei»" onChange={(e) => setSok(e.target.value)} /></label>
      </div>
      <p className="dempet liten-tekst">{sok ? `Virksomheter der navnet, næringskoden eller området i Forvaltningsdatabasen inneholder «${sok}».` : <>Ansvarlige departementer: {deper.map((d, i) => <span key={d.nokkel}>{i ? ', ' : ''}<a href={`#regjering/etater/${d.nokkel}`}>{d.rent}</a></span>)}. Under står virksomhetene som hører til disse departementene, og virksomheter andre steder som Forvaltningsdatabasen plasserer på området (COFOG).</>}</p>
      <ul className="reg-virk-liste">{treff.slice(0, 80).map((v) => (
        <li key={v.orgnr}><a href={`#regjering/rforvaltning/${v.orgnr}`}><strong>{v.e.n}</strong></a> <span className="dempet liten-tekst">{[virkTypeNavn(v), depAvOrgnr(v.dep)?.kort, v.e.a && `${v.e.a.toLocaleString('nb-NO')} ansatte`, v.cofog].filter(Boolean).join(' · ')}</span></li>
      ))}</ul>
      {!treff.length && <p className="tomt">Ingen virksomheter funnet.</p>}
    </>
  );
}

// ---------- Virksomhetsprofil ----------
function VirksomhetProfil({ orgnr, lukk, liste, sf, fdb }: { orgnr: string; lukk: () => void; liste: Virk[]; sf: SfFil; fdb: FdbFil | null }) {
  const v = liste.find((x) => x.orgnr === orgnr)!;
  const fe = v.fdbId ? fdb?.enheter[v.fdbId] : undefined;
  const dep = depAvOrgnr(v.dep);
  const bp = useBudsjettposter();
  const budsjett = bp?.virksomheter[orgnr];
  const { liste: pubs } = usePubliseringer();
  const s = styring(v.tf, v.type);
  const kjede: { nr: string; n: string }[] = [];
  for (let o = v.e.o, i = 0; o && i < 6; o = sf.enheter[o]?.o, i++) kjede.push({ nr: o, n: sf.enheter[o]?.n || o });
  const under = liste.filter((x) => x.e.o === orgnr);
  // Publiseringer som nevner virksomheten (fullt navn, eller kortnavn i parentes)
  const navn = [v.e.n, fe?.kort, /\(([A-ZÆØÅ]{2,8})\)/.exec(v.e.n)?.[1]].filter((x): x is string => !!x && x.length > 3);
  const omtalt = useMemo(() => { const rx = new RegExp(navn.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i'); return pubs.filter((p) => rx.test(`${p.tittel} ${p.beskrivelse || ''}`)).slice(0, 40); }, [pubs, navn.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const aar = budsjett ? Object.keys(budsjett.aar).sort() : [];
  const graf: GrafSpec | null = budsjett && aar.length > 1 ? {
    id: `reg-virk-${orgnr}`, tittel: `${v.e.n}: utgifter i statsregnskapet`, undertittel: 'Millioner kroner per år', kilde: 'DFØ, statsregnskapet', form: 'stolpe', datatype: 'registerdata',
    merknad: bp ? `Regnskapet for ${bp.regnskapDelvis} er ikke komplett. Utgiftskapitler uten lånetransaksjoner.` : undefined,
    kategorier: aar, serier: [{ navn: 'Utgifter', farge: '#2F86B8', data: aar.map((a) => Math.round(budsjett.aar[a] / 100) / 10) }],
  } : null;
  const tilskudd = (budsjett?.poster || []).filter((p) => { const n = Number(p.slice(4)); return n >= 60 && n < 90; });
  return (
    <>
      <div className="lokale-filtre"><button className="knapp knapp--naken" onClick={lukk}>← Statsforvaltningen</button></div>
      <div className="dep-hode">
        <div>
          <span className="eyebrow">{virkTypeNavn(v)}</span>
          <h2 className="pa-tittel">{v.e.n}</h2>
          <p className="dempet liten-tekst">{[`Org.nr. ${orgnr}`, v.e.k, fe?.etablert && `Etablert ${fe.etablert.slice(0, 4)}`, fe?.forNavn && `tidligere navn: ${fe.forNavn}`].filter(Boolean).join(' · ')}{v.e.w && <> · <a href={v.e.w.startsWith('http') ? v.e.w : `https://${v.e.w}`} target="_blank" rel="noreferrer">Nettsted ↗</a></>}</p>
        </div>
      </div>
      <div className="stats kompakt">
        {v.e.a != null && <Stat tall={v.e.a.toLocaleString('nb-NO')} etikett="ansatte" hint="Enhetsregisteret" />}
        {budsjett && aar.length > 0 && <Stat tall={`${(budsjett.aar[aar[aar.length - 1]] / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} mrd. kr`} etikett={`utgifter i ${aar[aar.length - 1]}`} hint={bp?.regnskapDelvis === aar[aar.length - 1] ? 'delvis år' : 'statsregnskapet'} />}
        {fe?.tildelingsbrev.length ? <Stat tall={fe.tildelingsbrev.length} etikett="tildelingsbrev" hint={`${fe.tildelingsbrev[fe.tildelingsbrev.length - 1].aar}-${fe.tildelingsbrev[0].aar}`} /> : null}
      </div>
      <div className="rutenett-2">
        <div className="infoboks">
          <h3>Tilhørighet og styring</h3>
          <p>{dep ? <>Hører under <a href={`#regjering/etater/${dep.nokkel}`}>{dep.rent}</a>{v.e.eier ? ` (eierdepartement: ${v.e.eier})` : ''}.</> : 'Ikke knyttet til et departement i registrene.'}</p>
          {kjede.length > 1 && <p className="dempet liten-tekst">Plassering: {[...kjede].reverse().map((k, i) => <span key={k.nr}>{i ? ' › ' : ''}{sf.enheter[k.nr]?.t === 'departement' ? k.n : <a href={`#regjering/rforvaltning/${k.nr}`}>{k.n}</a>}</span>)} › {v.e.n}</p>}
          <p><strong>{v.tfNavn || TYPE_NAVN[v.type]}.</strong> {s.tekst}</p>
          {!v.tfNavn && <p className="dempet liten-tekst">Virksomhetstypen er avledet av organisasjonsform og navn i Enhetsregisteret.</p>}
          {fe?.cofog && <p className="dempet liten-tekst">Område (COFOG): {fe.cofog}</p>}
          {v.e.nk && <p className="dempet liten-tekst">Næring: {v.e.nk}</p>}
        </div>
        <div className="infoboks">
          <h3>Styringsdokumenter</h3>
          {fe?.tildelingsbrev.length ? <ul className="enkel-liste">{fe.tildelingsbrev.map((t) => <li key={t.aar}><a href={t.url} target="_blank" rel="noreferrer">Tildelingsbrev {t.aar} (PDF)</a></li>)}</ul> : <p className="dempet">{fdb?.oppdatert ? 'Ingen tildelingsbrev registrert i Forvaltningsdatabasen. Statsforetak, helseforetak og selskaper styres gjennom foretaksmøte eller generalforsamling.' : 'Tildelingsbrevene hentes fra Forvaltningsdatabasen ved neste ukentlige oppdatering.'}</p>}
          <p className="dempet liten-tekst">Årsrapporter og instrukser publiseres på virksomhetens nettsted og i DFØs oversikt over statlige årsrapporter; de hentes ikke automatisk.</p>
        </div>
      </div>
      {graf && <Graf spec={graf} />}
      {tilskudd.length > 0 && bp && (
        <Seksjon tittel="Tilskuddsordninger og overføringer virksomheten forvalter">
          <ul className="enkel-liste">{tilskudd.map((p) => <li key={p}>Kap. {postNr(p)} {bp.poster[p]?.n || ''} <span className="dempet">({bp.poster[p]?.kn || ''})</span></li>)}</ul>
          <p className="dempet liten-tekst">Poster 60-89 (overføringer) med utbetalinger fra virksomheten i statsregnskapet. Se detaljene under <a href="#okonomi/bpost">Økonomi › Søk i poster</a>.</p>
        </Seksjon>
      )}
      {fe?.endringer.length ? (
        <Seksjon tittel="Organisatoriske endringer">
          <ul className="tidslinje">{fe.endringer.map((x, i) => <li key={i}><time>{datoKort(x.dato)}</time><span className="dempet">{x.type}</span><span>{x.tekst || ''}</span></li>)}</ul>
        </Seksjon>
      ) : null}
      {under.length > 0 && (
        <Seksjon tittel={`Enheter under ${v.e.n} (${under.length})`}>
          <ul className="reg-virk-liste">{under.sort((a, b) => (b.e.a || 0) - (a.e.a || 0)).map((x) => <li key={x.orgnr}><a href={`#regjering/rforvaltning/${x.orgnr}`}>{x.e.n}</a> <span className="dempet liten-tekst">{[virkTypeNavn(x), x.e.a && `${x.e.a} ansatte`].filter(Boolean).join(' · ')}</span></li>)}</ul>
        </Seksjon>
      )}
      <Seksjon tittel={`Nevnt i regjeringens publiseringer (${omtalt.length})`}>
        <PubListe grupper={grupper(omtalt)} side={10} tom="Ingen publiseringer på regjeringen.no nevner virksomheten ved navn." />
      </Seksjon>
      <Kilde kilde="Brønnøysundregistrene (Enhetsregisteret), Forvaltningsdatabasen (Sikt), DFØ (statsregnskapet) og regjeringen.no" oppdatert={sf.oppdatert} />
    </>
  );
}
