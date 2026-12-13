'use client';
// Overvåking › Salgsmuligheter og Kundeoppfølging (med eksponeringsprofilene). Muligheter bygger på dokumenterte eller
// sannsynlige koblinger mellom et signal og et selskap. Ingen kontakt tas automatisk; overføring legger selskapet
// inn i Kunder og salg som prospekt med begrunnelse og kilde.
import { useEffect, useState } from 'react';
import { Seksjon, Segment } from '../../../../felles';
import { BRANSJENAVN, DIMNAVN, TYPENAVN, type Profil, type RadarSelskap } from '@/lib/radar/typer';
import { MedRadar, sitér, tilRadar, SignalDetalj, KategoriMerke, TypeMerke, gjorRadar, milepaelTekst, navnPaa, sted, useRadarStart, MULIGHETNAVN, type RMulighet, type RSignal, type RTilstand } from './felles';
import { dato } from '../felles';
import { Notater } from '../../../kunder';
import { useHusk } from '../../../../husk';

export function RadarMuligheter({ bareSelskap }: { bareSelskap?: boolean } = {}) {
  return <MedRadar>{(r) => <Muligheter r={r} bareSelskap={bareSelskap} />}</MedRadar>;
}
export function Kundeoppfolging() {
  return <MedRadar>{(r) => <Kunder r={r} />}</MedRadar>;
}
export function Selskapsprofiler() {
  return <MedRadar>{(r) => <Profiler r={r} />}</MedRadar>;
}

// ---------- Salgsmuligheter ----------
// Ett kort per selskap (som Salgsmuligheter i WA Helse), med den beste muligheten øverst og resten under «Vis flere».
// Automatiske kandidater skilles fra muligheter en rådgiver har vurdert. Ingenting sendes, avtales eller endres i CRM-et
// uten at en rådgiver trykker på knappen.
const RANG = { raskt: 0, venter: 1, oppfolging: 2, folg: 3 } as const;
function Muligheter({ r, bareSelskap }: { r: RTilstand; bareSelskap?: boolean }) {
  const start = useRadarStart('ovmuligheter');
  const [status, setStatus] = useHusk<'apne' | 'vurdert' | 'avvist' | 'overfort' | 'alle'>('overvaking/radar/Muligheter:status', 'apne');
  const [ansvarlig, setAnsvarlig] = useHusk('overvaking/radar/Muligheter:ansvarlig', '');
  const [niva, setNiva] = useHusk('overvaking/radar/Muligheter:niva', '');
  const [sektorValg, setSektorValg] = useHusk('overvaking/radar/Muligheter:sektorValg', '');
  const [antall, setAntall] = useState(20);
  // Standard er én rad per politisk sak (signal), med berørte selskaper under; «Per selskap» finnes fortsatt
  const [visning0, setVisning] = useHusk<'selskap' | 'sak'>('overvaking/radar/Muligheter:visning2', 'sak');
  const visning = bareSelskap ? 'selskap' : visning0;
  const [fokus, setFokus] = useState<string | null>(null);
  useEffect(() => { if (start?.id) { setFokus(start.id); setStatus('alle'); setVisning('selskap'); } if (start?.sektor) setSektorValg(start.sektor); }, [start]);
  const perId = new Map(r.signaler.map((s) => [s.id, s]));
  const st = (m: RMulighet) => m.tilstand?.status || 'ny';
  const hoved = (m: RMulighet) => (r.selskapInfo?.[m.orgnr]?.hoved?.length ? r.selskapInfo[m.orgnr].hoved : perId.get(m.signal)?.hoved || []);
  const passer = (m: RMulighet) => (status === 'alle' || (status === 'apne' ? ['ny', 'lagret', 'vurdert'].includes(st(m)) : st(m) === status))
    && (!ansvarlig || (ansvarlig === 'uten' ? !m.tilstand?.ansvarlig : m.tilstand?.ansvarlig === ansvarlig)) && (!niva || m.niva === niva) && (!sektorValg || hoved(m).includes(sektorValg));
  const verdi = (m: RMulighet) => { const s = perId.get(m.signal); return s ? RANG[s.kategori] * 1000 - s.vekt - (m.niva === 'dokumentert' ? 5 : 0) : 9999; };
  const perSelskap = new Map<string, RMulighet[]>();
  for (const m of r.muligheter) if (passer(m) || m.id === fokus) perSelskap.set(m.orgnr, [...(perSelskap.get(m.orgnr) || []), m]);
  const kort = [...perSelskap.entries()].map(([orgnr, l]) => ({ orgnr, liste: l.sort((a, b) => Number(b.id === fokus) - Number(a.id === fokus) || verdi(a) - verdi(b)) }))
    .sort((a, b) => Number(b.liste.some((m) => m.id === fokus)) - Number(a.liste.some((m) => m.id === fokus)) || verdi(a.liste[0]) - verdi(b.liste[0]));
  const tell = (x: string) => new Set(r.muligheter.filter((m) => (x === 'apne' ? ['ny', 'lagret', 'vurdert'].includes(st(m)) : st(m) === x)).map((m) => m.orgnr)).size;
  return (
    <div className="ov rd">
      <Seksjon tittel="Salgsmuligheter" hoyre={<Segment etikett="Status" verdi={status} sett={setStatus} valg={[{ id: 'apne', navn: `Åpne (${tell('apne')})` }, { id: 'vurdert', navn: `Vurdert (${tell('vurdert')})` }, { id: 'overfort', navn: `Overført (${tell('overfort')})` }, { id: 'avvist', navn: `Avvist (${tell('avvist')})` }, { id: 'alle', navn: 'Alle' }]} />}>
        <div className="rd-filter">
          <select value={sektorValg} onChange={(e) => setSektorValg(e.target.value)} aria-label="Sektor"><option value="">Alle sektorer</option>{r.hovedsektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
          <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig rådgiver"><option value="">Alle rådgivere</option><option value="uten">Uten ansvarlig</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
          <select value={niva} onChange={(e) => setNiva(e.target.value)} aria-label="Kobling"><option value="">Alle koblinger</option><option value="dokumentert">Nevnt i kilden</option><option value="sannsynlig">Konkret eksponering</option><option value="mulig">Lagt til manuelt</option></select>
        </div>
        {!bareSelskap && <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'sak', navn: 'Per politisk sak' }, { id: 'selskap', navn: 'Per selskap' }]} />}
        <details className="dempet liten-tekst rd-om"><summary>Slik lages kandidatene</summary>Kandidater lages automatisk når et nytt signal fra myndighetene har en dokumentert eller sannsynlig kobling til et selskap som ikke er kunde. Historiske referanser, budsjettlinjer og bransjetreff alene gir ikke kandidater. En kandidat er ikke vurdert før en rådgiver har gjort det. Systemet kontakter ingen.</details>
        {visning === 'sak' ? <PerSak liste={r.muligheter.filter(passer)} r={r} perId={perId} vis={(id) => { setFokus(id); setVisning('selskap'); }} /> : kort.length === 0 ? <p className="tomt">Ingen salgsmuligheter med disse valgene.</p> : (
          <ol className="salgskort">{kort.slice(0, antall).map((k, i) => <Salgskort key={k.orgnr} nr={i + 1} liste={k.liste} r={r} perId={perId} />)}</ol>
        )}
        {visning === 'selskap' && antall < kort.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 20)}>Vis flere selskaper ({kort.length - antall} til)</button>}
      </Seksjon>
    </div>
  );
}

