'use client';
// Statsforvaltningen: hvordan staten er organisert. Alle statlige virksomheter fra Enhetsregisteret, organisasjonskart og
// offisiell tilknytningsform fra Forvaltningsdatabasen, budsjett fra statsregnskapet (DFØ) og publiseringer fra regjeringen.no.
import { useMemo, useState, type ReactNode } from 'react';
import { useData, Seksjon, Stat, Segment, useUnderside } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useBudsjettposter } from '../okonomi/felles';
import { postNr } from '../okonomi/budsjettdata';
import { slug } from './Ledelse';
import { useStatsforvaltning, useFdb, usePubliseringer, DEPER, depAvOrgnr, sokTreff, Laster, Kilde, CsvKnapp, lastNedCsv, datoKort, PubListe, grupper, type SfFil, type FdbFil, type FdbNode, type SfEnhet } from './felles';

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

export interface Node { id: string; n: string; orgnr?: string; tf?: number; type?: string; a?: number; lg?: string; c: Node[] }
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
/** Logo fra virksomhetens nettsted, ellers forbokstaver. */
export function VirkLogo({ e, str = 22 }: { e: SfEnhet; str?: number }) {
  const kort = (/\(([A-ZÆØÅ]{2,6})\)/.exec(e.n)?.[1] || e.n.split(/\s+/).filter((w) => /^[A-ZÆØÅ]/.test(w)).map((w) => w[0]).join('')).slice(0, 3);
  // eslint-disable-next-line @next/next/no-img-element
  return e.lg ? <img className="virk-logo" src={e.lg} alt="" width={str} height={str} loading="lazy" /> : <span className="virk-logo virk-logo--tekst" style={{ width: str, height: str, fontSize: Math.round(str * 0.36) }}>{kort}</span>;
}
export const virkTypeNavn = (v: Virk) => v.tfNavn || TYPE_NAVN[v.type] || v.type;

// ---------- Organisasjonskart (interaktivt tre) ----------
/** Treet under et departement: offisielt fra Forvaltningsdatabasen når det finnes, ellers fra overordnet enhet i Enhetsregisteret. */
export function byggTre(depOrgnr: string, sf: SfFil | null, fdb: FdbFil | null, medEmbetsverk = false): { rot: Node | null; kilde: 'fdb' | 'brreg' } {
  const tre = fdb?.departementer[depOrgnr]?.tre;
  if (tre) {
    // Avdelinger i departementet (tilknytningsform 10) er embetsverket; resten er underliggende virksomheter
    // Flere enheter i Forvaltningsdatabasen kan dele organisasjonsnummer (for eksempel «Helsedirektoratet» og
    // «Helsedirektoratet sentralt»). Ansatte fra Enhetsregisteret telles da bare på den første (øverste) enheten.
    const telt = new Set<string>();
    const conv = (x: FdbNode): Node[] => {
      const intern = x.tf === 10;
      const fe = fdb!.enheter[String(x.id)];
      const orgnr = fe?.orgnr.find((o) => sf?.enheter[o]);
      const forste = !!orgnr && !telt.has(orgnr);
      if (orgnr) telt.add(orgnr);
      const barn = (x.c || []).flatMap(conv);
      const node: Node = { id: String(x.id), n: x.n.trim(), orgnr, tf: x.tf, a: orgnr && forste ? sf?.enheter[orgnr]?.a : undefined, type: orgnr ? sf?.enheter[orgnr]?.t : undefined, lg: orgnr ? sf?.enheter[orgnr]?.lg : undefined, c: barn };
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
  const lag = (nr: string, dybde: number): Node => ({ id: nr, n: sf.enheter[nr]?.n || nr, orgnr: nr, type: sf.enheter[nr]?.t, a: sf.enheter[nr]?.a, lg: sf.enheter[nr]?.lg, c: dybde > 3 ? [] : (barnAv.get(nr) || []).map((b) => lag(b, dybde + 1)).sort((x, y) => (y.a || 0) - (x.a || 0)) });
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
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'kart', navn: 'Organisasjonskart' }, { id: 'alle', navn: 'Virksomheter' }, { id: 'omrade', navn: 'Ansvarsområder' }]} /></div>
      <Laster laster={laster} feil={feil} tekst="Henter statsforvaltningen …" />
      {sf && vis === 'kart' && <Kart sf={sf} fdb={fdb} />}
      {sf && vis === 'alle' && <Alle liste={liste} />}
      {sf && vis === 'omrade' && <Omrade liste={liste} />}
      {sf && <Kilde kilde={`${sf.kilde}${fdb?.oppdatert ? `; tilknytningsform, organisasjonskart og tildelingsbrev fra ${fdb.kilde}` : ''}`} oppdatert={sf.oppdatert}
        merknad={fdb?.oppdatert ? `Forvaltningsdatabasen sist hentet ${datoKort(fdb.oppdatert)}.` : 'Organisasjonskartene fra Forvaltningsdatabasen hentes ved neste ukentlige oppdatering. Til da vises kartet ut fra overordnet enhet i Enhetsregisteret, og virksomhetstypen er avledet av organisasjonsform og navn.'} />}
    </>
  );
}

