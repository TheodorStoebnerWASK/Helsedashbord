'use client';
// Marked for WA Maritim og WA Kritisk infrastruktur, bygd som markedssiden i WA Helse: kategorier øverst, de største
// selskapene rangert med tall fra Brønnøysund, graf ved siden av og detaljer når man klikker. Vinkel, merknad,
// kontakter og notater lagres privat i kundelagringen.
import { useEffect, useMemo, useState } from 'react';
import { Segment, Seksjon, Stat, useData } from '../felles';
import { Graf } from '../Graf';
import { useLat } from './Innspill';
import { useKunder, Notater, IkkeAktivert } from './kunder';
import { KontaktListe, FASE_NAVN, FASE_FARGE } from './KundeKontakter';
import { Logo } from './Marked';
import { SammenlignSelskaper } from './SammenlignSelskaper';
import { useHusk } from '../husk';
import { S, api, SEKTORER } from '@/lib/sektor';
import { erOffentlig, type SektorKategori } from '@/lib/sektorMarked';
import type { KundeInfo, MarkedData, Selskap } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';

type Data = MarkedData & { kategorier: SektorKategori[]; oppdatert?: string };
const KILDE = 'Kilde: Brønnøysundregistrene (Enhetsregisteret og Regnskapsregisteret). Bearbeidet av Wergeland Apenes.';
const mill = (n?: number | null) => (n == null ? '–' : `${(n / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: Math.abs(n) >= 1e10 ? 0 : 1 })} mill.`);
type Sort = 'omsetning' | 'ansatte' | 'resultat' | 'navn';
const SORTER: { id: Sort; navn: string }[] = [{ id: 'omsetning', navn: 'Omsetning' }, { id: 'ansatte', navn: 'Ansatte' }, { id: 'resultat', navn: 'Resultat' }, { id: 'navn', navn: 'Navn' }];
const verdi = (s: Selskap, sort: Sort) => sort === 'omsetning' ? s.omsetningNok ?? -Infinity : sort === 'ansatte' ? s.ansatte ?? -Infinity : (s.regnskap?.[0]?.resultat ?? -Infinity);
const EIERSKAP = [
  { id: '', navn: 'Alle eierformer' }, { id: 'offentlig', navn: 'Offentlig eid' }, { id: 'privat', navn: 'Privat' },
  { id: 'bors', navn: 'Børsnotert' }, { id: 'org', navn: 'Organisasjoner' },
];
const passer = (e: string, s: Selskap) => !e
  || (e === 'offentlig' ? erOffentlig(s.eierskap)
    : e === 'bors' ? /børs/i.test(s.eierskap || '')
      : e === 'org' ? /organisasjon|forening|klynge/i.test(s.eierskap || '') || /^(FLI|BA|ORGL|STI)$/.test(s.form || '')
        : /privat|familie/i.test(s.eierskap || ''));

export function MarkedSektor({ visning = 'selskaper' }: { visning?: 'selskaper' | 'sammenlign' }) {
  const { data, feil } = useLat<Data>(api('marked'));
  if (feil) return <p className="feilmelding">Kunne ikke laste markedslisten.</p>;
  if (!data) return <p className="laster"><span className="spinner" /> Laster selskaper …</p>;
  if (visning === 'sammenlign') return <SammenlignSelskaper marked={data} acc={null} />;
  return <Selskaper data={data} />;
}

