'use client';
// Marked for WA Maritim og WA Kritisk infrastruktur: selskapene fra pitchlistene, delt inn etter kategori og underkategori,
// med tall fra Brønnøysund, eierskap, kort om og pitchstatus. Vinkel, merknad, kontakter og notater lagres privat.
import { useEffect, useMemo, useState } from 'react';
import { Segment, Seksjon, Stat, useData } from '../felles';
import { Graf } from '../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useLat } from './Innspill';
import { useKunder, Notater, IkkeAktivert } from './kunder';
import { KontaktListe, FASE_NAVN, FASE_FARGE } from './KundeKontakter';
import { useHusk } from '../husk';
import { S, api, SEKTORER } from '@/lib/sektor';
import { erOffentlig, type SektorKategori } from '@/lib/sektorMarked';
import type { KundeInfo, MarkedData, Selskap } from '@/lib/types';

type Data = MarkedData & { kategorier: SektorKategori[]; oppdatert?: string };
const KILDE = 'Kilde: Brønnøysundregistrene (Enhetsregisteret og Regnskapsregisteret). Bearbeidet av Wergeland Apenes.';
const mill = (n?: number | null) => (n == null ? '–' : `${(n / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: Math.abs(n) >= 1e10 ? 0 : 1 })} mill.`);
type Sort = 'omsetning' | 'ansatte' | 'resultat' | 'navn';
const SORTER: { id: Sort; navn: string }[] = [{ id: 'omsetning', navn: 'Omsetning' }, { id: 'ansatte', navn: 'Ansatte' }, { id: 'resultat', navn: 'Resultat' }, { id: 'navn', navn: 'Navn' }];
const verdi = (s: Selskap, sort: Sort) => sort === 'omsetning' ? s.omsetningNok ?? -Infinity : sort === 'ansatte' ? s.ansatte ?? -Infinity : (s.regnskap?.[0]?.resultat ?? -Infinity);
const EIERSKAP = [
  { id: '', navn: 'Alle' }, { id: 'offentlig', navn: 'Offentlig eid' }, { id: 'privat', navn: 'Privat' },
  { id: 'bors', navn: 'Børsnotert' }, { id: 'org', navn: 'Organisasjoner' },
];
const passer = (e: string, s: Selskap) => !e
  || (e === 'offentlig' ? erOffentlig(s.eierskap)
    : e === 'bors' ? /børs/i.test(s.eierskap || '')
      : e === 'org' ? /organisasjon|forening|klynge/i.test(s.eierskap || '')
        : /privat|familie/i.test(s.eierskap || ''));