function Salgskort({ nr, liste, r, perId }: { nr: number; liste: RMulighet[]; r: RTilstand; perId: Map<string, RSignal> }) {
  const [m, ...rest] = liste;
  const s = perId.get(m.signal);
  const t = m.tilstand;
  const ki = t?.ki;
  const info = r.selskapInfo?.[m.orgnr];
  const [feil, setFeil] = useState('');
  const [melding, setMelding] = useState('');
  const [jobber, setJobber] = useState('');
  const [visDetalj, setVisDetalj] = useState(false);
  const kjor = async (h: string, data: Record<string, unknown> = {}, id = m.id) => {
    setFeil(''); setMelding(''); setJobber(h);
    try { const j = await gjorRadar(h, { id, navn: m.navn, ...data }); if (j.sektor) setMelding(`Overført til salgsoppfølging i ${j.sektor}. Ingen er kontaktet.`); if (h === 'kianalyse') setMelding('KI-analysen er lagret.'); }
    catch (e) { setFeil((e as Error).message); } finally { setJobber(''); }
  };
  const sektorer = (info?.hoved?.length ? info.hoved : s?.hoved || []).map((h) => r.hovedsektorer.find((x) => x.id === h)?.navn || h);
  const vurdert = t && ['lagret', 'vurdert', 'overfort', 'avvist'].includes(t.status);
  return (
    <li className="salgskort-kort">
      <div className="salgskort-hode">
        <span className="salgskort-nr">{nr}</span>
        {info?.logo ? <img className="logo" src={info.logo} alt="" width={36} height={36} /> : <span className="logo logo-init" style={{ width: 36, height: 36 }} aria-hidden>{m.navn.slice(0, 2).toUpperCase()}</span>}
        <div className="salgskort-navn">
          <a className="navnlenke" href={`#kunder/pprofil/${m.orgnr}`}><b>{m.navn}</b></a>
          <span className="salgskort-meta">
            {sektorer.length > 0 && <span>{sektorer.join(', ')}</span>}
            <span className={`rd-status rd-status-${t?.status || 'ny'}`}>{vurdert ? MULIGHETNAVN[t!.status] : ki || s?.analysert ? 'Kandidat, KI-vurdert' : 'Til vurdering, ikke analysert'}</span>
            {m.ansvarligKunde ? <span>Kunderelasjon: {m.ansvarligKunde}</span> : <span className="dempet">Ingen kunderelasjon</span>}
            <span>Ansvarlig: {t?.ansvarlig ? navnPaa(r, t.ansvarlig) : <span className="dempet">ikke tildelt</span>}</span>
          </span>
        </div>
        {s && <KategoriMerke k={s.kategori} tidskritisk={s.tidskritisk} />}
      </div>
      <dl className="salgskort-punkter">
        <div><dt>Hva har skjedd</dt><dd>{ki?.nytt || s?.tittel || m.signal}{s && <span className="dempet"> · {s.avsender}{s.dato ? `, ${dato(s.dato)}` : ''}</span>}</dd></div>
        <div><dt>Hvorfor relevant</dt><dd>{ki?.hvorfor || m.grunn.join('; ')}{ki?.avhengighet ? <><br /><span className="dempet">Kommersiell avhengighet: {ki.avhengighet}</span></> : null}</dd></div>
        <div><dt>Mulig rådgivningsbehov</dt><dd>{t?.behov || ki?.behov || s?.radgivningsbehov || <span className="dempet">Ikke vurdert ennå</span>}</dd></div>
        <div><dt>Neste milepæl</dt><dd>{ki?.milepael || (s?.milepael ? milepaelTekst(s.milepael) : <span className="dempet">Ikke oppgitt i kilden</span>)}</dd></div>
        <div><dt>Anbefalt neste steg</dt><dd>{nesteSteg(m, s)}</dd></div>
        <div><dt>Kildegrunnlag</dt><dd>{s ? <>{s.dokUrl ? <a href={s.dokUrl} target="_blank" rel="noreferrer">{s.dokTittel}</a> : s.dokTittel}{sted(s) ? `, ${sted(s)}` : ''} · <TypeMerke type={s.type} /> · {m.niva === 'dokumentert' ? 'selskapet er nevnt i kilden' : m.niva === 'sannsynlig' ? 'begrunnet eksponering i selskapsprofilen' : 'lagt til manuelt'}{m.flere?.length ? <span className="dempet"> · samme prosess i {m.flere.length} andre dokument{m.flere.length === 1 ? '' : 'er'}</span> : null}</> : m.signal}</dd></div>
      </dl>
      {ki && (
        <details className="salgskort-flere"><summary>KI-vurdering ({dato(ki.dato)}){ki.relevant ? '' : ': vurdert som ikke relevant'}</summary>
          <dl className="rd-felt">
            <dt>Hva er nytt</dt><dd>{ki.nytt}</dd><dt>Hva endres</dt><dd>{ki.endres}</dd><dt>Hvem står bak</dt><dd>{ki.hvem}</dd>
            <dt>Kommersiell avhengighet</dt><dd>{ki.avhengighet}</dd><dt>Hvorfor dette selskapet</dt><dd>{ki.hvorfor}</dd><dt>Neste milepæl</dt><dd>{ki.milepael}</dd>
            <dt>Begrunnelse</dt><dd>{ki.begrunnelse}</dd>
          </dl>
          <p className="dempet liten-tekst">KI-vurdering basert på kildeutdraget. Kontroller mot kilden før kontakt.</p>
        </details>
      )}
      {rest.length > 0 && (
        <details className="salgskort-flere"><summary>Vis flere ({rest.length}) for {m.navn}</summary>
          <ul className="rd-liste">{rest.map((x) => { const y = perId.get(x.signal); return (
            <li key={x.id} className="rd-enkel-rad"><span className="liten-tekst">{y && <KategoriMerke k={y.kategori} />} {y?.tittel || x.signal} <span className="dempet">· {MULIGHETNAVN[x.tilstand?.status || 'ny']}{y?.dato ? ` · ${dato(y.dato)}` : ''}</span></span>
              {x.tilstand?.status !== 'avvist' && <button className="lenkeknapp liten-tekst" onClick={() => kjor('mulighet', { status: 'avvist' }, x.id)}>Avvis</button>}</li>); })}</ul>
        </details>
      )}
      <div className="salgskort-steg">
        <div className="ov-knapper">
          <select value={t?.ansvarlig || ''} onChange={(e) => kjor('mulighet', { ansvarlig: e.target.value })} aria-label="Tildel rådgiver"><option value="">Tildel rådgiver</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
          <a className="knapp knapp--stille" href={`#kunder/pprofil/${m.orgnr}`}>Åpne profil</a>
          {t?.status !== 'lagret' && t?.status !== 'overfort' && <button className="knapp knapp--stille" disabled={!!jobber} onClick={() => kjor('mulighet', { status: 'lagret' })}>Følg sak</button>}
          {t?.status !== 'vurdert' && t?.status !== 'overfort' && <button className="knapp knapp--stille" disabled={!!jobber} onClick={() => kjor('mulighet', { status: 'vurdert' })}>Marker som vurdert</button>}
          <button className="knapp knapp--stille" disabled={!!jobber} onClick={() => kjor('kianalyse')}>{jobber === 'kianalyse' ? 'Analyserer …' : ki ? 'Ny KI-analyse' : 'KI-analyse'}</button>
          {t?.status !== 'avvist' && t?.status !== 'overfort' && <button className="knapp knapp--stille" disabled={!!jobber} onClick={() => kjor('mulighet', { status: 'avvist' })}>Avvis</button>}
          {t?.status === 'avvist' && <button className="knapp knapp--stille" onClick={() => kjor('mulighet', { status: 'ny' })}>Gjenåpne</button>}
          {t?.status !== 'overfort' && <button className="knapp" disabled={!!jobber} onClick={() => confirm(`Overføre ${m.navn} til salgsoppfølging? Selskapet legges inn som prospekt med kilde og begrunnelse. Ingen kontaktes.`) && kjor('overfor')}>Overfør til salgsoppfølging</button>}
          <button className="lenkeknapp liten-tekst" onClick={() => setVisDetalj(!visDetalj)}>{visDetalj ? 'Skjul detaljer' : 'Notat og kildeutdrag'}</button>
        </div>
      </div>
      {melding && <p className="liten-tekst ok">{melding}</p>}
      {feil && <p className="advarsel liten-tekst">{feil}</p>}
      {visDetalj && <ul className="rd-liste"><MulighetRad m={m} s={s} r={r} aapen sett={() => setVisDetalj(false)} /></ul>}
    </li>
  );
}

