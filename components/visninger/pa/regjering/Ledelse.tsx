'use client';
// Politisk ledelse: statsministeren, statsrådene, statssekretærene og de politiske rådgiverne, søkbart og filtrerbart,
// med personprofiler (bakgrunn fra Stortingets biografier der de finnes), og historikk over regjeringene og departementene.
import { useMemo, useState } from 'react';
import { useData, Seksjon, ElementListe, Segment, useUnderside } from '../../../felles';
import type { HodPerson } from '@/lib/types';
import { partiFarge, partiKort } from '@/lib/parti';
import H from '@/config/pa/hendelser.json';
import { useStortinget, type Bio } from '../stortinget/felles';
import { useBudsjettposter } from '../okonomi/felles';
import { Struktur } from '../okonomi/Regjeringer';
import { DEPER, sokTreff, usePubliseringer, grupper, PubListe, Kilde, useFdb, datoKort, CsvKnapp, lastNedCsv, type Dep } from './felles';
import { LedelseOgEmbetsverk } from './laering';

export const slug = (navn: string) => navn.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const rolleGruppe = (p: HodPerson) => (/^statsminister$/i.test(p.rolle) ? 'Statsminister' : p.statsraad ? 'Statsråd' : p.radgiver || /rådgiver/i.test(p.rolle) ? 'Politisk rådgiver' : 'Statssekretær');
export const depFor = (p: HodPerson): Dep | undefined => DEPER.find((d) => (p.departement || '').startsWith(d.rent));
const RANG: Record<string, number> = { Statsminister: 0, Statsråd: 1, Statssekretær: 2, 'Politisk rådgiver': 3 };
const aarTekst = (u: { fra?: number; til?: number }) => (u.fra ? `${u.fra}${u.til ? `-${u.til}` : '-'}` : '');

