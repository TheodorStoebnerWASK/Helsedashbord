'use client';
// Sektorer › Salgsmuligheter (med Kundeoppfølging og Selskapsprofiler). Muligheter bygger på dokumenterte eller
// sannsynlige koblinger mellom et signal og et selskap. Ingen kontakt tas automatisk; overføring legger selskapet
// inn i Kunder og salg som prospekt med begrunnelse og kilde.
import { useEffect, useState } from 'react';
import { Seksjon, Segment } from '../../../../felles';
import { BRANSJENAVN, DIMNAVN, type Profil, type RadarSelskap } from '@/lib/radar/typer';
import { MedRadar, sitér, SignalDetalj, Prioritet, TypeMerke, gjorRadar, milepaelTekst, navnPaa, sted, useRadarStart, MULIGHETNAVN, type RMulighet, type RSignal, type RTilstand } from './felles';
import { dato } from '../felles';

export function RadarMuligheter() {
  return <MedRadar>{(r) => <Muligheter r={r} />}</MedRadar>;
}
export function Kundeoppfolging() {
  return <MedRadar>{(r) => <Kunder r={r} />}</MedRadar>;
}
export function Selskapsprofiler() {
  return <MedRadar>{(r) => <Profiler r={r} />}</MedRadar>;
}

// ---------- Salgsmuligheter ----------
function Muligheter({ r }: { r: RTilstand }) {
  const start = useRadarStart('ovmuligheter');
  const [status, setStatus] = useState<'apne' | 'lagret' | 'avvist' | 'overfort' | 'alle'>('apne');
  const [ansvarlig, setAnsvarlig] = useState('');
  const [niva, setNiva] = useState('');
  const [sektorValg, setSektorValg] = useState('');
  const [aapen, setAapen] = useState<string | null>(null);
  useEffect(() => { if (start?.id) setAapen(start.id); if (start?.sektor) setSektorValg(start.sektor); }, [start]);
  const perId = new Map(r.signaler.map((s) => [s.id, s]));
  const st = (m: RMulighet) => m.tilstand?.status || 'ny';
  const liste = r.muligheter.filter((m) => (status === 'alle' || (status === 'apne' ? ['ny', 'lagret'].includes(st(m)) : st(m) === status))
    && (!ansvarlig || (ansvarlig === 'uten' ? !m.tilstand?.ansvarlig : m.tilstand?.ansvarlig === ansvarlig)) && (!niva || m.niva === niva) && (!sektorValg || !!perId.get(m.signal)?.sektorer?.includes(sektorValg)))
    .sort((a, b) => Number(b.id === aapen) - Number(a.id === aapen) || (perId.get(b.signal)?.prioritet.total || 0) - (perId.get(a.signal)?.prioritet.total || 0));
  const tell = (x: string) => r.muligheter.filter((m) => (x === 'apne' ? ['ny', 'lagret'].includes(st(m)) : st(m) === x)).length;
  return (
    <div className="ov rd">
      <Seksjon tittel="Salgsmuligheter" hoyre={<Segment etikett="Status" verdi={status} sett={setStatus} valg={[{ id: 'apne', navn: `Åpne (${tell('apne')})` }, { id: 'lagret', navn: `Lagret (${tell('lagret')})` }, { id: 'overfort', navn: `Overført (${tell('overfort')})` }, { id: 'avvist', navn: `Avvist (${tell('avvist')})` }, { id: 'alle', navn: 'Alle' }]} />}>
        <div className="rd-filter">
          <select value={sektorValg} onChange={(e) => setSektorValg(e.target.value)} aria-label="Sektor"><option value="">Alle sektorer</option>{r.sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
          <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig rådgiver"><option value="">Alle rådgivere</option><option value="uten">Uten ansvarlig</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
          <select value={niva} onChange={(e) => setNiva(e.target.value)} aria-label="Kobling"><option value="">Alle koblinger</option><option value="dokumentert">Dokumentert</option><option value="sannsynlig">Sannsynlig</option><option value="mulig">Mulig (lagt til manuelt)</option></select>
        </div>
        <p className="dempet liten-tekst">Muligheter lages når et signal med kommersiell betydning har en dokumentert eller sannsynlig kobling til et selskap som ikke er kunde. Bransjetreff alene gir ikke en mulighet, men kan lagres fra signalet. Systemet kontakter ingen.</p>
        {liste.length === 0 ? <p className="tomt">Ingen salgsmuligheter med disse valgene.</p> : (
          <ul className="rd-liste">{liste.slice(0, 80).map((m) => <MulighetRad key={m.id} m={m} s={perId.get(m.signal)} r={r} aapen={aapen === m.id} sett={setAapen} />)}</ul>
        )}
      </Seksjon>
    </div>
  );
}

function MulighetRad({ m, s, r, aapen, sett }: { m: RMulighet; s?: RSignal; r: RTilstand; aapen: boolean; sett: (id: string | null) => void }) {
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
        {s ? <Prioritet p={s.prioritet} /> : <span className="rd-pri">–</span>}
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
  const liste = [...grupper.entries()].sort((a, b) => Math.max(...b[1].rader.map((x) => perId.get(x.signal)?.prioritet.total || 0)) - Math.max(...a[1].rader.map((x) => perId.get(x.signal)?.prioritet.total || 0)));
  return (
    <div className="ov rd">
      <Seksjon tittel="Kundeoppfølging">
        <div className="rd-filter">
          <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig"><option value="">Alle ansvarlige</option>{r.radgivere.map((p) => <option key={p.id} value={p.navn}>{p.fullt}</option>)}</select>
          <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Kundeteam"><option value="">Alle kundeteam</option><option value="helse">WA Helse</option><option value="maritim">WA Maritim</option><option value="kritisk">WA Kritisk infrastruktur</option><option value="pa">WA Public Affairs</option></select>
        </div>
        <p className="dempet liten-tekst">Kunder (status «kunde» i Kunder og salg) som berøres av signaler. Bransjetreff tas bare med for tydelige signaler med høy kommersiell betydning.</p>
        {liste.length === 0 ? <p className="tomt">Ingen signaler som berører kundene.</p> : (
          <ul className="rd-kundeliste">{liste.map(([orgnr, g]) => (
            <li key={orgnr} className={valgt === orgnr ? 'aapen' : ''}>
              <button className="rd-rad-hode" onClick={() => setValgt(valgt === orgnr ? null : orgnr)}>
                <span className="rd-rad-tittel">{g.navn}</span>
                <span className="liten-tekst dempet">{g.rader.length} signal{g.rader.length === 1 ? '' : 'er'}{g.ansvarlig ? ` · ansvarlig ${g.ansvarlig}` : ''}</span>
              </button>
              {valgt === orgnr && (
                <ul className="rd-liste">{g.rader.map((k) => { const s = perId.get(k.signal); if (!s) return null; return (
                  <li key={k.id} className={`rd-rad${aapen === s.id ? ' aapen' : ''}`}>
                    <button className="rd-rad-hode" onClick={() => setAapen(aapen === s.id ? null : s.id)}>
                      <Prioritet p={s.prioritet} />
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
  { id: 'produkter', navn: 'Produkter og tjenester', hjelp: 'Hva selskapet selger' },
  { id: 'forretningsmodell', navn: 'Forretningsmodell', hjelp: 'Hvordan selskapet tjener penger, viktige kunder (f.eks. offentlige innkjøp)' },
  { id: 'markeder', navn: 'Markeder', hjelp: 'Geografiske markeder og segmenter' },
  { id: 'regulatorisk', navn: 'Regulatoriske avhengigheter', hjelp: 'Fritekst: hva selskapet er avhengig av' },
  { id: 'lover', navn: 'Lover og forskrifter', liste: true, hjelp: 'Én per linje, f.eks. gjeldsinformasjonsloven' },
  { id: 'ordninger', navn: 'Støtte- og finansieringsordninger', liste: true, hjelp: 'F.eks. prisutjevningsordningen for melk' },
  { id: 'konsesjoner', navn: 'Konsesjoner og tillatelser', liste: true, hjelp: 'F.eks. akvakulturtillatelse' },
  { id: 'myndigheter', navn: 'Tilsyn og myndigheter', liste: true, hjelp: 'F.eks. Finanstilsynet, Mattilsynet' },
  { id: 'begreper', navn: 'Overvåkingsbegreper', liste: true, hjelp: 'Ord som skal gi treff, f.eks. «gjeldsopplysning»' },
  { id: 'bransjer', navn: 'Bransjer (overstyrer NACE)', liste: true, hjelp: 'Bransje-id-er, f.eks. finans, landbruk-mat' },
];

function ProfilDetalj({ orgnr, r }: { orgnr: string; r: RTilstand }) {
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
          <div className="rd-profilfelt">{FELT.map((f) => (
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
        <ul className="rd-enkel">{d.signaler.map((x) => <li key={x.id}><Prioritet p={x.prioritet} /> <TypeMerke type={x.type} /> {x.tittel} <span className="dempet liten-tekst">· {x.kobling?.grunn[0]}</span></li>)}</ul>
      )}
    </div>
  );
}