export function MulighetRad({ m, s, r, aapen, sett }: { m: RMulighet; s?: RSignal; r: RTilstand; aapen: boolean; sett: (id: string | null) => void }) {
  const [feil, setFeil] = useState('');
  const [melding, setMelding] = useState('');
  const [behov, setBehov] = useState(m.tilstand?.behov || '');
  const [notat, setNotat] = useState(m.tilstand?.notat || '');
  const [sektor, setSektor] = useState('');
  const t = m.tilstand;
  const kjor = async (h: string, data: Record<string, unknown>) => { setFeil(''); setMelding(''); try { const j = await gjorRadar(h, { id: m.id, navn: m.navn, ...data }); if (j.sektor) setMelding(`Overført til Kunder og salg i ${j.sektor}.`); } catch (e) { setFeil((e as Error).message); } };
  return (
    <li className={`rd-rad${aapen ? ' aapen' : ''}`}>
      <button className="rd-rad-hode" onClick={() => sett(aapen ? null : m.id)} aria-expanded={aapen}>
        {s ? <KategoriMerke k={s.kategori} /> : null}
        <span className="rd-rad-tekst">
          <span className="rd-rad-tittel">{m.navn} <span className={`rd-niva rd-niva-${m.niva}`}>{m.niva === 'dokumentert' ? 'Dokumentert' : m.niva === 'sannsynlig' ? 'Sannsynlig' : 'Mulig'}</span></span>
          <span className="rd-rad-meta liten-tekst">
            {s && <TypeMerke type={s.type} />}<span>{s?.tittel || m.signal}</span>
            <span className={`rd-status rd-status-${t?.status || 'ny'}`}>{MULIGHETNAVN[t?.status || 'ny']}{t?.overfortTil ? ` (${t.overfortTil})` : ''}</span>
            {t?.ansvarlig && <span>Ansvarlig: {navnPaa(r, t.ansvarlig)}</span>}
            {m.ansvarligKunde && <span className="dempet">I CRM: {m.ansvarligKunde}</span>}
          </span>
        </span>
      </button>
      {aapen && (
        <div className="rd-detalj">
          <dl className="rd-felt">
            <dt>Hvorfor selskapet kan være relevant</dt><dd><ul className="rd-grunn">{m.grunn.map((g, i) => <li key={i}>{g}</li>)}</ul></dd>
            {s && <><dt>Signal (fra kilden)</dt><dd>{sitér(s.utdrag.slice(0, 400))}<br /><span className="dempet liten-tekst">{s.dokUrl ? <a href={s.dokUrl} target="_blank" rel="noreferrer">{s.dokTittel}</a> : s.dokTittel}{sted(s) ? `, ${sted(s)}` : ''}{s.dato ? ` · ${dato(s.dato)}` : ''} · {s.avsender}</span></dd></>}
            {s && <><dt>Mulig konsekvens</dt><dd>{s.konsekvenser?.length ? s.konsekvenser.map((k) => `${k.art === 'risiko' ? 'Risiko' : 'Mulighet'}: ${k.tekst}`).join(' ') : s.dimensjoner.length ? `Kan berøre ${s.dimensjoner.map((d) => DIMNAVN[d]?.toLowerCase()).join(', ')} (regelbasert; må vurderes)` : 'Ikke vurdert'}</dd></>}
            {s?.milepael && <><dt>Neste milepæl</dt><dd>{milepaelTekst(s.milepael)}</dd></>}
          </dl>
          {r.meg ? (
            <div className="rd-handlinger">
              <label><span className="eyebrow">Mulig rådgivningsbehov</span><textarea rows={2} value={behov} onChange={(e) => setBehov(e.target.value)} placeholder={s?.radgivningsbehov || 'Hva kan WA hjelpe selskapet med?'} /></label>
              <label><span className="eyebrow">Internt notat</span><textarea rows={2} value={notat} onChange={(e) => setNotat(e.target.value)} /></label>
              <div className="ov-knapper">
                <select value={t?.ansvarlig || ''} onChange={(e) => kjor('mulighet', { ansvarlig: e.target.value })} aria-label="Ansvarlig rådgiver"><option value="">Ingen ansvarlig</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
                {(behov !== (t?.behov || '') || notat !== (t?.notat || '')) && <button className="knapp knapp--stille" onClick={() => kjor('mulighet', { behov, notat })}>Lagre tekst</button>}
                {t?.status !== 'lagret' && t?.status !== 'overfort' && <button className="knapp knapp--stille" onClick={() => kjor('mulighet', { status: 'lagret', behov, notat })}>Lagre</button>}
                {t?.status !== 'avvist' && t?.status !== 'overfort' && <button className="knapp knapp--stille" onClick={() => kjor('mulighet', { status: 'avvist', notat })}>Avvis</button>}
                {t?.status === 'avvist' && <button className="knapp knapp--stille" onClick={() => kjor('mulighet', { status: 'ny' })}>Gjenåpne</button>}
                {t?.status !== 'overfort' && (
                  <>
                    <select value={sektor} onChange={(e) => setSektor(e.target.value)} aria-label="Pipeline"><option value="">Pipeline: automatisk</option><option value="helse">WA Helse</option><option value="maritim">WA Maritim</option><option value="kritisk">WA Kritisk infrastruktur</option><option value="pa">WA Public Affairs</option></select>
                    <button className="knapp" onClick={async () => { await kjor('mulighet', { behov, notat }); await kjor('overfor', { sektor: sektor || undefined }); }}>Overfør til Kunder og salg</button>
                  </>
                )}
              </div>
              {melding && <p className="liten-tekst ok">{melding}</p>}
              {feil && <p className="advarsel liten-tekst">{feil}</p>}
              {t?.historikk?.length ? <p className="dempet liten-tekst">Historikk: {t.historikk.map((h) => `${MULIGHETNAVN[h.status]} (${navnPaa(r, h.av)}, ${dato(h.dato)})`).join(' → ')} → {MULIGHETNAVN[t.status]} ({navnPaa(r, t.av)}, {dato(t.dato)})</p> : null}
            </div>
          ) : null}
          {s && <details className="liten-tekst"><summary>Hele signalet</summary><SignalDetalj id={s.id} r={r} /></details>}
        </div>
      )}
    </li>
  );
}