function Selskaper({ data }: { data: Data }) {
  const { katFarge } = useData();
  const { data: kunder } = useKunder();
  const [kat, setKat] = useHusk(`${S().id}.marked.kategori`, data.kategorier[0]?.id || '');
  const [under, setUnder] = useState('');
  const [sort, setSort] = useHusk<Sort>(`${S().id}.marked.sort`, 'omsetning');
  const [eier, setEier] = useHusk(`${S().id}.marked.eier`, '');
  const [q, setQ] = useState('');
  const [apen, setApen] = useState<string | null>(null);
  const [panel, setPanel] = useState<Selskap | null>(null);
  const k = (s: Selskap): KundeInfo | undefined => kunder?.kunder[s.nokkel];
  const aktiv = data.kategorier.find((x) => x.id === kat) || data.kategorier[0];
  const sok = q.trim().toLowerCase();

  const liste = useMemo(() => {
    const l = data.selskaper.filter((s) => (sok ? true : s.sektor === aktiv?.id) && (!under || sok || s.under === under) && passer(eier, s)
      && (!sok || `${s.navn} ${s.offisieltNavn || ''} ${s.om || ''} ${s.under || ''} ${s.kommune || ''}`.toLowerCase().includes(sok)));
    return l.sort((a, b) => sort === 'navn' ? a.navn.localeCompare(b.navn, 'nb') : verdi(b, sort) - verdi(a, sort) || a.navn.localeCompare(b.navn, 'nb'));
  }, [data, aktiv, under, eier, sok, sort]);

  const spec: GrafSpec | null = useMemo(() => {
    const topp = liste.filter((s) => s.omsetningNok).sort((a, b) => b.omsetningNok! - a.omsetningNok!).slice(0, 15);
    if (topp.length < 2) return null;
    const aar = topp[0]?.regnskap?.[0]?.aar;
    const navn = sok ? `søk på «${q.trim()}»` : under || aktiv?.navn;
    return {
      id: `${S().id}-marked-oms-${aktiv?.id}-${under}`, tittel: `Største selskaper i Norge: ${navn}`, undertittel: `Driftsinntekter ${aar || ''}, millioner kroner`, form: 'liggende', enhet: 'mill. kr', kilde: KILDE,
      kategorier: topp.map((s) => s.navn), serier: [{ navn: 'Omsetning', data: topp.map((s) => Math.round(s.omsetningNok! / 1e6)), farge: katFarge('') }],
    };
  }, [liste, aktiv, under, sok, q, katFarge]);

  const offentlige = liste.filter((s) => erOffentlig(s.eierskap)).length;
  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Kategori" verdi={aktiv?.id || ''} sett={(v) => { setKat(v); setUnder(''); setApen(null); setQ(''); }} valg={data.kategorier.map((x) => ({ id: x.id, navn: x.navn }))} />
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Sorter" verdi={sort} sett={setSort} valg={SORTER} />
        {aktiv && aktiv.under.length > 1 && (
          <label className="velger">
            <span className="eyebrow">Underkategori</span>
            <select value={under} onChange={(e) => setUnder(e.target.value)}>
              <option value="">Alle ({data.selskaper.filter((s) => s.sektor === aktiv.id).length})</option>
              {aktiv.under.map((u) => <option key={u.navn} value={u.navn}>{u.navn} ({data.selskaper.filter((s) => s.sektor === aktiv.id && s.under === u.navn).length})</option>)}
            </select>
          </label>
        )}
        <label className="velger">
          <span className="eyebrow">Eierskap</span>
          <select value={eier} onChange={(e) => setEier(e.target.value)}>{EIERSKAP.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
        </label>
        <input className="sokefelt" type="search" placeholder="Søk i alle kategorier" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søk i markedslisten" />
      </div>
      {!sok && (aktiv?.om || aktiv?.vinkler) && (
        <p className="ingress liten">{aktiv.om}{aktiv.vinkler && <><br /><span className="dempet">Politiske inngangsvinkler: {aktiv.vinkler}</span></>}</p>
      )}
      <div className="stats kompakt">
        <Stat tall={liste.length} etikett="selskaper" hint={offentlige ? `${offentlige} offentlig eid` : undefined} />
        <Stat tall={liste.reduce((a, s) => a + (s.ansatte || 0), 0).toLocaleString('nb-NO')} etikett="ansatte i Norge" />
        <Stat tall={`${Math.round(liste.reduce((a, s) => a + (s.omsetningNok || 0), 0) / 1e9).toLocaleString('nb-NO')} mrd.`} etikett="samlet omsetning" />
        <Stat tall={liste.filter((s) => k(s)?.fase).length} etikett="i pitch hos WA" />
      </div>
      {kunder && !kunder.aktivert && <IkkeAktivert />}
      <div className="rutenett-sidepanel">
        <Seksjon tittel={sok ? `Søk: ${q.trim()}` : under || aktiv?.navn || ''}>
          {liste.length === 0 ? <p className="tomt">Ingen treff.</p> : (
            <ul className="selskaper">
              {liste.map((s, i) => {
                const r = s.regnskap?.[0];
                const forrige = s.regnskap?.[1];
                const vekst = r?.omsetning && forrige?.omsetning ? (r.omsetning / forrige.omsetning - 1) * 100 : null;
                const f = k(s)?.fase;
                return (
                  <li key={s.nokkel} className={apen === s.nokkel ? 'apen' : ''}>
                    <button className="selskap-rad" onClick={() => setApen(apen === s.nokkel ? null : s.nokkel)} aria-expanded={apen === s.nokkel}>
                      <span className="nr">{i + 1}</span>
                      <Logo s={s} />
                      <span className="selskap-navn"><strong>{s.navn}</strong><span className="dempet liten-tekst">{[s.under, s.kommune].filter(Boolean).join(' · ')}</span></span>
                      <span className="tall"><b>{s.ansatte?.toLocaleString('nb-NO') ?? '–'}</b><span>ansatte</span></span>
                      <span className="tall"><b>{mill(r?.omsetning)}{r && r.valuta !== 'NOK' ? ` ${r.valuta}` : ''}</b><span>omsetning {r?.aar || ''}{vekst !== null && <em className={vekst >= 0 ? 'opp' : 'ned'}> {vekst >= 0 ? '+' : ''}{vekst.toFixed(0)} %</em>}</span></span>
                      <span className="tall"><b>{mill(r?.resultat)}</b><span>årsresultat</span></span>
                      <span className="tall">{f ? <><b><i className="prikk" style={{ background: FASE_FARGE[f] }} /> {FASE_NAVN[f]}</b><span>pitch</span></> : <><b>{(s.eierskap || '').split(/[/(,;]/)[0].trim()}</b><span>{s.eierskap ? 'eierskap' : ''}</span></>}</span>
                    </button>
                    {apen === s.nokkel && <Detalj s={s} kategori={data.kategorier.find((x) => x.id === s.sektor)} k={k(s)} visPanel={() => setPanel(s)} />}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="dempet liten-tekst">Tall for det norske selskapet (ikke konsernet globalt), fra siste innleverte årsregnskap{data.oppdatert ? `, hentet ${new Date(data.oppdatert).toLocaleDateString('nb-NO')}` : ''}. Kommunale foretak og etater leverer ofte ikke regnskap til Regnskapsregisteret. Listen redigeres i <code>config/{S().id}/selskaper.json</code>.</p>
        </Seksjon>
        <aside>{spec && <Graf spec={spec} />}</aside>
      </div>
      {panel && <SelskapPanel s={panel} kategori={data.kategorier.find((x) => x.id === panel.sektor)} lukk={() => setPanel(null)} />}
    </>
  );
}

function Detalj({ s, kategori, k, visPanel }: { s: Selskap; kategori?: SektorKategori; k?: KundeInfo; visPanel: () => void }) {
  const underInfo = kategori?.under.find((u) => u.navn === s.under);
  const vinkler = underInfo?.vinkler || kategori?.vinkler;
  return (
    <div className="selskap-detalj">
      <div className="rutenett-2">
        <div>
          <p className="dempet liten-tekst">
            {s.offisieltNavn || s.navn} · org.nr. {s.orgnr}{s.form ? ` · ${s.form}` : ''}{s.kommune ? ` · ${s.kommune}` : ''}{s.stiftet ? ` · stiftet ${s.stiftet.slice(0, 4)}` : ''}<br />
            {s.bransje}{s.bransje && <br />}
            {s.ledelse?.dagligLeder && <>Daglig leder: {s.ledelse.dagligLeder}<br /></>}
            {s.ledelse?.styreleder && <>Styreleder: {s.ledelse.styreleder}<br /></>}
            <a href={`https://virksomhet.brreg.no/nb/oppslag/enheter/${s.orgnr}`} target="_blank" rel="noreferrer">Brønnøysund</a>
            {s.hjemmeside && <> · <a href={s.hjemmeside.startsWith('http') ? s.hjemmeside : `https://${s.hjemmeside}`} target="_blank" rel="noreferrer">Nettsted</a></>}
          </p>
          {s.regnskap?.length ? (
            <table className="tabell">
              <thead><tr><th>År</th><th>Omsetning</th><th>Driftsresultat</th><th>Årsresultat</th></tr></thead>
              <tbody>{s.regnskap.map((r) => <tr key={r.aar}><td>{r.aar}</td><td>{mill(r.omsetning)} {r.valuta !== 'NOK' ? r.valuta : ''}</td><td>{mill(r.driftsresultat)}</td><td>{mill(r.resultat)}</td></tr>)}</tbody>
            </table>
          ) : <p className="dempet liten-tekst">Ingen regnskap i Regnskapsregisteret. Kommunale foretak og etater rapporterer ofte gjennom kommunen.</p>}
        </div>
        <div>
          {s.om && <><h4 className="eyebrow">Kort om</h4><p>{s.om}</p></>}
          {s.eierskap && <p className="liten-tekst"><b>Eierskap:</b> {s.eierskap}</p>}
          {vinkler && <><h4 className="eyebrow">Politiske inngangsvinkler</h4><p className="liten-tekst">{vinkler}</p></>}
          <h4 className="eyebrow">Hos WA</h4>
          <p className="liten-tekst">
            {k?.fase ? <><i className="prikk" style={{ background: FASE_FARGE[k.fase] }} /> {FASE_NAVN[k.fase]}{k.ansvarlig ? ` · ${k.ansvarlig}` : ''}</> : 'Ikke i pitch ennå.'}
            {k?.vinkel && <><br /><b>Vinkel:</b> {k.vinkel}</>}
          </p>
          <button className="knapp" onClick={visPanel}>Vinkel, kontakter og notater</button>
        </div>
      </div>
    </div>
  );
}

function SelskapPanel({ s, kategori, lukk }: { s: Selskap; kategori?: SektorKategori; lukk: () => void }) {
  const { data, lagre } = useKunder();
  const k = data?.kunder[s.nokkel];
  const [vinkel, setVinkel] = useState('');
  const [merknad, setMerknad] = useState('');
  useEffect(() => { setVinkel(k?.vinkel || ''); setMerknad(k?.merknad || ''); }, [s.nokkel, k?.vinkel, k?.merknad]);
  useEffect(() => { const esc = (e: KeyboardEvent) => e.key === 'Escape' && lukk(); addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, [lukk]);
  const underInfo = kategori?.under.find((u) => u.navn === s.under);
  return (
    <div className="panel-bakgrunn" onClick={lukk}>
      <aside className="panel" role="dialog" aria-label={s.navn} onClick={(e) => e.stopPropagation()}>
        <button className="panel-lukk" onClick={lukk} aria-label="Lukk">×</button>
        <p className="eyebrow">{kategori?.navn}{s.under ? ` › ${s.under}` : ''}</p>
        <h2 style={{ font: 'var(--type-display-3)', margin: 'var(--space-2) 0' }}>{s.navn}</h2>
        <p>{[s.kommune, s.eierskap].filter(Boolean).join(' · ')}</p>
        {s.om && <p>{s.om}</p>}
        {s.ogsaI && <p className="dempet liten-tekst">Står også i markedslisten for {SEKTORER[s.ogsaI as 'maritim' | 'kritisk']?.navn}. Pitchstatus og notater føres hver for seg.</p>}
        {(s.orgnr || s.regnskap?.length) && (
          <>
            <h3>Fra Brønnøysund</h3>
            <p className="liten-tekst">
              {[s.offisieltNavn, s.orgnr && `org.nr. ${s.orgnr}`, s.ansatte != null && `${s.ansatte.toLocaleString('nb-NO')} ansatte`, s.stiftet && `stiftet ${s.stiftet.slice(0, 4)}`].filter(Boolean).join(' · ')}
              {s.ledelse?.dagligLeder && <><br />Daglig leder: {s.ledelse.dagligLeder}</>}
              {s.ledelse?.styreleder && <><br />Styreleder: {s.ledelse.styreleder}</>}
              {s.bransje && <><br />Bransje: {s.bransje}</>}
            </p>
            {!!s.regnskap?.length && (
              <table className="tabell"><thead><tr><th>År</th><th className="hoyre">Omsetning</th><th className="hoyre">Driftsresultat</th><th className="hoyre">Årsresultat</th></tr></thead>
                <tbody>{s.regnskap.map((r) => <tr key={r.aar}><td>{r.aar}</td><td className="hoyre">{mill(r.omsetning)}{r.valuta !== 'NOK' ? ` ${r.valuta}` : ''}</td><td className="hoyre">{mill(r.driftsresultat)}</td><td className="hoyre">{mill(r.resultat)}</td></tr>)}</tbody>
              </table>
            )}
            {s.orgnr && <p className="liten-tekst"><a href={`https://virksomhet.brreg.no/nb/oppslag/enheter/${s.orgnr}`} target="_blank" rel="noreferrer">Brønnøysundregistrene ↗</a></p>}
          </>
        )}
        {(underInfo?.vinkler || kategori?.vinkler) && <p className="liten-tekst"><b>Politiske inngangsvinkler for {underInfo?.vinkler ? s.under?.toLowerCase() : 'kategorien'}:</b> {underInfo?.vinkler || kategori?.vinkler}</p>}
        <h3>Pitch</h3>
        {k?.fase ? <p><span className="merke"><span className="prikk" style={{ background: FASE_FARGE[k.fase] }} />{FASE_NAVN[k.fase]}</span>{k.ansvarlig && <> · Ansvarlig: {k.ansvarlig}</>}{k.kommentar && <> · {k.kommentar}</>}</p>
          : <p className="dempet liten-tekst">Ikke i pitch ennå. <button className="lenkeknapp" onClick={() => lagre(s.nokkel, { felt: { status: 'prospekt', fase: 'aktuell' } })}>Legg til i Pitch</button></p>}
        <label className="felt">
          <span>Mulig vinkel</span>
          <textarea rows={2} value={vinkel} placeholder="Hvilken sak eller vinkel kan vi gå inn med?" onChange={(e) => setVinkel(e.target.value)} onBlur={() => vinkel !== (k?.vinkel || '') && lagre(s.nokkel, { felt: { vinkel } })} />
        </label>
        <label className="felt">
          <span>Merknad</span>
          <textarea rows={2} value={merknad} placeholder="For eksempel konflikt med eksisterende kunder eller usikkert eierskap" onChange={(e) => setMerknad(e.target.value)} onBlur={() => merknad !== (k?.merknad || '') && lagre(s.nokkel, { felt: { merknad } })} />
        </label>
        <h3>Kontaktpersoner</h3>
        <KontaktListe s={s} kompakt />
        <h3>Notater</h3>
        <Notater nokkel={s.nokkel} />
      </aside>
    </div>
  );
}