/** Personkort med samme størrelse, bilde og typografi for alle. */
export function PersonKort({ p, kompakt }: { p: HodPerson; kompakt?: boolean }) {
  const dep = depFor(p);
  return (
    <a className={`person-kort${kompakt ? ' kompakt' : ''}`} href={`#regjering/rledelse/${slug(p.navn)}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.bilde ? <img src={`/ledelse/${p.bilde}`} alt="" width={64} height={80} /> : <span className="person-kort-tom" aria-hidden>{p.navn.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>}
      <span className="person-kort-tekst">
        <span className="eyebrow">{p.rolle}</span>
        <strong>{p.navn}</strong>
        <span className="dempet liten-tekst">{p.parti && <><i className="prikk" style={{ background: partiFarge(p.parti) }} /> {partiKort(p.parti)} · </>}{dep?.kort || p.departement}</span>
      </span>
    </a>
  );
}

export function Ledelse() {
  const { data } = useData();
  const [valgt, setValgt] = useUnderside();
  const personer = useMemo(() => [...(data.hod?.personer || [])].sort((a, b) => RANG[rolleGruppe(a)] - RANG[rolleGruppe(b)] || (a.sortering ?? 99) - (b.sortering ?? 99)), [data.hod]);
  const [vis, setVis] = useState<'personer' | 'historikk'>('personer');
  const [sok, setSok] = useState('');
  const [dep, setDep] = useState('');
  const [rolle, setRolle] = useState('');
  const [parti, setParti] = useState('');
  const p = valgt ? personer.find((x) => slug(x.navn) === valgt) : undefined;
  if (p) return <PersonProfil p={p} lukk={() => setValgt('')} />;
  const partier = [...new Set(personer.map((x) => x.parti).filter(Boolean))] as string[];
  const liste = personer.filter((x) => sokTreff(`${x.navn} ${x.rolle} ${x.departement || ''}`, sok) && (!dep || depFor(x)?.nokkel === dep) && (!rolle || rolleGruppe(x) === rolle) && (!parti || x.parti === parti));
  const grupper = (['Statsminister', 'Statsråd', 'Statssekretær', 'Politisk rådgiver'] as const).map((g) => ({ g, l: liste.filter((x) => rolleGruppe(x) === g) })).filter((x) => x.l.length);
  return (
    <>
      <LedelseOgEmbetsverk />
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'personer', navn: `Dagens politiske ledelse (${personer.length})` }, { id: 'historikk', navn: 'Regjeringer og departementer over tid' }]} /></div>
      {vis === 'personer' && (
        <>
          <div className="st-filter reg-filter">
            <label className="velger st-sok"><span className="eyebrow">Søk</span><input type="search" value={sok} placeholder="Navn, rolle eller departement" onChange={(e) => setSok(e.target.value)} /></label>
            <label className="velger"><span className="eyebrow">Departement</span><select value={dep} onChange={(e) => setDep(e.target.value)}><option value="">Alle departementer</option>{DEPER.map((d) => <option key={d.nokkel} value={d.nokkel}>{d.rent}</option>)}</select></label>
            <label className="velger"><span className="eyebrow">Rolle</span><select value={rolle} onChange={(e) => setRolle(e.target.value)}><option value="">Alle roller</option>{Object.keys(RANG).map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
            <label className="velger"><span className="eyebrow">Parti</span><select value={parti} onChange={(e) => setParti(e.target.value)}><option value="">Alle partier</option>{partier.map((x) => <option key={x} value={x}>{partiKort(x)}</option>)}</select></label>
            <CsvKnapp onClick={() => lastNedCsv('politisk-ledelse', ['Navn', 'Rolle', 'Departement', 'Parti', 'Offisiell profil'], liste.map((x) => [x.navn, x.rolle, x.departement, partiKort(x.parti), x.url]))} />
          </div>
          {grupper.map(({ g, l }) => (
            <Seksjon key={g} tittel={`${g === 'Statsråd' ? 'Statsråder' : g === 'Statssekretær' ? 'Statssekretærer' : g === 'Politisk rådgiver' ? 'Politiske rådgivere' : g} (${l.length})`}>
              <div className="person-rutenett">{l.map((x) => <PersonKort key={x.navn + x.rolle} p={x} />)}</div>
            </Seksjon>
          ))}
          {!grupper.length && <p className="tomt">Ingen treff.</p>}
          <Kilde kilde={data.hod?.kilde ? `regjeringen.no (${data.hod.kilde.replace(/^https?:\/\//, '').slice(0, 60)}) og Stortingets åpne data` : 'regjeringen.no og Stortingets åpne data'} oppdatert={data.hod?.sistKontrollert} merknad="Kontaktinformasjon står på personens side på regjeringen.no." />
        </>
      )}
      {vis === 'historikk' && <Historikk />}
    </>
  );
}

function Historikk() {
  const { data } = useData();
  const bp = useBudsjettposter();
  const { d: fdb } = useFdb();
  const regjeringer = [...H.regjeringer].reverse();
  const statsrader = (data.hod?.personer || []).filter((p) => p.statsraad);
  return (
    <>
      <Seksjon tittel="Regjeringene siden 2005">
        <ol className="prosess vertikal">{regjeringer.map((r) => (
          <li key={r.fra} className="prosess-steg">
            <span className="eyebrow">{datoKort(r.fra)}{r.til ? ` til ${datoKort(r.til)}` : ', sitter nå'}</span>
            <strong>{r.navn}</strong>
            <span className="liten-tekst">{r.partier.map((x) => <span key={x} className="parti-prikk"><i className="prikk" style={{ background: partiFarge(x) }} /> {partiKort(x)} </span>)}</span>
          </li>
        ))}</ol>
        <p className="dempet liten-tekst">Regjeringsskifter og endringer i sammensetningen, fra Stortingets og regjeringens oversikter. Dagens regjering har {statsrader.length} statsråder.</p>
      </Seksjon>
      <Seksjon tittel="Departementene: opprettet og forløpere">
        {fdb?.oppdatert ? (
          <div className="tabell-rull"><table className="pa-tabell"><thead><tr><th style={{ textAlign: 'left' }}>Departement</th><th>Opprettet i dagens form</th><th style={{ textAlign: 'left' }}>Forløpere</th></tr></thead>
            <tbody>{DEPER.filter((d) => d.orgnr && fdb.departementer[d.orgnr]).map((d) => { const x = fdb.departementer[d.orgnr!]; return <tr key={d.nokkel}><td style={{ textAlign: 'left' }}><a href={`#regjering/etater/${d.nokkel}`}>{d.rent}</a></td><td>{x.etablert ? datoKort(x.etablert) : ''}</td><td style={{ textAlign: 'left' }} className="dempet">{(x.forlopere || []).join(', ')}</td></tr>; })}</tbody></table></div>
        ) : <p className="dempet">Opprettelsesdatoer og forløpere hentes fra Forvaltningsdatabasen ved neste ukentlige oppdatering.</p>}
      </Seksjon>
      <Seksjon tittel="Departementsstrukturen i statsbudsjettene">
        {bp ? <Struktur f={bp} /> : <p className="laster"><span className="spinner" /> Henter Gul bok-historikken …</p>}
      </Seksjon>
      <p className="dempet liten-tekst">Tidligere statsråder, statssekretærer og rådgivere finnes ikke som åpne, strukturerte data hos regjeringen.no eller Stortinget, og vises derfor ikke enkeltvis. Statsrådenes egne tidligere verv står i personprofilene.</p>
    </>
  );
}

function PersonProfil({ p, lukk }: { p: HodPerson; lukk: () => void }) {
  const { data } = useData();
  const { d: st } = useStortinget();
  const dep = depFor(p);
  const bio: Bio | undefined = p.id ? st?.bio[p.id] : undefined;
  const alle = data.hod?.personer || [];
  const statsrad = p.statsraad ? p : alle.find((x) => x.statsraad && x.navn === p.under) || alle.find((x) => x.statsraad && depFor(x) === dep);
  const team = alle.filter((x) => x !== p && depFor(x) === dep && (!p.statsraad || !x.under || x.under === p.navn));
  const tittel = p.statsraad ? `${p.rolle.toLowerCase()}en` : '';
  const sporsmal = useMemo(() => (tittel ? data.elementer.filter((e) => ['skriftlig', 'muntlig', 'interpellasjon'].includes(e.type) && (e.til || '').toLowerCase() === tittel) : []), [data.elementer, tittel]);
  const { liste: pubs } = usePubliseringer();
  const etternavn = p.navn.split(' ').slice(-1)[0];
  const uttalelser = useMemo(() => pubs.filter((x) => (x.nyhet || /^(tale|innlegg|foredrag)/i.test(x.tittel)) && new RegExp(`\\b${p.navn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b|\\b(statsråd|minister|statssekretær)\\w* ${etternavn}\\b`, 'i').test(`${x.tittel} ${x.beskrivelse || ''}`)).slice(0, 30), [pubs, p.navn, etternavn]);
  const taler = useMemo(() => pubs.filter((x) => /^(tale|innlegg|foredrag|åpningstale|hilsningstale)\b|\btale (ved|på|til|under)\b/i.test(x.tittel) && x.dep === dep?.rss).slice(0, 20), [pubs, dep]);
  const [vis, setVis] = useState<'uttalelser' | 'taler' | 'sporsmal'>('uttalelser');
  return (
    <>
      <div className="lokale-filtre"><button className="knapp knapp--naken" onClick={lukk}>← Politisk ledelse</button></div>
      <div className="person-hode">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.bilde ? <img src={`/ledelse/${p.bilde}`} alt={p.navn} width={120} height={150} /> : <span className="person-kort-tom stor" aria-hidden>{p.navn.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>}
        <div>
          <span className="eyebrow">{p.rolle}</span>
          <h2 className="pa-tittel">{p.navn}</h2>
          <p>{p.parti && <><i className="prikk" style={{ background: partiFarge(p.parti) }} /> {partiKort(p.parti)} · </>}{dep ? <a href={`#regjering/etater/${dep.nokkel}`}>{dep.rent}</a> : p.departement}</p>
          {p.fra && <p className="dempet liten-tekst">Tiltrådte {p.fra}</p>}
          {!p.statsraad && statsrad && <p className="dempet liten-tekst">Arbeider for <a href={`#regjering/rledelse/${slug(statsrad.navn)}`}>{statsrad.navn}</a> ({statsrad.rolle.toLowerCase()})</p>}
          {p.url && <p><a href={p.url} target="_blank" rel="noreferrer">Offisiell profil og kontaktinformasjon på regjeringen.no ↗</a></p>}
        </div>
      </div>
      <div className="rutenett-2">
        <div className="infoboks">
          <h3>Ansvarsområder</h3>
          {p.statsraad && dep?.rolle ? <p>{dep.rolle}</p> : !p.statsraad && dep?.rolle ? <p>Bistår statsråden i departementet: {dep.rolle.charAt(0).toLowerCase() + dep.rolle.slice(1)}</p> : <p className="dempet">Ikke oppgitt.</p>}
          <p className="dempet liten-tekst">Den nøyaktige ansvarsfordelingen mellom statssekretærene står på regjeringen.no.</p>
        </div>
        <div className="infoboks">
          <h3>Bakgrunn</h3>
          {bio && (bio.utdanning?.length || bio.yrke?.length || bio.verv?.length) ? <>
            {bio.utdanning?.length ? <><h4>Utdanning</h4><ul className="enkel-liste liten-tekst">{bio.utdanning.map((u, i) => <li key={i}>{u.n} <span className="dempet">{aarTekst(u)}</span></li>)}</ul></> : null}
            {bio.yrke?.length ? <><h4>Yrke</h4><ul className="enkel-liste liten-tekst">{bio.yrke.slice(-6).map((u, i) => <li key={i}>{u.n} <span className="dempet">{aarTekst(u)}</span></li>)}</ul></> : null}
            {bio.verv?.length ? <><h4>Tidligere verv</h4><ul className="enkel-liste liten-tekst">{bio.verv.slice(-8).map((u, i) => <li key={i}>{[u.v, u.org].filter(Boolean).join(', ')} <span className="dempet">{aarTekst(u)}</span></li>)}</ul></> : null}
            {bio.perioder?.length ? <p className="dempet liten-tekst">Stortingsperioder: {bio.perioder.map((x) => x.per).join(', ')}</p> : null}
            <p className="dempet liten-tekst">Kilde: Stortingets biografi.</p>
          </> : <p className="dempet">{p.statsraad ? 'Biografien fra Stortinget hentes ved neste oppdatering.' : 'Strukturert bakgrunn finnes bare for statsråder (Stortingets biografier). Se den offisielle profilen.'}</p>}
        </div>
      </div>
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={vis} sett={setVis} valg={[
        { id: 'uttalelser', navn: `Offentlige uttalelser (${uttalelser.length})` }, { id: 'taler', navn: `Taler og innlegg fra departementet (${taler.length})` },
        ...(p.statsraad ? [{ id: 'sporsmal' as const, navn: `Spørsmål fra Stortinget og svar (${sporsmal.length})` }] : []),
      ]} /></div>
      {vis === 'uttalelser' && <PubListe grupper={grupper(uttalelser)} side={10} visDep={false} tom="Ingen nyheter på regjeringen.no nevner personen ved navn i perioden vi har data for." />}
      {vis === 'taler' && <PubListe grupper={grupper(taler)} side={10} visGrunn={false} visDep={false} tom="Ingen taler eller innlegg fra departementet i dataene." />}
      {vis === 'sporsmal' && <ElementListe liste={sporsmal} tom="Ingen spørsmål til statsråden i inneværende periode." />}
      {team.length > 0 && (
        <Seksjon tittel={p.statsraad ? 'Politisk team' : `Andre i politisk ledelse i ${dep?.rent || 'departementet'}`}>
          <div className="person-rutenett">{team.map((x) => <PersonKort key={x.navn + x.rolle} p={x} kompakt />)}</div>
        </Seksjon>
      )}
    </>
  );
}