// ---------- Kundeoppfølging ----------
function Kunder({ r }: { r: RTilstand }) {
  const start = useRadarStart('ovkunder');
  const [ansvarlig, setAnsvarlig] = useState('');
  const [team, setTeam] = useState('');
  const [valgt, setValgt] = useState<string | null>(null);
  const [aapen, setAapen] = useState<string | null>(null);
  useEffect(() => { if (start?.orgnr) setValgt(start.orgnr); }, [start]);
    const perId = new Map(r.signaler.map((s) => [s.id, s]));
  const grupper = new Map<string, { navn: string; ansvarlig?: string; sektorer: string[]; rader: typeof r.kunder }>();
  for (const k of r.kunder) {
    if (ansvarlig && !(k.ansvarlig || '').toLowerCase().startsWith(ansvarlig.toLowerCase())) continue;
    if (team && !k.sektorer.includes(team)) continue;
    const g = grupper.get(k.orgnr) || { navn: k.navn, ansvarlig: k.ansvarlig, sektorer: k.sektorer, rader: [] };
    g.rader.push(k); grupper.set(k.orgnr, g);
  }
  const liste = [...grupper.entries()].sort((a, b) => Math.max(...b[1].rader.map((x) => perId.get(x.signal)?.vekt || 0)) - Math.max(...a[1].rader.map((x) => perId.get(x.signal)?.vekt || 0)));
  return (
    <div className="ov rd">
      <Seksjon tittel="Kundeoppfølging">
        <div className="rd-filter">
          <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig"><option value="">Alle ansvarlige</option>{r.radgivere.map((p) => <option key={p.id} value={p.navn}>{p.fullt}</option>)}</select>
          <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Kundeteam"><option value="">Alle kundeteam</option><option value="helse">WA Helse</option><option value="maritim">WA Maritim</option><option value="kritisk">WA Kritisk infrastruktur</option><option value="pa">WA Public Affairs</option></select>
        </div>
        <p className="dempet liten-tekst">Kunder (status «kunde» i Kunder og salg) som berøres av nye signaler fra myndighetene. Bare dokumenterte koblinger (kunden er nevnt) og sannsynlige koblinger (konkret regelverk, ordning eller konsesjon i kundeprofilen) tas med; bransje alene er ikke nok.</p>
        {liste.length === 0 ? <p className="tomt">Ingen signaler som berører kundene.</p> : (
          <ul className="rd-kundeliste">{liste.map(([orgnr, g]) => (
            <li key={orgnr} className={valgt === orgnr ? 'aapen' : ''}>
              <button className="rd-rad-hode" onClick={() => setValgt(valgt === orgnr ? null : orgnr)}>
                <span className="rd-rad-tittel">{g.navn}</span>
                <span className="liten-tekst dempet">{g.rader.length} signal{g.rader.length === 1 ? '' : 'er'}{g.ansvarlig ? ` · ansvarlig ${g.ansvarlig}` : ''}</span>
              </button>
              {valgt === orgnr && <KundeHandlinger orgnr={orgnr} navn={g.navn} rader={g.rader} r={r} perId={perId} />}
              {valgt === orgnr && (
                <ul className="rd-liste">{g.rader.map((k) => { const s = perId.get(k.signal); if (!s) return null; return (
                  <li key={k.id} className={`rd-rad${aapen === s.id ? ' aapen' : ''}`}>
                    <button className="rd-rad-hode" onClick={() => setAapen(aapen === s.id ? null : s.id)}>
                      <KategoriMerke k={s.kategori} />
                      <span className="rd-rad-tekst"><span className="rd-rad-tittel">{s.tittel}</span>
                        <span className="rd-rad-meta liten-tekst"><TypeMerke type={s.type} /><span className={`rd-niva rd-niva-${k.niva}`}>{k.niva}</span><span className="dempet">{k.grunn[0]}</span></span></span>
                    </button>
                    {aapen === s.id && <SignalDetalj id={s.id} r={r} />}
                  </li>); })}</ul>
              )}
            </li>
          ))}</ul>
        )}
      </Seksjon>
    </div>
  );
}

function KundeHandlinger({ orgnr, navn, rader, r, perId }: { orgnr: string; navn: string; rader: RTilstand['kunder']; r: RTilstand; perId: Map<string, RSignal> }) {
  const [notat, setNotat] = useState('');
  const [feil, setFeil] = useState('');
  const forste = rader[0];
  const lagre = async (data: Record<string, unknown>) => { setFeil(''); try { await Promise.all(rader.map((k) => gjorRadar('mulighet', { id: k.id, navn, ...data }, { last: false }))); await gjorRadar('mulighet', { id: forste.id, navn }); } catch (e) { setFeil((e as Error).message); } };
  const tilstand = r.muligheter.find((m) => m.id === forste.id)?.tilstand;
  const lagNotat = () => {
    const linjer = rader.map((k) => perId.get(k.signal)).filter(Boolean).sort((a, b) => String(b!.dato).localeCompare(String(a!.dato))).slice(0, 6).map((s) =>
      `- ${s!.tittel} (${s!.avsender}${s!.dato ? `, ${dato(s!.dato)}` : ''}). ${s!.endring ? `Endring: ${s!.endring}. ` : ''}${s!.milepael ? `Neste milepæl: ${milepaelTekst(s!.milepael)}. ` : ''}Kilde: ${s!.dokTittel || s!.dok}${s!.dokUrl ? ` ${s!.dokUrl}` : ''}`);
    setNotat(`Politisk kundenotat: ${navn}, ${dato(new Date().toISOString())}\n\nAktuelle politiske signaler som berører kunden:\n${linjer.join('\n')}\n\nVurdering og anbefalt oppfølging: (fylles ut av rådgiver)`);
  };
  return (
    <div className="rd-detalj">
      <div className="ov-knapper">
        <select value={tilstand?.ansvarlig || ''} onChange={(e) => lagre({ ansvarlig: e.target.value })} aria-label="Tildel rådgiver"><option value="">Tildel rådgiver</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
        <button className={`knapp knapp--stille${tilstand?.status === 'lagret' ? ' aktiv' : ''}`} onClick={() => lagre({ status: tilstand?.status === 'lagret' ? 'ny' : 'lagret' })}>{tilstand?.status === 'lagret' ? '✓ Følges' : 'Følg'}</button>
        <a className="knapp knapp--stille" href={`#kunder/pprofil/${orgnr}`}>Åpne profil</a>
        <button className="knapp knapp--stille" onClick={lagNotat}>Lag kort kundenotat</button>
      </div>
      {feil && <p className="advarsel liten-tekst">{feil}</p>}
      {notat && <><textarea className="rd-kundenotat" rows={10} value={notat} onChange={(e) => setNotat(e.target.value)} />
        <div className="ov-knapper"><button className="knapp knapp--stille" onClick={() => navigator.clipboard?.writeText(notat)}>Kopier</button><button className="knapp knapp--stille" onClick={() => setNotat('')}>Lukk</button></div>
        <p className="dempet liten-tekst">Notatet lages av kildene og titlene over. Det sendes ikke; kopier det inn der det skal brukes.</p></>}
      <h4>Interne notater</h4>
      <Notater nokkel={orgnr} />
    </div>
  );
}