// ---------- Organisasjonskart som diagram ----------
type Relasjon = 'adm' | 'eier' | 'annen';
const RELASJON: Record<Relasjon, { navn: string; tekst: string }> = {
  adm: { navn: 'Administrativ underordning', tekst: 'Forvaltningsorganer: del av staten, departementet har instruksjonsmyndighet' },
  eier: { navn: 'Eierstyring', tekst: 'Selskaper og foretak: styres gjennom generalforsamling eller foretaksmøte' },
  annen: { navn: 'Annen tilknytning', tekst: 'Stiftelser, domstoler og uavhengige organer' },
};
const relasjon = (n: Node): Relasjon => { const g = styring(n.tf, n.type).gruppe; return g === 'Statlig eierskap' ? 'eier' : g === 'Forvaltningsorgan' ? 'adm' : 'annen'; };
/** Fargegruppe etter virksomhetstype. */
const FARGEGRUPPE: [string, string, (n: Node) => boolean][] = [
  ['Direktorat', '#1F5F8B', (n) => n.type === 'direktorat' || /direktorat/i.test(n.n)],
  ['Tilsyn', '#6B4FA0', (n) => n.type === 'tilsyn' || /tilsyn/i.test(n.n)],
  ['Nemnd, råd og ombud', '#8A6D1F', (n) => n.type === 'nemnd' || /nemnd|ombud|\brådet\b/i.test(n.n)],
  ['Selskap og foretak', '#C2410C', (n) => relasjon(n) === 'eier'],
  ['Stiftelse og uavhengig', '#2E8B57', (n) => relasjon(n) === 'annen'],
  ['Annet forvaltningsorgan', '#5A87A8', () => true],
];
const farge = (n: Node) => FARGEGRUPPE.find(([, , t]) => t(n))!;

