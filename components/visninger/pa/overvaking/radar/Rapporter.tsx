'use client';
// Overvåking › Rapporter: ukesrapport, daglig oppsummering og umiddelbare varsler, med filtre og PDF (utskrift).
// I tillegg varslingsoppsett per rådgiver og kilderegisteret (kilder, kjøringer og dokumenter som ikke er analysert).
import { useEffect, useState } from 'react';
import { Seksjon, Segment, Stat } from '../../../../felles';
import { BRANSJENAVN, DIMNAVN, KILDENAVN, type Varsling } from '@/lib/radar/typer';
import type { Rapport } from '@/lib/radar/rapport';
import { MedRadar, sitér, KategoriMerke, gjorRadar, milepaelTekst, navnPaa, sted, type RSignal, type RTilstand } from './felles';
import { dato } from '../felles';
import { LogoRad, PaLogo } from '../../kunder/KunderSalg';
import type { Sak as RSak } from '@/lib/radar/sak';

export function RadarRapporter() {
  return <MedRadar>{(r) => <Rapporter r={r} />}</MedRadar>;
}
export function RadarVarsling() {
  return <MedRadar>{(r) => <VarslingOppsett r={r} />}</MedRadar>;
}
export function RadarKilder() {
  return <MedRadar>{(r) => <Kilder r={r} />}</MedRadar>;
}

const ARTNAVN = { ukentlig: 'Ukesrapport', daglig: 'Daglig oppsummering', umiddelbar: 'Umiddelbare varsler' } as const;
type Art = keyof typeof ARTNAVN;