// ---------- Selskapsprofiler ----------
type Treff = { orgnr: string; navn: string; registre: string[]; bransjer: string[]; naceTekst: string[]; kunde: { sektor: string; status?: string }[]; harProfil: boolean };
function Profiler({ r }: { r: RTilstand }) {
  const [q, setQ] = useState('');
  const [d, setD] = useState<{ treff: Treff[]; antall: number; profiler: number } | null>(null);
  const [valgt, setValgt] = useState<string | null>(null);
  const [nytt, setNytt] = useState('');
  const [feil, setFeil] = useState('');
  useEffect(() => { const t = setTimeout(() => fetch(`/api/pa/radar?del=selskaper&q=${encodeURIComponent(q)}`).then((x) => x.json()).then(setD).catch(() => {}), 250); return () => clearTimeout(t); }, [q]);
  return (
    <div className="ov rd">
      <Seksjon tittel="Selskapsprofiler">
        <p className="dempet liten-tekst">Eksponeringsprofilene bygger på selskapene i Marked (WA Helse, WA Maritim, WA Kritisk infrastruktur) og Kunder og salg, med organisasjonsnummer som nøkkel. Næringskode og formål hentes fra Brønnøysund og konsesjoner fra Finanstilsynet. Lover, ordninger, konsesjoner og begreper i profilen gir sannsynlige koblinger når de nevnes i et signal.</p>
        <div className="rd-filter">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk etter selskap eller org.nr." aria-label="Søk etter selskap" />
          {r.meg && <form onSubmit={async (e) => { e.preventDefault(); setFeil(''); try { await gjorRadar('profil', { orgnr: nytt.replace(/\s/g, ''), nytt: true }, { last: false }); setValgt(nytt.replace(/\s/g, '')); setNytt(''); setQ(q); } catch (x) { setFeil((x as Error).message); } }}>
            <input value={nytt} onChange={(e) => setNytt(e.target.value)} placeholder="Legg til org.nr." aria-label="Legg til selskap med organisasjonsnummer" size={14} />
            <button className="knapp knapp--stille" disabled={!/^\d{9}$/.test(nytt.replace(/\s/g, ''))}>Legg til</button>
          </form>}
        </div>
        {feil && <p className="advarsel liten-tekst">{feil}</p>}
        {d && <p className="dempet liten-tekst">{d.antall} selskaper i registrene, {d.profiler} med egen profil.</p>}
        <div className="rd-profiler">
          <ul className="rd-enkel">{(d?.treff || []).map((t) => (
            <li key={t.orgnr}><button className={`lenkeknapp${valgt === t.orgnr ? ' på' : ''}`} onClick={() => setValgt(t.orgnr)}>{t.navn}</button>
              <span className="dempet liten-tekst"> {t.orgnr} · {t.registre.join(', ') || 'ingen register'}{t.kunde.some((k) => k.status === 'kunde') ? ' · kunde' : ''}{t.harProfil ? ' · profil' : ''}</span></li>
          ))}</ul>
          {valgt && <ProfilDetalj orgnr={valgt} r={r} key={valgt} />}
        </div>
      </Seksjon>
    </div>
  );
}

const FELT: { id: keyof Profil; navn: string; liste?: boolean; hjelp: string }[] = [
  { id: 'ansvarlig', navn: 'Ansvarlig rådgiver', hjelp: '' },
  { id: 'kundeteam', navn: 'Kundeteam', hjelp: '' },
  { id: 'produkter', navn: 'Produkter og tjenester', hjelp: 'Hva selskapet selger' },
  { id: 'forretningsmodell', navn: 'Forretningsmodell', hjelp: 'Hvordan selskapet tjener penger, viktige kunder (f.eks. offentlige innkjøp)' },
  { id: 'markeder', navn: 'Markeder', hjelp: 'Geografiske markeder og segmenter' },
  { id: 'regulatorisk', navn: 'Regulatoriske avhengigheter', hjelp: 'Fritekst: hva selskapet er avhengig av' },
  { id: 'lover', navn: 'Lover og forskrifter', liste: true, hjelp: 'Én per linje, f.eks. gjeldsinformasjonsloven' },
  { id: 'ordninger', navn: 'Støtte- og finansieringsordninger', liste: true, hjelp: 'F.eks. prisutjevningsordningen for melk' },
  { id: 'prosesser', navn: 'Regulatoriske prosesser', liste: true, hjelp: 'Prosesser selskapet berøres av, f.eks. «revisjon av akvakulturforskriften»' },
  { id: 'konsesjoner', navn: 'Konsesjoner og tillatelser', liste: true, hjelp: 'F.eks. akvakulturtillatelse' },
  { id: 'myndigheter', navn: 'Tilsyn og myndigheter', liste: true, hjelp: 'F.eks. Finanstilsynet, Mattilsynet' },
  { id: 'begreper', navn: 'Overvåkingsbegreper', liste: true, hjelp: 'Ord som skal gi treff, f.eks. «gjeldsopplysning»' },
  { id: 'bransjer', navn: 'Bransjer (overstyrer NACE)', liste: true, hjelp: 'Bransje-id-er, f.eks. finans, landbruk-mat' },
];