function OrgDiagram({ rot }: { rot: Node }) {
  const [apne, setApne] = useState<Set<string>>(new Set());
  const bytt = (id: string) => setApne((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const grupper = (['adm', 'eier', 'annen'] as Relasjon[]).map((r) => ({ r, l: rot.c.filter((n) => relasjon(n) === r).sort((a, b) => (b.a || 0) - (a.a || 0) || a.n.localeCompare(b.n, 'nb')) })).filter((g) => g.l.length);
  const Boks = ({ n, niva }: { n: Node; niva: number }): ReactNode => {
    const [navn, f] = farge(n);
    return (
      <div className={`orgd-boks niva-${Math.min(niva, 2)}`} style={{ borderLeftColor: f }}>
        <div className="orgd-boks-hode">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {n.lg && <img className="virk-logo orgd-logo" src={n.lg} alt="" width={22} height={22} loading="lazy" />}
          {n.orgnr ? <a href={`#regjering/rforvaltning/${n.orgnr}`}>{n.n}</a> : <span>{n.n}</span>}
          <span className="dempet liten-tekst">{[navn, n.a && `${n.a.toLocaleString('nb-NO')} ansatte`].filter(Boolean).join(' · ')}</span>
        </div>
        {n.c.length > 0 && <button className="lenkeknapp liten" aria-expanded={apne.has(n.id)} onClick={() => bytt(n.id)}>{apne.has(n.id) ? 'Skjul enheter' : `${n.c.length} enheter under`}</button>}
        {apne.has(n.id) && <div className="orgd-under">{n.c.map((c) => <Boks key={c.id} n={c} niva={niva + 1} />)}</div>}
      </div>
    );
  };
  return (
    <div className="orgd">
      <div className="orgd-rot"><strong>{rot.n}</strong><span className="dempet liten-tekst">{tellNoder(rot) - 1} enheter i alt</span></div>
      {grupper.map(({ r, l }) => (
        <section key={r} className={`orgd-gren orgd-${r}`}>
          <h4 className="orgd-gren-tittel" title={RELASJON[r].tekst}>{RELASJON[r].navn} <span className="dempet">({l.length})</span></h4>
          <div className="orgd-rutenett">{l.map((n) => <Boks key={n.id} n={n} niva={0} />)}</div>
        </section>
      ))}
      <div className="orgd-legende liten-tekst">
        {FARGEGRUPPE.map(([navn, f]) => <span key={navn}><i className="prikk" style={{ background: f }} /> {navn}</span>)}
        <span className="orgd-linje adm">Administrativ underordning</span><span className="orgd-linje eier">Eierstyring</span><span className="orgd-linje annen">Annen tilknytning</span>
      </div>
    </div>
  );
}

function Kart({ sf, fdb }: { sf: SfFil; fdb: FdbFil | null }) {
  const [dep, setDep] = useState(DEPER.find((d) => d.kort === 'HOD')?.orgnr || DEPER[0].orgnr!);
  const [form, setForm] = useState<'diagram' | 'tre'>('diagram');
  const d = depAvOrgnr(dep)!;
  const { rot, kilde } = useMemo(() => byggTre(dep, sf, fdb), [dep, sf, fdb]);
  const ansatte: GrafSpec | null = useMemo(() => {
    if (!rot) return null;
    const flat: Node[] = []; const sett = new Set<string>();
    const g = (n: Node) => { if (n !== rot && n.a && !(n.orgnr && sett.has(n.orgnr))) { flat.push(n); if (n.orgnr) sett.add(n.orgnr); } n.c.forEach(g); }; g(rot);
    const topp = flat.sort((a, b) => (b.a || 0) - (a.a || 0)).slice(0, 10);
    if (topp.length < 3) return null;
    return { id: `reg-ansatte-${d.kort}`, tittel: `Største virksomheter under ${d.rent}`, undertittel: 'Antall ansatte i Enhetsregisteret, hver virksomhet telt én gang', kilde: 'Brønnøysundregistrene', form: 'liggende', datatype: 'registerdata', kategorier: topp.map((n) => n.n), serier: [{ navn: 'Ansatte', farge: '#8A877F', data: topp.map((n) => n.a!) }] };
  }, [rot, d]);
  const kildeTekst = kilde === 'fdb' ? 'Forvaltningsdatabasen (Sikt) og Enhetsregisteret' : 'Enhetsregisteret, overordnet enhet (Brønnøysundregistrene)';
  return (
    <>
      <div className="st-filter reg-filter">
        <label className="velger"><span className="eyebrow">Departement</span>
          <select value={dep} onChange={(e) => setDep(e.target.value)}>{DEPER.filter((x) => x.orgnr).map((x) => <option key={x.orgnr} value={x.orgnr}>{x.rent}</option>)}</select>
        </label>
        <Segment etikett="Visning" verdi={form} sett={setForm} valg={[{ id: 'diagram', navn: 'Organisasjonskart' }, { id: 'tre', navn: 'Trevisning' }]} />
        <a className="lenkeknapp" href={`#regjering/etater/${d.nokkel}`}>Åpne departementsprofilen ›</a>
      </div>
      {!rot || !rot.c.length ? <p className="tomt">Ingen underliggende virksomheter registrert.</p> : form === 'diagram' ? <OrgDiagram rot={rot} /> : <OrgKart rot={rot} koder={fdb?.koder} tittel={`Underliggende virksomheter: ${d.rent}`} kilde={kildeTekst} />}
      {form === 'diagram' && rot && <p className="dempet liten-tekst">Kilde: {kildeTekst}. Relasjonen er utledet av tilknytningsformen. Klikk på en virksomhet for profilen.</p>}
      {ansatte && <details className="sekundaer"><summary>Største virksomheter etter ansatte</summary><Graf spec={ansatte} /></details>}
    </>
  );
}

function Alle({ liste }: { liste: Virk[] }) {
  const bp = useBudsjettposter();
  const [sok, setSok] = useState('');
  const [type, setType] = useState('');
  const [dep, setDep] = useState('');
  const [gruppe, setGruppe] = useState('');
  const [sort, setSort] = useState<'navn' | 'budsjett' | 'ansatte'>('navn');
  const [antall, setAntall] = useState(60);
  const budsjett = (orgnr: string) => { const b = bp?.virksomheter[orgnr]; if (!b) return null; const a = Object.keys(b.aar).filter((x) => x !== bp!.regnskapDelvis).sort().pop(); return a ? { aar: a, v: b.aar[a] } : null; };
  const typer = useMemo(() => [...new Set(liste.map(virkTypeNavn))].sort(), [liste]);
  const vis = useMemo(() => liste.filter((v) => v.type !== 'departement' && (!type || virkTypeNavn(v) === type) && (!dep || v.dep === dep) && (!gruppe || styring(v.tf, v.type).gruppe === gruppe) && sokTreff(`${v.e.n} ${v.e.nk || ''} ${v.cofog || ''} ${v.e.l || ''}`, sok))
    .sort((a, b) => sort === 'ansatte' ? (b.e.a || 0) - (a.e.a || 0) : sort === 'budsjett' ? (budsjett(b.orgnr)?.v || 0) - (budsjett(a.orgnr)?.v || 0) : a.e.n.localeCompare(b.e.n, 'nb')), [liste, sok, type, dep, gruppe, sort, bp]); // eslint-disable-line react-hooks/exhaustive-deps
  const bAar = bp ? String(Number(bp.regnskapDelvis) - 1) : '';
  return (
    <>
      <div className="st-filter reg-filter">
        <label className="velger st-sok"><span className="eyebrow">Søk</span><input type="search" value={sok} placeholder="Navn, leder, næring eller område" onChange={(e) => setSok(e.target.value)} /></label>
        <label className="velger"><span className="eyebrow">Departement</span><select value={dep} onChange={(e) => setDep(e.target.value)}><option value="">Alle</option>{DEPER.filter((x) => x.orgnr).map((x) => <option key={x.orgnr} value={x.orgnr}>{x.rent}</option>)}</select></label>
        <label className="velger"><span className="eyebrow">Virksomhetstype</span><select value={type} onChange={(e) => setType(e.target.value)}><option value="">Alle typer</option>{typer.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
        <label className="velger"><span className="eyebrow">Styring</span><select value={gruppe} onChange={(e) => setGruppe(e.target.value)}><option value="">Alle</option>{['Forvaltningsorgan', 'Statlig eierskap', 'Uavhengig', 'Selvstendig'].map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <label className="velger"><span className="eyebrow">Sorter</span><select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}><option value="navn">Navn</option><option value="budsjett">Budsjett</option><option value="ansatte">Ansatte</option></select></label>
      </div>
      <div className="rad-hoyre"><span className="dempet liten-tekst">{vis.length} virksomheter</span> <CsvKnapp onClick={() => lastNedCsv('statlige-virksomheter', ['Org.nr.', 'Virksomhet', 'Type', 'Styring', 'Departement', 'Leder', 'Utgifter (mill. kr)', 'Budsjettår', 'Ansatte', 'Nettsted'], vis.map((v) => { const b = budsjett(v.orgnr); return [v.orgnr, v.e.n, virkTypeNavn(v), styring(v.tf, v.type).gruppe, depAvOrgnr(v.dep)?.rent, v.e.l, b ? Math.round(b.v / 1000) : '', b?.aar, v.e.a, v.e.w]; }))} /></div>
      <div className="tabell-ramme">
        <table className="tabell kompakt">
          <thead><tr><th>Virksomhet</th><th>Type</th><th>Departement</th><th>Leder</th><th className="tall">Utgifter</th><th className="tall">Ansatte</th></tr></thead>
          <tbody>{vis.slice(0, antall).map((v) => { const b = budsjett(v.orgnr); const dp = depAvOrgnr(v.dep); return (
            <tr key={v.orgnr} className="klikkbar" onClick={() => { location.hash = `regjering/rforvaltning/${v.orgnr}`; }}>
              <td><span className="virk-navn"><VirkLogo e={v.e} /><a href={`#regjering/rforvaltning/${v.orgnr}`}>{v.e.n}</a></span></td><td className="dempet">{virkTypeNavn(v)}</td>
              <td>{dp ? dp.kort : <span className="dempet">{v.e.s === '6100' ? 'ikke knyttet' : 'utenfor'}</span>}</td>
              <td>{v.e.l || ''}</td>
              <td className="tall nowrap">{b ? `${(b.v / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} mrd.` : ''}</td>
              <td className="tall">{v.e.a?.toLocaleString('nb-NO') ?? ''}</td>
            </tr>); })}</tbody>
        </table>
      </div>
      {antall < vis.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 200)}>Vis flere ({vis.length - antall} igjen)</button>}
      <p className="dempet liten-tekst">Leder: daglig leder i Enhetsregisteret. Utgifter: statsregnskapet (DFØ), siste hele år{bAar ? ` (normalt ${bAar})` : ''}, kroner i milliarder. Ansatte: Enhetsregisteret.</p>
    </>
  );
}

/** Ansvarsområder: søk på et fagområde og se departementer, avdelinger, direktorater, tilsyn og personer med kilde. */
function Omrade({ liste }: { liste: Virk[] }) {
  const { data } = useData();
  const { d: fdb } = useFdb();
  const [omr, setOmr] = useState('helse');
  const [sok, setSok] = useState('');
  const ordRx = sok.trim().length >= 3 ? new RegExp(sok.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  const deper = ordRx ? DEPER.filter((d) => ordRx.test(`${d.rent} ${d.rolle || ''}`)) : DEPER.filter((d) => d.kat.includes(omr));
  const avdelinger = useMemo(() => {
    if (!fdb) return [];
    const ut: { n: string; dep: typeof DEPER[number] }[] = [];
    for (const d of DEPER) {
      const tre = d.orgnr ? fdb.departementer[d.orgnr]?.tre : undefined;
      const g = (x: FdbNode) => { if (x !== tre && x.tf === 10 && (ordRx ? ordRx.test(x.n) : d.kat.includes(omr))) ut.push({ n: x.n.trim(), dep: d }); (x.c || []).forEach(g); };
      if (tre) g(tre);
    }
    return ordRx ? ut : ut.filter((a) => /avdeling/i.test(a.n));
  }, [fdb, omr, sok]); // eslint-disable-line react-hooks/exhaustive-deps
  const treff = useMemo(() => liste.filter((v) => v.type !== 'departement' && (ordRx ? ordRx.test(`${v.e.n} ${v.e.nk || ''} ${v.cofog || ''}`) : (deper.some((d) => d.orgnr === v.dep) || (v.cofog && COFOG[omr]?.test(v.cofog))))).sort((a, b) => (b.e.a || 0) - (a.e.a || 0)), [liste, omr, sok, deper]); // eslint-disable-line react-hooks/exhaustive-deps
  const direktorater = treff.filter((v) => v.type === 'direktorat' || v.type === 'tilsyn' || /direktorat|tilsyn/i.test(v.e.n));
  const andre = treff.filter((v) => !direktorater.includes(v));
  const personer = (data.hod?.personer || []).filter((p) => deper.some((d) => (p.departement || '').startsWith(d.rent)) && (p.statsraad || !p.radgiver)).sort((a, b) => Number(!!b.statsraad) - Number(!!a.statsraad));
  const Virkliste = ({ l }: { l: Virk[] }) => <ul className="reg-virk-liste">{l.slice(0, 40).map((v) => <li key={v.orgnr}><a href={`#regjering/rforvaltning/${v.orgnr}`}>{v.e.n}</a> <span className="dempet liten-tekst">{[virkTypeNavn(v), depAvOrgnr(v.dep)?.kort, v.e.l && `leder ${v.e.l}`].filter(Boolean).join(' · ')}</span></li>)}</ul>;
  return (
    <>
      <div className="st-filter reg-filter">
        <label className="velger st-sok"><span className="eyebrow">Fagområde</span><input type="search" value={sok} placeholder="For eksempel «legemidler», «fiske», «vei» eller «personvern»" onChange={(e) => setSok(e.target.value)} /></label>
        {!ordRx && <label className="velger"><span className="eyebrow">Eller politikkområde</span><select value={omr} onChange={(e) => setOmr(e.target.value)}>{data.taksonomi.kategorier.filter((k) => k.id !== 'kontroll').map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}</select></label>}
      </div>
      <div className="ansvar-rutenett">
        <section className="pa-kort">
          <h3 className="pa-kort-tittel">Departementer ({deper.length})</h3>
          {deper.length ? <ul className="reg-virk-liste">{deper.map((d) => <li key={d.nokkel}><a href={`#regjering/etater/${d.nokkel}`}>{d.rent}</a>{d.rolle && <span className="dempet liten-tekst"> {d.rolle}</span>}</li>)}</ul> : <p className="tomt">Ingen departementer nevner fagområdet i ansvarsbeskrivelsen.</p>}
          <p className="dempet liten-tekst">Kilde: departementenes ansvarsbeskrivelse (regjeringen.no){ordRx ? '' : ' og dashbordets kobling mellom departement og politikkområde'}.</p>
        </section>
        <section className="pa-kort">
          <h3 className="pa-kort-tittel">Politisk ledelse ({personer.length})</h3>
          {personer.length ? <ul className="reg-virk-liste">{personer.slice(0, 12).map((p) => <li key={p.navn + p.rolle}><a href={`#regjering/rledelse/${slug(p.navn)}`}>{p.navn}</a> <span className="dempet liten-tekst">{p.rolle}</span></li>)}</ul> : <p className="tomt">Ingen.</p>}
          <p className="dempet liten-tekst">Kilde: regjeringen.no. Statsråder og statssekretærer i departementene over.</p>
        </section>
        <section className="pa-kort">
          <h3 className="pa-kort-tittel">Avdelinger i departementene ({avdelinger.length})</h3>
          {avdelinger.length ? <ul className="reg-virk-liste">{avdelinger.slice(0, 25).map((a, i) => <li key={i}>{a.n} <span className="dempet liten-tekst">{a.dep.kort}</span></li>)}</ul> : <p className="tomt">{fdb?.oppdatert ? 'Ingen avdelinger med dette i navnet.' : 'Avdelingene hentes fra Forvaltningsdatabasen.'}</p>}
          <p className="dempet liten-tekst">Kilde: Forvaltningsdatabasen (Sikt). Søket gjelder avdelingsnavnet.</p>
        </section>
        <section className="pa-kort">
          <h3 className="pa-kort-tittel">Direktorater og tilsyn ({direktorater.length})</h3>
          {direktorater.length ? <Virkliste l={direktorater} /> : <p className="tomt">Ingen.</p>}
          <p className="dempet liten-tekst">Kilde: Enhetsregisteret og Forvaltningsdatabasen (navn, næring og COFOG-område).</p>
        </section>
      </div>
      {andre.length > 0 && <details className="sekundaer"><summary>Andre virksomheter på området ({andre.length})</summary><Virkliste l={andre} /></details>}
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
        <VirkLogo e={v.e} str={56} />
        <div>
          <span className="eyebrow">{virkTypeNavn(v)}</span>
          <h2 className="pa-tittel">{v.e.n}</h2>
          {v.e.l && <p>Leder: <strong>{v.e.l}</strong> <span className="dempet liten-tekst">(daglig leder i Enhetsregisteret)</span></p>}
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
          <h3>Mandat, tilhørighet og styring</h3>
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