export function MarkedSektor() {
  const { data, feil } = useLat<Data>(api('marked'));
  const { data: kunder } = useKunder();
  const { katFarge } = useData();
  const [kat, setKat] = useHusk(`${S().id}.marked.kat`, '');
  const [sort, setSort] = useHusk<Sort>(`${S().id}.marked.sort`, 'omsetning');
  const [eier, setEier] = useHusk(`${S().id}.marked.eier`, '');
  const [q, setQ] = useHusk(`${S().id}.marked.q`, '');
  const [kunPitch, setKunPitch] = useHusk(`${S().id}.marked.pitch`, false);
  const [valgt, setValgt] = useState<Selskap | null>(null);
  const k = (s: Selskap): KundeInfo | undefined => kunder?.kunder[s.nokkel];

  const liste = useMemo(() => (data?.selskaper || []).filter((s) => (!kat || s.sektor === kat) && passer(eier, s)
    && (!kunPitch || !!k(s)?.fase)
    && (!q || `${s.navn} ${s.om || ''} ${s.under || ''} ${s.kommune || ''}`.toLowerCase().includes(q.toLowerCase()))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data, kat, eier, q, kunPitch, kunder]);
  const sorter = (l: Selskap[]) => [...l].sort((a, b) => sort === 'navn' ? a.navn.localeCompare(b.navn, 'nb') : verdi(b, sort) - verdi(a, sort) || a.navn.localeCompare(b.navn, 'nb'));
  const spec: GrafSpec | null = useMemo(() => {
    const topp = liste.filter((s) => s.omsetningNok).sort((a, b) => b.omsetningNok! - a.omsetningNok!).slice(0, 15);
    if (topp.length < 3) return null;
    const navn = data?.kategorier.find((x) => x.id === kat)?.navn || S().navn.replace('WA ', '');
    return {
      id: `${S().id}-marked-oms-${kat || 'alle'}`, tittel: `Største selskaper: ${navn}`, undertittel: `Driftsinntekter siste år, millioner kroner`, form: 'liggende', enhet: 'mill. kr', kilde: KILDE,
      kategorier: topp.map((s) => s.navn), serier: [{ navn: 'Omsetning', data: topp.map((s) => Math.round(s.omsetningNok! / 1e6)), farge: katFarge('') }],
    };
  }, [liste, kat, data, katFarge]);

  if (feil) return <p className="feilmelding">Kunne ikke laste markedslisten.</p>;
  if (!data) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const aktivKat = data.kategorier.find((x) => x.id === kat);
  const harHq = data.selskaper.some((s) => s.kommune);
  const offentlige = data.selskaper.filter((s) => erOffentlig(s.eierskap)).length;

  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Kategori" verdi={kat} sett={setKat} valg={[{ id: '', navn: 'Alle' }, ...data.kategorier.map((x) => ({ id: x.id, navn: x.navn }))]} />
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Sorter" verdi={sort} sett={setSort} valg={SORTER} />
        <Segment etikett="Eierskap" verdi={eier} sett={setEier} valg={EIERSKAP} />
        <label className="bryter"><input type="checkbox" checked={kunPitch} onChange={(e) => setKunPitch(e.target.checked)} /> Bare selskaper i pitch</label>
        <input className="sokefelt" type="search" placeholder="Søk etter selskap, sted eller stikkord" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søk i markedslisten" />
      </div>
      {aktivKat && (aktivKat.om || aktivKat.vinkler) && (
        <div className="kort" style={{ marginBottom: 'var(--space-5)' }}>
          {aktivKat.om && <p><b>{aktivKat.navn}:</b> {aktivKat.om}</p>}
          {aktivKat.vinkler && <p><b>Politiske inngangsvinkler:</b> {aktivKat.vinkler}</p>}
          {aktivKat.myndigheter && <p><b>Myndigheter:</b> {aktivKat.myndigheter}</p>}
        </div>
      )}
      <div className="stats kompakt">
        <Stat tall={liste.length} etikett="selskaper og organisasjoner" hint={S().id === 'kritisk' ? `${offentlige} offentlig eid i hele listen` : undefined} />
        <Stat tall={liste.reduce((a, s) => a + (s.ansatte || 0), 0).toLocaleString('nb-NO')} etikett="ansatte i Norge" />
        <Stat tall={`${Math.round(liste.reduce((a, s) => a + (s.omsetningNok || 0), 0) / 1e9).toLocaleString('nb-NO')} mrd.`} etikett="samlet omsetning" />
        <Stat tall={liste.filter((s) => k(s)?.fase).length} etikett="i pitch" />
      </div>
      {kunder && !kunder.aktivert && <IkkeAktivert />}
      <Seksjon tittel={aktivKat?.navn || 'Alle kategorier'}>
      {liste.length === 0 ? <p className="tomt">Ingen treff.</p> : (
        <div className="pitch-rull">
          <table className="tabell bred">
            <thead><tr><th>Selskap</th>{harHq && <th>Sted</th>}<th className="hoyre">Ansatte</th><th className="hoyre">Omsetning</th><th className="hoyre">Resultat</th><th>Eierskap</th><th>Fase</th></tr></thead>
            {data.kategorier.filter((x) => !kat || x.id === kat).map((x) => {
              const i = liste.filter((s) => s.sektor === x.id);
              if (!i.length) return null;
              const under = [...new Set([...x.under.map((u) => u.navn), ...i.map((s) => s.under || '')])].filter((u) => i.some((s) => (s.under || '') === u));
              return (
                <tbody key={x.id}>
                  <tr className="pitch-gruppe"><th colSpan={harHq ? 7 : 6}>{x.navn} <span className="dempet">({i.length})</span></th></tr>
                  {under.map((u) => [
                    u && under.length > 1 ? <tr key={`u-${u}`}><td colSpan={harHq ? 7 : 6} className="eyebrow">{u}</td></tr> : null,
                    ...sorter(i.filter((s) => (s.under || '') === u)).map((s) => {
                      const f = k(s)?.fase;
                      const r = s.regnskap?.[0];
                      return (
                        <tr key={s.nokkel} className="marked-rad" onClick={() => setValgt(s)}>
                          <td><b>{s.navn}</b>{s.ogsaI && <span className="merke-boks" title={`Står også i markedslisten for ${SEKTORER[s.ogsaI as 'maritim' | 'kritisk']?.navn}`}>Også i {s.ogsaI === 'kritisk' ? 'kritisk infrastruktur' : 'maritim'}</span>}{s.om && <span className="dempet liten-tekst marked-om">{s.om}</span>}</td>
                          {harHq && <td>{s.kommune || ''}</td>}
                          <td className="hoyre">{s.ansatte?.toLocaleString('nb-NO') ?? '–'}</td>
                          <td className="hoyre">{mill(r?.omsetning)}{r && r.valuta !== 'NOK' ? ` ${r.valuta}` : ''}{r?.aar ? <span className="dempet liten-tekst"> {r.aar}</span> : null}</td>
                          <td className="hoyre">{mill(r?.resultat)}</td>
                          <td className="liten-tekst">{s.eierskap || ''}</td>
                          <td>{f && <span className="merke"><span className="prikk" style={{ background: FASE_FARGE[f] }} />{FASE_NAVN[f]}</span>}</td>
                        </tr>
                      );
                    }),
                  ])}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
      <p className="dempet liten-tekst">Tall for det norske selskapet (ikke konsernet globalt) fra siste innleverte årsregnskap i Brønnøysundregistrene{data.oppdatert ? `, hentet ${new Date(data.oppdatert).toLocaleDateString('nb-NO')}` : ''}. Selskaper uten norsk organisasjonsnummer i listen står uten tall. Klikk på et selskap for detaljer, vinkel, kontakter og notater.</p>
      </Seksjon>
      {spec && <Seksjon tittel="Størst etter omsetning"><div style={{ maxWidth: 900 }}><Graf spec={spec} /></div></Seksjon>}
      {valgt && <SelskapPanel s={valgt} kategori={data.kategorier.find((x) => x.id === valgt.sektor)} lukk={() => setValgt(null)} />}
    </>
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