export function ProfilDetalj({ orgnr, r }: { orgnr: string; r: RTilstand }) {
  const [d, setD] = useState<{ selskap: RadarSelskap | null; profil: Profil | null; signaler: (RSignal & { kobling?: { niva: string; grunn: string[] } })[]; bransjeSignaler: number } | null>(null);
  const [felt, setFelt] = useState<Record<string, string>>({});
  const [feil, setFeil] = useState('');
  const [laster, setLaster] = useState(false);
  const last = () => fetch(`/api/pa/radar?del=selskap&orgnr=${orgnr}`).then((x) => x.json()).then((j) => {
    setD(j);
    const p = j.profil || {};
    setFelt(Object.fromEntries(FELT.map((f) => [f.id, Array.isArray(p[f.id]) ? (p[f.id] as string[]).join('\n') : (p[f.id] as string) || ''])));
  });
  useEffect(() => { last(); }, [orgnr]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <p className="laster"><span className="spinner" /> Henter profilen …</p>;
  const p = d.profil, s = d.selskap;
  const endret = p ? FELT.some((f) => felt[f.id] !== (Array.isArray(p[f.id]) ? (p[f.id] as string[]).join('\n') : (p[f.id] as string) || '')) : FELT.some((f) => felt[f.id]);
  const lagre = async (h: 'profil' | 'berik') => { setFeil(''); setLaster(true); try { const j = await gjorRadar(h, { orgnr, felt: h === 'profil' ? Object.fromEntries(FELT.map((f) => [f.id, f.liste ? felt[f.id].split('\n') : felt[f.id]])) : undefined }, { last: false }); if (j.advarsler?.length) setFeil(j.advarsler.join(' ')); await last(); } catch (e) { setFeil((e as Error).message); } finally { setLaster(false); } };
  return (
    <div className="rd-profil">
      <h3>{s?.navn || p?.navn || orgnr} <span className="dempet liten-tekst">{orgnr}</span></h3>
      <dl className="rd-felt">
        <dt>Registre</dt><dd>{s?.registre.join(', ') || 'Ingen'}</dd>
        <dt>Næringskode (NACE)</dt><dd>{s?.naceTekst.join('; ') || 'Ukjent'}</dd>
        <dt>Bransjer i radaren</dt><dd>{s?.bransjer.map((b) => BRANSJENAVN[b] || b).join(', ') || 'Ingen'}</dd>
        {s?.formaal && <><dt>Formål (Brønnøysund)</dt><dd>{s.formaal}</dd></>}
        {p?.finanstilsynet && <><dt>Finanstilsynet</dt><dd>{p.finanstilsynet.lisenser.length ? p.finanstilsynet.lisenser.join('; ') : 'Ikke registrert'} <span className="dempet liten-tekst">(hentet {dato(p.finanstilsynet.hentet)})</span></dd></>}
        {s?.kunde.length ? <><dt>Kunder og salg</dt><dd>{s.kunde.map((k) => `${k.sektor}: ${k.status || 'uten status'}${k.ansvarlig ? `, ${k.ansvarlig}` : ''}`).join('; ')}</dd></> : null}
      </dl>
      {r.meg ? (
        <>
          {p?.ansvarlig && p.ansvarlig !== r.meg && <p className="dempet liten-tekst">Profilen eies av {navnPaa(r, p.ansvarlig)}. Bare ansvarlig rådgiver kan endre den.</p>}
          <div className="rd-profilfelt">{FELT.map((f) => f.id === 'ansvarlig' ? (
            <label key={f.id}><span className="eyebrow">{f.navn}</span><select value={felt.ansvarlig || ''} onChange={(e) => setFelt({ ...felt, ansvarlig: e.target.value })}><option value="">Ingen</option>{r.radgivere.map((x) => <option key={x.id} value={x.id}>{x.fullt}</option>)}</select></label>
          ) : f.id === 'kundeteam' ? (
            <label key={f.id}><span className="eyebrow">{f.navn}</span><select value={felt.kundeteam || ''} onChange={(e) => setFelt({ ...felt, kundeteam: e.target.value })}><option value="">Ingen</option><option value="helse">WA Helse</option><option value="maritim">WA Maritim</option><option value="kritisk">WA Kritisk infrastruktur</option><option value="pa">WA Public Affairs</option></select></label>
          ) : (
            <label key={f.id}><span className="eyebrow">{f.navn}</span><textarea rows={f.liste ? 2 : 2} value={felt[f.id] || ''} onChange={(e) => setFelt({ ...felt, [f.id]: e.target.value })} placeholder={f.hjelp} /></label>
          ))}</div>
          <div className="ov-knapper">
            <button className="knapp" disabled={!endret || laster} onClick={() => lagre('profil')}>Lagre profilen</button>
            <button className="knapp knapp--stille" disabled={laster} onClick={() => lagre('berik')}>Hent fra Brønnøysund og Finanstilsynet</button>
          </div>
          {p?.endret && <p className="dempet liten-tekst">Sist endret {dato(p.endret)}{p.endretAv ? ` av ${navnPaa(r, p.endretAv)}` : ''}.</p>}
          {feil && <p className="advarsel liten-tekst">{feil}</p>}
        </>
      ) : null}
      <h4>Signaler med dokumentert eller sannsynlig kobling ({d.signaler.length})</h4>
      {d.signaler.length === 0 ? <p className="tomt">Ingen. {d.bransjeSignaler ? `${d.bransjeSignaler} signaler treffer bare på bransje.` : ''}</p> : (
        <ul className="rd-enkel">{d.signaler.map((x) => <li key={x.id}><KategoriMerke k={x.kategori} /> <TypeMerke type={x.type} /> {x.tittel} <span className="dempet liten-tekst">· {x.kobling?.grunn[0]}</span></li>)}</ul>
      )}
    </div>
  );
}

/** Anbefalt neste steg ut fra hvor saken står og hvor godt grunnlaget er. Bare et forslag; ingen kontakt tas automatisk. */
function nesteSteg(m: RMulighet, s?: RSignal): string {
  const t = m.tilstand;
  if (t?.status === 'overfort') return `Følg opp i salgsoppfølgingen${t.overfortTil ? ` (${t.overfortTil})` : ''}.`;
  if (t?.status === 'avvist') return 'Ingen. Muligheten er avvist.';
  if (!s) return 'Åpne kilden og vurder om selskapet faktisk berøres.';
  if (!s.analysert && !t?.ki) return 'Les kildeutdraget og bekreft at selskapet faktisk berøres før videre arbeid. Funnet er ikke analysert.';
  if (s.avvist || s.negert) return 'Kontroller kilden: teksten kan være nektende eller forslaget avvist.';
  const frist = s.milepael?.dato && !s.milepael.omtrentlig ? ` før ${dato(s.milepael.dato)}` : '';
  switch (s.type) {
    case 'horing': return `Vurder å tilby bistand med høringssvar${frist}.`;
    case 'forslag': case 'komitemerknad': return `Vurder om selskapet bør gi innspill til komiteen${frist}.`;
    case 'opposisjon': return s.stortingsstatus ? `Sjekk status (${s.stortingsstatus.tekst.toLowerCase()}) før selskapet kontaktes.` : 'Følg om forslaget får flertall før selskapet kontaktes.';
    case 'utredning': case 'intensjon': case 'anbefaling': return 'Tidlig fase: vurder å orientere selskapet og tilby innspill mens premissene legges.';
    case 'vedtatt': return 'Vurder om selskapet trenger hjelp med tilpasning eller forskriftsarbeid som gjenstår.';
    default: return 'Tildel en rådgiver som vurderer relevansen.';
  }
}

/** Muligheter gruppert per politisk sak: ett kort per signal, med berørte selskaper som logoer under.
 *  Rekkefølge i kortet: kort oppsummering, hvorfor relevant, hvor mange som berøres, hvilke, neste steg. Kildeutdrag og
 *  selskapsliste ligger bak knapper. Ingenting sendes eller endres i CRM-et uten at en rådgiver trykker. */
function PerSak({ liste, r, perId, vis }: { liste: RMulighet[]; r: RTilstand; perId: Map<string, RSignal>; vis: (id: string) => void }) {
  const [antall, setAntall] = useState(15);
  const saker = new Map<string, { s?: RSignal; liste: RMulighet[] }>();
  for (const m of liste) {
    const s = perId.get(m.signal);
    const n = s?.prosess || s?.dok || m.signal;
    const x = saker.get(n) || { s, liste: [] };
    x.liste.push(m); saker.set(n, x);
  }
  const sortert = [...saker.entries()].sort((a, b) => (RANG[a[1].s?.kategori || 'folg'] - RANG[b[1].s?.kategori || 'folg']) || (b[1].s?.vekt || 0) - (a[1].s?.vekt || 0) || b[1].liste.length - a[1].liste.length);
  if (!sortert.length) return <p className="tomt">Ingen salgsmuligheter med disse valgene.</p>;
  const kunderPerSak = new Map<string, Set<string>>();
  for (const k of r.kunder) { const y = perId.get(k.signal); const n = y?.prosess || y?.dok || k.signal; kunderPerSak.set(n, (kunderPerSak.get(n) || new Set()).add(k.orgnr)); }
  return (
    <>
      <ol className="sakkort-liste">{sortert.slice(0, antall).map(([n, { s, liste: l }]) => <SakKort key={n} s={s} liste={l} r={r} kunder={kunderPerSak.get(n)?.size || 0} vis={vis} />)}</ol>
      {antall < sortert.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 15)}>Vis flere saker ({sortert.length - antall} til)</button>}
    </>
  );
}