function Rapporter({ r }: { r: RTilstand }) {
  const [art, setArt] = useState<Art>('ukentlig');
  const [f, setF] = useState({ sektor: '', dimensjon: '', radgiver: '', team: '' });
  const [d, setD] = useState<{ rapport: Rapport; logg: RTilstand['rapportLogg'] } | null>(null);
  const [mottakere, setMottakere] = useState<string[]>([]);
  const [melding, setMelding] = useState('');
  useEffect(() => {
    setD(null);
    const q = new URLSearchParams({ del: 'rapport', art, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
    fetch(`/api/pa/radar?${q}`).then((x) => x.json()).then(setD).catch(() => {});
  }, [art, f]);
  const rap = d?.rapport;
  const levert = rap ? (d?.logg || []).filter((l) => l.id === `${art}:${art === 'ukentlig' ? `${rap.periode.fra}–${rap.periode.til}` : rap.periode.til}`) : [];
  const registrer = async () => {
    setMelding('');
    try {
      const j = await gjorRadar('rapportLogg', { art, mottakere: mottakere.length ? mottakere : [r.meg], antall: rap?.viktigste.length || 0 }, { last: false });
      setMelding(j.dobbel ? 'Rapporten er allerede registrert levert til disse mottakerne for denne perioden. Ingenting er sendt på nytt.' : `Registrert i dashbordet for ${j.nye.map((m: string) => navnPaa(r, m)).join(', ')}. Ingenting er sendt.`);
      const q = new URLSearchParams({ del: 'rapport', art, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
      fetch(`/api/pa/radar?${q}`).then((x) => x.json()).then(setD);
    } catch (e) { setMelding((e as Error).message); }
  };
  return (
    <div className="ov rd">
      <Seksjon tittel="Rapporter" hoyre={<Segment etikett="Rapport" verdi={art} sett={setArt} valg={(Object.keys(ARTNAVN) as Art[]).map((id) => ({ id, navn: ARTNAVN[id] }))} />}>
        <div className="rd-filter skjul-utskrift">
          <select value={f.dimensjon} onChange={(e) => setF({ ...f, dimensjon: e.target.value })} aria-label="Fagområde"><option value="">Alle fagområder</option>{Object.entries(DIMNAVN).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
          <select value={f.sektor} onChange={(e) => setF({ ...f, sektor: e.target.value })} aria-label="Sektor"><option value="">Alle sektorer</option>{r.hovedsektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
          <select value={f.radgiver} onChange={(e) => setF({ ...f, radgiver: e.target.value })} aria-label="Rådgiver"><option value="">Alle rådgivere</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
          <select value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })} aria-label="Kundeteam"><option value="">Alle kundeteam</option><option value="helse">WA Helse</option><option value="maritim">WA Maritim</option><option value="kritisk">WA Kritisk infrastruktur</option><option value="pa">WA Public Affairs</option></select>
          <button className="knapp knapp--stille" onClick={() => window.print()} disabled={!rap}>Lagre som PDF</button>
        </div>
        {!rap ? <p className="laster"><span className="spinner" /> Lager rapporten …</p> : (
          <article className="rd-rapport">
            <header>
              <h3>{ARTNAVN[art]}: {art === 'ukentlig' ? `${dato(rap.periode.fra)}–${dato(rap.periode.til)}` : dato(rap.periode.til)}</h3>
              <p className="dempet liten-tekst">WA Public Affairs · politisk radar · {rap.antallSignaler} nye signaler i perioden{Object.values(f).some(Boolean) ? ` · filter: ${[f.dimensjon && DIMNAVN[f.dimensjon], f.sektor && r.hovedsektorer.find((x) => x.id === f.sektor)?.navn, f.radgiver && navnPaa(r, f.radgiver), f.team].filter(Boolean).join(', ')}` : ''}. {art === 'ukentlig' && rap.antallSaker ? ` · ${rap.antallSaker} aktive saker` : ''}. Vurderingene er radarens og må kontrolleres mot kildene.</p>
            </header>
            {art === 'ukentlig' && rap.ukensSaker ? <UkeSaker rap={rap} /> : <>
            <RapportDel tittel={art === 'umiddelbar' ? 'Signaler med høy prioritet og konkret selskapskobling' : art === 'ukentlig' ? '1. De viktigste utviklingstrekkene' : 'Viktigste nye signaler'} liste={rap.viktigste} />
            {art === 'daglig' && Object.keys(rap.perOmrade).length > 0 && (
              <section><h4>Per område</h4>{Object.entries(rap.perOmrade).map(([o, l]) => <p key={o} className="liten-tekst"><b>{o}:</b> {l.map((s) => s.tittel).join(' · ')}</p>)}</section>
            )}
            {art !== 'umiddelbar' && <>
              <section><h4>{art === 'ukentlig' ? '2. Salgsmuligheter (høyst ti)' : 'Nye salgsmuligheter'}</h4>{rap.muligheter.length === 0 ? <p className="tomt">Ingen.</p> : <ul className="rd-enkel">{rap.muligheter.map((m) => <li key={m.id}><b>{m.navn}</b> ({m.niva === 'dokumentert' ? 'nevnt i kilden' : 'begrunnet kobling'}): {m.signal?.tittel} <span className="dempet liten-tekst">· {m.grunn[0]}{m.analysert ? '' : ' · til vurdering, ikke analysert'}{m.tilstand?.ansvarlig ? ` · ansvarlig ${navnPaa(r, m.tilstand.ansvarlig)}` : ''}</span></li>)}</ul>}</section>
              <section><h4>{art === 'ukentlig' ? '3. ' : ''}Oppdateringer for eksisterende kunder</h4>{rap.kunder.length === 0 ? <p className="tomt">Ingen.</p> : <ul className="rd-enkel">{rap.kunder.map((k) => <li key={k.id}><b>{k.navn}</b>{k.ansvarlig ? ` (${k.ansvarlig})` : ''}: {k.signal?.tittel} <span className="dempet liten-tekst">· {k.grunn[0]}</span></li>)}</ul>}</section>
              <section><h4>{art === 'ukentlig' ? '4. ' : ''}Kommende milepæler (60 dager)</h4>{rap.milepaler.length === 0 ? <p className="tomt">Ingen dokumenterte milepæler.</p> : <ul className="rd-enkel">{rap.milepaler.map((s) => <li key={s.id}><b>{dato(s.milepael?.dato)}</b>: {s.tittel} <span className="dempet liten-tekst">· {milepaelTekst(s.milepael)} · {s.dokTittel}</span></li>)}</ul>}</section>
              {art === 'ukentlig' ? (
                <section><h4>5. Tidlige signaler</h4>{rap.tidlige.length === 0 ? <p className="tomt">Ingen.</p> : <ul className="rd-enkel">{rap.tidlige.map((s) => <li key={s.id}>{s.tittel} <span className="dempet liten-tekst">· {s.aktor} · {s.dokTittel}{s.milepael ? ` · ${milepaelTekst(s.milepael)}` : ''}</span></li>)}</ul>}</section>
              ) : (
                <section><h4>Kjente saker som er ført videre</h4>{rap.videreført.length === 0 ? <p className="tomt">Ingen.</p> : <ul className="rd-enkel">{rap.videreført.map((s) => <li key={s.id}>{s.tittel} <span className="dempet liten-tekst">· {s.dokTittel}</span></li>)}</ul>}</section>
              )}
            </>}
            </>}
          </article>
        )}
        {r.meg && rap && (
          <div className="rd-levering skjul-utskrift">
            <h4>Registrer levering</h4>
            <p className="dempet liten-tekst">Rapporter er tilgjengelige her og som PDF. Ingen e-postutsendelse. Mottakere kan registreres én gang per rapportperiode. Kundeinformasjon krever innlogging.</p>
            <div className="chips">{r.radgivere.filter((p) => p.pa).map((p) => <button key={p.id} className={`chip${mottakere.includes(p.id) ? ' på' : ''}`} onClick={() => setMottakere(mottakere.includes(p.id) ? mottakere.filter((x) => x !== p.id) : [...mottakere, p.id])}>{p.fullt}</button>)}</div>
            <button className="knapp knapp--stille" onClick={registrer}>Registrer som delt i dashbordet</button>
            {melding && <p className="liten-tekst">{melding}</p>}
            {levert.length > 0 && <p className="dempet liten-tekst">Allerede levert for perioden: {levert.map((l) => `${l.mottakere.map((m) => navnPaa(r, m)).join(', ')} (${dato(l.laget)}, av ${navnPaa(r, l.av)})`).join('; ')}</p>}
            <details className="liten-tekst"><summary>Leveringslogg ({d?.logg.length || 0}, registrert i dashbordet; ingen e-post er sendt)</summary>
              <ul className="rd-enkel">{(d?.logg || []).map((l, i) => <li key={i}>{dato(l.laget)}: {ARTNAVN[l.art as Art] || l.art} {l.periode} til {l.mottakere.map((m) => navnPaa(r, m)).join(', ')} <span className="dempet">(av {navnPaa(r, l.av)}, {l.antall} signaler)</span></li>)}</ul>
            </details>
          </div>
        )}
      </Seksjon>
    </div>
  );
}

/** Ukesrapporten på saksmodellen: fem korte deler, én linje per sak, logoer for berørte virksomheter */
function UkeSaker({ rap }: { rap: Rapport }) {
  const Liste = ({ l, tom }: { l: RSak[]; tom: string }) => (l.length === 0 ? <p className="tomt">{tom}</p> : (
    <ol className="rd-rapportliste">{l.map((s) => (
      <li key={s.id}>
        <div><b>{s.tittel}</b> <span className="dempet liten-tekst">· {s.type} · {s.avsender.replace(/\s*\(.*\)$/, '')}{s.frist?.dato ? ` · ${s.frist.tekst} ${dato(s.frist.dato)}` : ''}</span></div>
        <p className="liten-tekst">{s.vurdering}</p>
        {s.selskaper.filter((x) => x.status !== 'uavklart').length > 0 && <LogoRad selskaper={s.selskaper.filter((x) => x.status !== 'uavklart')} />}
      </li>
    ))}</ol>
  ));
  return <>
    <section><h4>1. Ukens viktigste saker</h4><Liste l={rap.ukensSaker} tom="Ingen nye kommersielt relevante saker registrert." /></section>
    <section><h4>2. Tidlige signaler</h4><Liste l={rap.tidligeSaker} tom="Ingen nye tidlige signaler." /></section>
    <section><h4>3. Salgsmuligheter</h4><Liste l={rap.salgSaker} tom="Ingen nye salgsmuligheter." /></section>
    {rap.kundeSaker.length > 0 && <section><h4>4. Oppdateringer for eksisterende kunder</h4>
      <ul className="ks-kunder">{rap.kundeSaker.map((k) => (
        <li key={k.orgnr}><PaLogo navn={k.navn} logo={k.logo} /><span><b>{k.navn}</b>{k.ansvarlig ? <span className="dempet liten-tekst"> · {k.ansvarlig}</span> : null}<br /><span className="liten-tekst">{k.saker.map((x) => x.tittel).join(' · ')}</span></span></li>
      ))}</ul></section>}
    <section><h4>{rap.kundeSaker.length > 0 ? '5' : '4'}. Kommende frister (60 dager)</h4>
      {rap.fristSaker.length === 0 ? <p className="tomt">Ingen dokumenterte frister.</p> : <ul className="rd-enkel">{rap.fristSaker.map((s) => <li key={s.id}><b>{dato(s.frist!.dato!)}</b>: {s.tittel} <span className="dempet liten-tekst">· {s.frist!.tekst}</span></li>)}</ul>}</section>
  </>;
}

type RapportSignal = RSignal & { selskaper?: { navn: string; niva: string; kunde?: boolean }[] };
function RapportDel({ tittel, liste }: { tittel: string; liste: RapportSignal[] }) {
  return (
    <section>
      <h4>{tittel}</h4>
      {liste.length === 0 ? <p className="tomt">Ingen.</p> : (
        <ol className="rd-rapportliste">{liste.map((s) => (
          <li key={s.id}>
            <div><b>{s.tittel}</b> <KategoriMerke k={s.kategori} /></div>
            <dl className="rd-rapportfelt liten-tekst">
              <dt>Endring</dt><dd>{s.endring || s.nytt || (s.utdrag.length > 220 ? `«${s.utdrag.slice(0, 220)} …»` : sitér(s.utdrag))}</dd>
              {(s.konsekvenser?.length || s.dimensjoner.length > 0) && <><dt>Konsekvenser</dt><dd>{s.konsekvenser?.length ? s.konsekvenser.map((k) => `${k.art === 'risiko' ? 'Risiko' : 'Mulighet'}: ${k.tekst}`).join(' ') : `Kan berøre ${s.dimensjoner.map((x) => DIMNAVN[x]?.toLowerCase()).join(', ')}`}</dd></>}
              {s.selskaper?.length ? <><dt>Selskaper</dt><dd>{s.selskaper.map((x) => `${x.navn}${x.kunde ? ' (kunde)' : ''}`).join(', ')}</dd></> : null}
              {s.milepael && <><dt>Neste milepæl</dt><dd>{milepaelTekst(s.milepael)}</dd></>}
              <dt>Kilde</dt><dd>{s.dokUrl ? <a href={s.dokUrl} target="_blank" rel="noreferrer">{s.dokTittel}</a> : s.dokTittel}{sted(s) ? `, ${sted(s)}` : ''}{s.dato ? ` · ${dato(s.dato)}` : ''} · {s.avsender}</dd>
            </dl>
          </li>
        ))}</ol>
      )}
    </section>
  );
}

function VarslingOppsett({ r }: { r: RTilstand }) {
  const [v, setV] = useState<Varsling>(r.varsling || { umiddelbar: false, daglig: false, ukentlig: true, omrader: [], bransjer: [] });
  const [melding, setMelding] = useState('');
  if (!r.meg || r.meg === 'felles') return <p className="tomt">Logg inn under Politiske signaler › Min overvåking for å sette opp egne varsler.</p>;
  const veksle = (liste: string[], x: string) => (liste.includes(x) ? liste.filter((y) => y !== x) : [...liste, x]);
  return (
    <div className="ov rd">
      <Seksjon tittel="Varsling">
        <p className="dempet liten-tekst">Velg rapporter og innhold. Varsler vises i dashbordet. E-post er ikke satt opp.</p>
        <div className="rd-valg">
          <label><input type="checkbox" checked={v.umiddelbar} onChange={(e) => setV({ ...v, umiddelbar: e.target.checked })} /> Umiddelbare varsler (prioritet 75 eller høyere med konkret selskapskobling)</label>
          <label><input type="checkbox" checked={v.daglig} onChange={(e) => setV({ ...v, daglig: e.target.checked })} /> Daglig oppsummering per område</label>
          <label><input type="checkbox" checked={v.ukentlig} onChange={(e) => setV({ ...v, ukentlig: e.target.checked })} /> Ukesrapport</label>
        </div>
        <h4>Fagområder</h4>
        <div className="chips">{Object.entries(DIMNAVN).map(([id, n]) => <button key={id} className={`chip${v.omrader.includes(id) ? ' på' : ''}`} onClick={() => setV({ ...v, omrader: veksle(v.omrader, id) })}>{n}</button>)}</div>
        <h4>Bransjer</h4>
        <div className="chips">{Object.entries(BRANSJENAVN).map(([id, n]) => <button key={id} className={`chip${v.bransjer.includes(id) ? ' på' : ''}`} onClick={() => setV({ ...v, bransjer: veksle(v.bransjer, id) })}>{n}</button>)}</div>
        <h4>Kundeteam</h4>
        <select value={v.kunderTeam || ''} onChange={(e) => setV({ ...v, kunderTeam: e.target.value || undefined })} aria-label="Kundeteam"><option value="">Alle</option><option value="helse">WA Helse</option><option value="maritim">WA Maritim</option><option value="kritisk">WA Kritisk infrastruktur</option><option value="pa">WA Public Affairs</option></select>
        <div className="ov-knapper"><button className="knapp" onClick={async () => { setMelding(''); try { await gjorRadar('varsling', { varsling: v }); setMelding('Lagret.'); } catch (e) { setMelding((e as Error).message); } }}>Lagre varsling</button></div>
        {melding && <p className="liten-tekst">{melding}</p>}
      </Seksjon>
    </div>
  );
}

interface Datastatus {
  kjort?: string; innhentingStoppet: boolean; advarsler: string[]; forsinket: number;
  kilder: { fil: string; navn: string; kilde: string; frekvens: string; oppdatert?: string; forsinket: boolean; kjoring?: Record<string, number> }[];
}
const tidspunkt = (t?: string) => (t ? new Date(t).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }) : '–');

/** Øvrige datakilder i dashbordet: sist oppdatert, forsinkelser og advarsler fra siste innhenting */
function Datainnhenting() {
  const [d, setD] = useState<Datastatus | null>(null);
  useEffect(() => { fetch('/api/pa/datastatus').then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => setD(null)); }, []);
  if (!d) return null;
  const merknad = (k: Datastatus['kilder'][number]) => {
    const j = k.kjoring;
    if (!j) return '';
    return [j.regnskapFeil ? `${j.regnskapFeil} regnskap feilet` : '', j.regnskapUstottet ? `${j.regnskapUstottet} regnskap Brreg ikke leverer (bank, forsikring, ideell)` : ''].filter(Boolean).join(' · ');
  };
  return (
    <Seksjon tittel="Datainnhenting" hoyre={<span className={d.forsinket || d.innhentingStoppet ? 'advarsel' : 'dempet liten-tekst'}>{d.innhentingStoppet ? 'Innhentingen har stoppet' : d.forsinket ? `${d.forsinket} forsinket` : 'Alt oppdatert'}</span>}>
      <p className="dempet liten-tekst">Siste innhenting: {tidspunkt(d.kjort)}.</p>
      <div className="tabell-wrap"><table className="tabell">
        <thead><tr><th>Data</th><th>Kilde</th><th>Frekvens</th><th>Sist oppdatert</th><th>Status</th><th>Merknad</th></tr></thead>
        <tbody>{d.kilder.map((k) => (
          <tr key={k.fil}><td>{k.navn}</td><td className="liten-tekst">{k.kilde}</td><td className="liten-tekst">{k.frekvens}</td><td>{tidspunkt(k.oppdatert)}</td>
            <td>{k.forsinket ? <span className="advarsel">Forsinket</span> : 'OK'}</td><td className="liten-tekst dempet">{merknad(k)}</td></tr>
        ))}</tbody>
      </table></div>
      {d.advarsler.length > 0 && <>
        <p className="liten-tekst"><strong>Advarsler fra siste innhenting</strong></p>
        <ul className="rd-enkel liten-tekst">{d.advarsler.map((a, i) => <li key={i}>{a}</li>)}</ul>
      </>}
    </Seksjon>
  );
}