/** Kort overskrift på saken: «Høring om forslag om endringer i X» → «Høring: endringer i X» */
const sakTittel = (s?: RSignal, fallback = '') => {
  const t = (s?.tittel || s?.prosess || fallback).trim();
  const h = /^Høring(?:snotat)?\s*(?:[-–:]\s*|om\s+|av\s+)?(?:forslag\s+(?:om|til)\s+)?(.+)$/iu.exec(t);
  return h && s?.type === 'horing' ? `Høring: ${h[1].charAt(0).toLowerCase()}${h[1].slice(1)}` : stor(t);
};
const kortSetning = (t?: string, n = 190) => {
  if (!t) return '';
  const x = t.replace(/\s+/g, ' ').trim();
  const slutt = x.search(/[.!?](?:\s|$)/);
  const f = slutt > 40 && slutt < n ? x.slice(0, slutt + 1) : x;
  return f.length <= n ? f : `${f.slice(0, f.lastIndexOf(' ', n))} …`;
};
type SakStatus = { tekst: string; klasse: string };
function sakStatus(l: RMulighet[], s?: RSignal): SakStatus {
  const st = l.map((m) => m.tilstand?.status || 'ny');
  if (st.every((x) => x === 'overfort')) return { tekst: 'Overført til salgsoppfølging', klasse: 'overfort' };
  if (st.some((x) => x === 'vurdert' || x === 'lagret')) return { tekst: 'Klar for oppfølging', klasse: 'klar' };
  if (s?.analysert || l.some((m) => m.tilstand?.ki)) return { tekst: 'Til vurdering', klasse: 'vurdering' };
  return { tekst: 'Venter på analyse', klasse: 'venter' };
}
function nesteStegSak(l: RMulighet[], s?: RSignal): string {
  const flere = l.length > 1;
  if (!s) return 'Åpne kilden og vurder om selskapene faktisk berøres.';
  if (!s.analysert && !l.some((m) => m.tilstand?.ki)) return `Bekreft hvilke selskaper som faktisk rammes, og vurder om dette gir grunnlag for dialog${s.milepael?.dato && !s.milepael.omtrentlig ? ` før ${dato(s.milepael.dato)}` : ''}.`;
  const t = nesteSteg(l[0], s);
  return flere ? t.replace(/selskapet/g, 'selskapene').replace(/Selskapet/g, 'Selskapene') : t;
}
const Logoboks = ({ orgnr, navn, r }: { orgnr: string; navn: string; r: RTilstand }) => {
  const logo = r.selskapInfo?.[orgnr]?.logo;
  return logo ? <img className="logo" src={logo} alt="" width={28} height={28} /> : <span className="logo logo-init" style={{ width: 28, height: 28 }} aria-hidden>{navn.replace(/\b(AS|ASA|SA)\b/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>;
};
const kortNavn = (n: string) => n.replace(/\s+(?:AS|ASA|SA|ANS|DA|BA)$/u, '');

function SakKort({ s, liste: l, r, kunder, vis }: { s?: RSignal; liste: RMulighet[]; r: RTilstand; kunder: number; vis: (id: string) => void }) {
  const [visSelskaper, setVisSelskaper] = useState(false);
  const [jobber, setJobber] = useState('');
  const [feil, setFeil] = useState('');
  const [melding, setMelding] = useState('');
  const sortert = [...l].sort((a, b) => Number(b.niva === 'dokumentert') - Number(a.niva === 'dokumentert') || a.navn.localeCompare(b.navn, 'nb'));
  const apne = sortert.filter((m) => !['avvist', 'overfort'].includes(m.tilstand?.status || 'ny'));
  const status = sakStatus(l, s);
  const ki = l.find((m) => m.tilstand?.ki)?.tilstand?.ki;
  const ansvarlige = [...new Set(l.map((m) => m.tilstand?.ansvarlig).filter(Boolean) as string[])].map((a) => navnPaa(r, a));
  const sektorer = (s?.hoved || []).map((h) => r.hovedsektorer.find((x) => x.id === h)?.navn || h).slice(0, 2);
  const dager = s?.milepael?.dato && !s.milepael.omtrentlig ? Math.ceil((new Date(s.milepael.dato).getTime() - Date.now()) / 864e5) : null;
  const salg = l.filter((m) => ['vurdert', 'lagret'].includes(m.tilstand?.status || '')).length;
  // Oppsummeringen fra kilden kan starte midt i en setning («av formålet …»); da brukes hele utdraget
  const kildeTekst = s?.endring && /^\p{Lu}/u.test(s.endring.trim()) ? s.endring : s?.utdrag?.replace(/^[«"]|[»"]$/g, '') || s?.endring;
  const hva = stor(kortSetning(ki?.nytt || kildeTekst));
  const hvorfor = kortSetning(ki?.hvorfor && l.length === 1 ? ki.hvorfor : s?.betydning || s?.konsekvenser?.[0]?.tekst || s?.radgivningsbehov || (s?.dimensjoner.length ? `Kan berøre ${s.dimensjoner.map((d) => DIMNAVN[d]?.toLowerCase()).filter(Boolean).join(', ')}.` : l[0]?.grunn[0]));
  const alle = async (h: string, data: Record<string, unknown>, ml: RMulighet[], tekst: string) => {
    setFeil(''); setMelding(''); setJobber(h + (data.status || ''));
    try { for (let i = 0; i < ml.length; i++) await gjorRadar(h, { id: ml[i].id, navn: ml[i].navn, ...data }, { last: i === ml.length - 1 }); setMelding(tekst); }
    catch (e) { setFeil((e as Error).message); } finally { setJobber(''); }
  };
  const vist = sortert.slice(0, 6);
  return (
    <li className="sakkort">
      <div className="sakkort-topp">
        <span className="sakkort-logoer" aria-label={`${l.length} berørte selskaper`}>
          {vist.map((m) => <span key={m.id} title={m.navn}><Logoboks orgnr={m.orgnr} navn={m.navn} r={r} /></span>)}
          {l.length > 6 && <button className="sakkort-flere-logo" onClick={() => setVisSelskaper(true)}>+{l.length - 6}</button>}
        </span>
        <span className={`sakkort-status sakkort-status-${status.klasse}`}>{status.tekst}</span>
        {sektorer.length > 0 && <span className="sakkort-dempet">{sektorer.join(', ')}</span>}
        <span className="sakkort-dempet">{ansvarlige.length ? `Ansvarlig: ${ansvarlige.join(', ')}` : 'Ingen ansvarlig'}</span>
        {s?.kategori === 'raskt' && <span className="sakkort-kat"><KategoriMerke k={s.kategori} tidskritisk={s.tidskritisk} /></span>}
      </div>
      <h3 className="sakkort-tittel">{sakTittel(s, l[0]?.signal)}</h3>
      <p className="sakkort-kilde">{s && <TypeMerke type={s.type} />}{s?.avsender && <span>{s.avsender.replace(/\s*\(.*\)$/, '')}</span>}{s?.dato && <span>{dato(s.dato)}</span>}</p>
      <ul className="sakkort-tall">
        <li><b>{l.length}</b> {l.length === 1 ? 'selskap' : 'selskaper'} berørt</li>
        {kunder > 0 && <li><b>{kunder}</b> {kunder === 1 ? 'kunde' : 'kunder'}</li>}
        {salg > 0 && <li><b>{salg}</b> mulig{salg === 1 ? '' : 'e'} salgsmulighet{salg === 1 ? '' : 'er'}</li>}
        {dager != null && dager >= 0 && <li className={dager <= 14 ? 'snart' : ''}>{s?.milepael?.tekst && /frist/i.test(s.milepael.tekst) ? 'Frist' : 'Milepæl'} om <b>{dager}</b> {dager === 1 ? 'dag' : 'dager'}</li>}
      </ul>
      <dl className="sakkort-felt">
        {hva && <div><dt>Hva saken gjelder</dt><dd>{hva}</dd></div>}
        {hvorfor && <div><dt>Hvorfor dette er relevant</dt><dd>{hvorfor}</dd></div>}
        <div><dt>Berørte selskaper</dt><dd className="sakkort-navn">{vist.map((m) => kortNavn(m.navn)).join(', ')}{l.length > 6 && <> og <button className="lenkeknapp" onClick={() => setVisSelskaper(!visSelskaper)}>{l.length - 6} flere</button></>}</dd></div>
        <div><dt>Anbefalt neste steg</dt><dd>{nesteStegSak(l, s)}{s?.milepael && <span className="sakkort-dempet"> Neste milepæl: {milepaelTekst(s.milepael)}.</span>}</dd></div>
      </dl>
      {visSelskaper && (
        <ul className="sakkort-selskaper">{sortert.map((m) => (
          <li key={m.id}>
            <Logoboks orgnr={m.orgnr} navn={m.navn} r={r} />
            <span className="sakkort-sel-navn"><a href={`#kunder/pprofil/${m.orgnr}`}>{m.navn}</a><span className="sakkort-dempet">{m.niva === 'dokumentert' ? 'Nevnt i kilden' : m.niva === 'sannsynlig' ? 'Begrunnet eksponering' : 'Lagt til manuelt'} · {MULIGHETNAVN[m.tilstand?.status || 'ny']}{m.tilstand?.ansvarlig ? ` · ${navnPaa(r, m.tilstand.ansvarlig)}` : ''}</span></span>
            <span className="sakkort-sel-knapper">
              <button className="lenkeknapp" onClick={() => vis(m.id)}>Detaljer</button>
              {!['overfort'].includes(m.tilstand?.status || '') && <button className="lenkeknapp" disabled={!!jobber} onClick={() => confirm(`Overføre ${m.navn} til salgsoppfølging? Selskapet legges inn som prospekt med kilde og begrunnelse. Ingen kontaktes.`) && alle('overfor', {}, [m], `${m.navn} er overført til salgsoppfølging. Ingen er kontaktet.`)}>Overfør</button>}
              {!['avvist', 'overfort'].includes(m.tilstand?.status || '') && <button className="lenkeknapp" disabled={!!jobber} onClick={() => alle('mulighet', { status: 'avvist' }, [m], `${m.navn} er avvist for denne saken.`)}>Avvis</button>}
            </span>
          </li>
        ))}</ul>
      )}
      {s && (
        <details className="sakkort-kildegrunnlag">
          <summary>Kildegrunnlag</summary>
          <p>{sitér(s.utdrag.slice(0, 500))}</p>
          <p className="sakkort-dempet">{s.dokUrl ? <a href={s.dokUrl} target="_blank" rel="noreferrer">{s.dokTittel}</a> : s.dokTittel}{sted(s) ? `, ${sted(s)}` : ''}{s.stortingsstatus ? ` · Status i Stortinget: ${s.stortingsstatus.tekst}` : ''}{l.some((m) => m.flere?.length) ? ` · samme prosess i flere dokumenter` : ''}</p>
          {ki && <p className="sakkort-dempet">KI-vurdering ({dato(ki.dato)}): {ki.begrunnelse}</p>}
        </details>
      )}
      <div className="sakkort-knapper">
        {s && <button className="lenkeknapp" onClick={() => tilRadar('ovsignaler', { id: s.id })}>Åpne signal</button>}
        <button className="lenkeknapp" onClick={() => setVisSelskaper(!visSelskaper)}>{visSelskaper ? 'Skjul selskaper' : 'Se selskaper'}</button>
        {apne.some((m) => m.tilstand?.status !== 'lagret') && <button className="lenkeknapp" disabled={!!jobber} onClick={() => alle('mulighet', { status: 'lagret' }, apne.filter((m) => m.tilstand?.status !== 'lagret'), 'Saken følges for alle åpne selskaper.')}>Følg sak</button>}
        {apne.some((m) => m.tilstand?.status !== 'vurdert') && <button className="lenkeknapp" disabled={!!jobber} onClick={() => alle('mulighet', { status: 'vurdert' }, apne.filter((m) => m.tilstand?.status !== 'vurdert'), 'Markert som vurdert.')}>{jobber === 'mulighetvurdert' ? 'Lagrer …' : 'Marker som vurdert'}</button>}
        {l[0] && <button className="lenkeknapp" disabled={!!jobber} onClick={() => alle('kianalyse', {}, [l[0]], 'KI-analysen er lagret.')}>{jobber === 'kianalyse' ? 'Analyserer …' : ki ? 'Ny KI-analyse' : 'KI-analyse'}</button>}
        {apne.length > 0 && <button className="lenkeknapp" disabled={!!jobber} onClick={() => confirm(`Avvise saken for ${apne.length} selskap${apne.length === 1 ? '' : 'er'}?`) && alle('mulighet', { status: 'avvist' }, apne, 'Saken er avvist.')}>Avvis</button>}
        {apne.length > 0 && <button className="lenkeknapp sakkort-hoved" onClick={() => setVisSelskaper(true)}>Overfør til salgsoppfølging</button>}
      </div>
      {melding && <p className="liten-tekst ok">{melding}</p>}
      {feil && <p className="advarsel liten-tekst">{feil}</p>}
    </li>
  );
}

const stor = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