function Kilder({ r }: { r: RTilstand }) {
  const [vis, setVis] = useState<'alle' | 'feilet' | 'i kø' | 'venter'>('feilet');
  const kilder = Object.entries(r.kilder);
  const ikke = r.ikkeAnalysert.filter((d) => vis === 'alle' || d.status === vis);
  return (
    <div className="ov rd">
      <div className="stats kompakt">
        <Stat tall={r.dokStat.analysert} etikett="dokumenter analysert" />
        <Stat tall={r.dokStat.iKo + r.dokStat.venter} etikett="i kø" />
        <Stat tall={r.dokStat.feilet} etikett="feilet" />
        <Stat tall={r.totalt} etikett="signaler siste 18 måneder" />
      </div>
      {r.analyseStat && (
        <Seksjon tittel="Analyse">
          <div className="stats kompakt">
            <Stat tall={r.analyseStat.ratreff} etikett="råtreff" hint="lagret, vises ikke" />
            <Stat tall={r.analyseStat.politisk} etikett="politiske signaler" />
            <Stat tall={r.analyseStat.kommersiell} etikett="kommersielt relevante" />
            <Stat tall={r.analyseStat.kiAnalysert} etikett="KI-analysert" />
            <Stat tall={r.analyseStat.venterPaKi} etikett="venter på KI-analyse" />
          </div>
          <p className="dempet liten-tekst">
            Fulltekst: {r.analyseStat.fulltekst} dokumenter · bare metadata: {r.analyseStat.bareMetadata}.
            {' '}KI-analyse: {r.analyseStat.kiGrunn ? `kjører ikke (${r.analyseStat.kiGrunn})` : 'aktiv'}{r.analyseStat.kiKostnadMnd != null ? ` · kostnad denne måneden ca. ${r.analyseStat.kiKostnadMnd.toFixed(2)} USD` : ''}.
            {' '}Uten KI-analyse prioriteres signaler regelbasert, og de viktigste får status «Venter på analyse».
          </p>
        </Seksjon>
      )}
      <Datainnhenting />
      <Seksjon tittel="Kilderegister">
        <p className="dempet liten-tekst">Viser dokumenter som ikke er hentet eller analysert. De teller ikke som analyserte.</p>
        <div className="tabell-wrap"><table className="tabell">
          <thead><tr><th>Kilde</th><th>Aktiv</th><th>Sist vellykket</th><th>Frekvens</th><th>Fulltekst</th><th className="tall">Dokumenter</th><th className="tall">Analysert</th><th className="tall">Signaler</th><th>Merknad</th></tr></thead>
          <tbody>{kilder.map(([id, k]) => (
            <tr key={id}>
              <td>{k.navn || KILDENAVN[id] || id}</td>
              <td>{k.feil ? <span className="advarsel">Feil</span> : k.sistOk ? 'Ja' : k.merknad ? 'Nei' : '–'}</td>
              <td>{k.sistOk ? dato(k.sistOk) : '–'}</td><td>{k.frekvens || '–'}</td><td className="liten-tekst">{k.fulltekst || '–'}</td>
              <td className="tall">{k.funnet ?? k.dokumenter ?? '–'}</td><td className="tall">{k.analysert ?? '–'}</td><td className="tall">{k.signaler ?? '–'}</td>
              <td className="liten-tekst dempet">{k.feil || k.merknad || ''}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </Seksjon>
      <Seksjon tittel="Kjøringer">
        <div className="tabell-wrap"><table className="tabell">
          <thead><tr><th>Tidspunkt</th><th className="tall">Sekunder</th><th className="tall">Kandidater</th><th className="tall">Behandlet</th><th className="tall">Feilet</th><th className="tall">Igjen i kø</th><th className="tall">Nye signaler</th><th>KI</th></tr></thead>
          <tbody>{r.logg.map((k, i) => (
            <tr key={i}><td>{new Date(k.tid).toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' })}</td><td className="tall">{k.sekunder}</td><td className="tall">{k.kandidater}</td><td className="tall">{k.behandlet}</td><td className="tall">{k.feilet}</td><td className="tall">{k.iKo}</td><td className="tall">{k.nyeSignaler}</td>
              <td className="liten-tekst dempet">{k.ki.grunn || `${k.ki.billig || 0} raske, ${k.ki.grundig || 0} grundige, ${k.ki.kostnad?.toFixed(3) ?? 0} USD`}</td></tr>
          ))}</tbody>
        </table></div>
      </Seksjon>
      <Seksjon tittel="Dokumenter som ikke er analysert" hoyre={<Segment etikett="Status" verdi={vis} sett={setVis} valg={[{ id: 'feilet', navn: `Feilet (${r.dokStat.feilet})` }, { id: 'i kø', navn: `I kø (${r.dokStat.iKo})` }, { id: 'venter', navn: `Venter (${r.dokStat.venter})` }, { id: 'alle', navn: 'Alle' }]} />}>
        {ikke.length === 0 ? <p className="tomt">Ingen.</p> : (
          <ul className="rd-enkel">{ikke.slice(0, 150).map((d) => <li key={d.id}>{d.url ? <a href={d.url} target="_blank" rel="noreferrer">{d.tittel}</a> : d.tittel} <span className="dempet liten-tekst">· {KILDENAVN[d.kilde] || d.kilde} · {d.dokType}{d.dato ? ` · ${dato(d.dato)}` : ''} · {d.status}{d.grunn ? `: ${d.grunn}` : ''}{d.forsok ? ` (${d.forsok} forsøk)` : ''}</span></li>)}</ul>
        )}
      </Seksjon>
    </div>
  );
}
