'use client';
// WA Public Affairs › Kunder og salg: Sammendrag, Politiske signaler, Salgsmuligheter og Kundeoppfølging.
// Alle visningene bygger på den felles saksmodellen fra serveren (lib/radar/sak.ts): én rad per politisk sak, med
// redaksjonell tittel, fase, vurdering og berørte selskaper (bekreftet, sannsynlig eller uavklart). Handlinger per
// selskap (tildel, notat, vurder, avvis, overfør) ligger i saksprofilen og skriver til de eksisterende registrene.
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment, Stat, useUnderside } from '../../../felles';
import { MedRadar, SignalDetalj, gjorRadar, lastRadar, tilRadar, tilSak, navnPaa, type RKundeRad, type RSak, type RTilstand } from '../overvaking/radar/felles';
import { MulighetRad, ProfilDetalj, RadarMuligheter } from '../overvaking/radar/Muligheter';
import { dato } from '../overvaking/felles';
import { Notater } from '../../kunder';
import { useHusk } from '../../../husk';

const FASE: Record<RSak['fase'], string> = { tidlig: 'Tidlig signal', forslag: 'Til behandling', vedtatt: 'Vedtatt' };
const STATUS: Record<string, string> = { bekreftet: 'Bekreftet', sannsynlig: 'Sannsynlig', uavklart: 'Uavklart' };
const profil = (orgnr: string) => `#kunder/pprofil/${orgnr}`;
const kortNavn = (n: string) => n.replace(/\s+(?:AS|ASA|SA|ANS|DA|BA|SF|KF|IKS)$/u, '');
const nylig = (s: RSak, dager: number) => (s.sist || s.dato || '') >= new Date(Date.now() - dager * 864e5).toISOString().slice(0, 10);
/** Typisk rådgivningsbehov ut fra fasen, når saken ikke er analysert */
const behovFor = (s: RSak) => s.behov || (s.fase === 'tidlig' ? 'Innspill mens saken utformes: kartlegge konsekvenser og posisjonere virksomhetene tidlig.'
  : s.fase === 'forslag' ? 'Høringsinnspill eller dialog med komiteen og departementet før vedtak.' : 'Tilpasning til vedtaket: konsekvensanalyse og dialog med forvaltningen om gjennomføringen.');

// ---------- Byggeklosser ----------
export function PaLogo({ navn, logo, str = 28 }: { navn: string; logo?: string; str?: number }) {
  const [feil, setFeil] = useState(false);
  if (logo && !feil) return <img className="logo" src={logo} alt="" width={str} height={str} loading="lazy" decoding="async" onError={() => setFeil(true)} />;
  const init = navn.replace(/\(.*?\)/g, '').replace(/\b(AS|ASA|SA)\b/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span className="logo logo-init" style={{ width: str, height: str, fontSize: Math.round(str * 0.38) }} aria-hidden>{init}</span>;
}

/** Inntil seks logoer med navn under; resten som «+ X flere». Logoen åpner selskapsprofilen. */
export function LogoRad({ selskaper, antall, max = 6, flere }: { selskaper: { orgnr: string; navn: string; logo?: string; kunde?: boolean; status?: string }[]; antall?: number; max?: number; flere?: () => void }) {
  const n = antall ?? selskaper.length;
  if (!selskaper.length) return null;
  return (
    <ul className="ks-logoer">
      {selskaper.slice(0, max).map((x) => (
        <li key={x.orgnr} className={x.status === 'uavklart' ? 'uavklart' : ''} title={`${x.navn}${x.kunde ? ' (kunde)' : ''}${x.status ? ` · ${STATUS[x.status] || x.status}` : ''}`}>
          <a href={profil(x.orgnr)} onClick={(e) => e.stopPropagation()}><PaLogo navn={x.navn} logo={x.logo} /><span>{kortNavn(x.navn)}</span></a>
          {x.kunde && <i className="ks-kunde-prikk" aria-label="kunde" />}
        </li>
      ))}
      {n > max && <li className="ks-flere">{flere ? <button className="lenkeknapp" onClick={(e) => { e.stopPropagation(); flere(); }}>+ {n - max} flere</button> : <span>+ {n - max} flere</span>}</li>}
    </ul>
  );
}

function Frist({ s }: { s: RSak }) {
  if (!s.frist) return null;
  const d = s.frist.dager;
  return <span className={`ks-frist${d != null && d <= 14 ? ' snart' : ''}`}>{d != null && d >= 0 ? `${/frist/i.test(s.frist.tekst) ? 'Frist' : 'Neste steg'} om ${d} ${d === 1 ? 'dag' : 'dager'}` : s.frist.tekst}</span>;
}

/** Kompakt sakskort: type og fase, redaksjonell tittel, én vurdering og logoene til de berørte virksomhetene */
export function SakKort({ s, side = 'ovsignaler', visBehov, bareSalg, merknad }: { s: RSak; side?: string; visBehov?: boolean; bareSalg?: boolean; merknad?: string }) {
  const selskaper = bareSalg ? s.selskaper.filter((x) => !x.kunde && x.status !== 'uavklart') : s.selskaper.filter((x) => x.status !== 'uavklart');
  return (
    <li className={`ks-sak ks-fase-${s.fase}`} onClick={() => tilSak(s.id, side)}>
      <p className="ks-sak-meta">
        <span className={`ks-fase ks-fase-${s.fase}`}>{FASE[s.fase]}</span>
        <span>{s.type}</span>
        <span className="dempet">{s.avsender.replace(/\s*\(.*\)$/, '')}</span>
        {(s.sist || s.dato) && <span className="dempet">{dato(s.sist || s.dato!)}</span>}
        <Frist s={s} />
        {s.prioritet === 'høy' && <span className="ks-prio">Høy prioritet</span>}
      </p>
      <h3 className="ks-sak-tittel"><button className="lenkeknapp" onClick={(e) => { e.stopPropagation(); tilSak(s.id, side); }}>{s.tittel}</button></h3>
      <p className="ks-sak-tekst">{s.vurdering}</p>
      {visBehov && <p className="ks-sak-tekst"><b>Rådgivningsbehov:</b> {behovFor(s)}</p>}
      {merknad && <p className="ks-sak-tekst dempet liten-tekst">{merknad}</p>}
      <LogoRad selskaper={selskaper} antall={bareSalg ? selskaper.length : Math.max(selskaper.length, s.antallSelskaper - s.selskaper.filter((x) => x.status === 'uavklart').length)} />
    </li>
  );
}

function Mer({ n, vist, sett }: { n: number; vist: number; sett: (n: number) => void }) {
  return vist < n ? <button className="knapp knapp--stille vis-flere" onClick={() => sett(vist + 25)}>Vis flere ({n - vist} til)</button> : null;
}

// ---------- Saksprofil ----------
type SakSvar = { sak: RSak; folger: boolean };
export function SaksProfil({ id, r, side }: { id: string; r: RTilstand; side: string }) {
  const [d, setD] = useState<SakSvar | null>(null);
  const [feil, setFeil] = useState('');
  const [folger, setFolger] = useState(false);
  const [aapen, setAapen] = useState<string | null>(null);
  const [visSignal, setVisSignal] = useState(false);
  useEffect(() => {
    let av = false; setD(null); setFeil(''); window.scrollTo({ top: 0 });
    fetch(`/api/pa/radar?del=sak&id=${encodeURIComponent(id)}`).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.feil || `Feil ${x.status}`); if (!av) { setD(j); setFolger(j.folger); } })
      .catch((e) => { if (!av) setFeil((e as Error).message); });
    return () => { av = true; };
  }, [id]);
  const tilbake = <p className="tilbake"><a className="lenkeknapp" href={`#kunder/${side}`}>← Tilbake</a></p>;
  if (feil) return <>{tilbake}<p className="advarsel">Kunne ikke hente saken: {feil}</p></>;
  if (!d) return <>{tilbake}<p className="laster"><span className="spinner" /> Henter saken …</p></>;
  const s = d.sak;
  const folg = async () => { try { await gjorRadar('folgSak', { id: s.id, pa: !folger }, { last: false }); setFolger(!folger); } catch (e) { setFeil((e as Error).message); } };
  const perMulighet = new Map(r.muligheter.map((m) => [m.id, m]));
  const perSignal = new Map(r.signaler.map((x) => [x.id, x]));
  const grupper = (['bekreftet', 'sannsynlig', 'uavklart'] as const).map((st) => [st, s.selskaper.filter((x) => x.status === st)] as const).filter(([, l]) => l.length);
  return (
    <div className="ks ks-profil">
      {tilbake}
      <p className="ks-sak-meta"><span className={`ks-fase ks-fase-${s.fase}`}>{FASE[s.fase]}</span><span>{s.type}</span><span className="dempet">{s.avsender}</span>{s.dato && <span className="dempet">{dato(s.dato)}</span>}<Frist s={s} /></p>
      <h2 className="sidetittel ks-profil-tittel">{s.tittel}</h2>
      <div className="ov-knapper">
        {r.meg && <button className={`knapp knapp--stille${folger ? ' aktiv' : ''}`} onClick={folg}>{folger ? '✓ Følger saken' : 'Følg saken'}</button>}
        {s.dokUrl && <a className="knapp knapp--stille" href={s.dokUrl} target="_blank" rel="noreferrer">Åpne dokumentet</a>}
      </div>
      <dl className="ks-felt">
        <div><dt>Hva saken gjelder</dt><dd>{s.hva}</dd></div>
        <div><dt>Vurdering</dt><dd>{s.vurdering}</dd></div>
        <div><dt>Rådgivningsbehov</dt><dd>{behovFor(s)}{!s.behov && <span className="dempet liten-tekst"> (typisk for fasen, ikke analysert)</span>}</dd></div>
        {s.frist && <div><dt>Neste frist eller milepæl</dt><dd>{s.frist.tekst}{s.frist.dato ? ` (${dato(s.frist.dato)}${s.frist.omtrentlig ? ', omtrentlig' : ''})` : ''}</dd></div>}
        {s.merknad && <div><dt>Merknad fra kontekstkontrollen</dt><dd>{s.merknad}</dd></div>}
      </dl>

      <Seksjon tittel={`Berørte virksomheter (${s.antallSelskaper})`}>
        {!grupper.length ? <p className="tomt">Ingen virksomheter er koblet til saken med god nok begrunnelse. Bransjetilhørighet alene gir ingen kobling.</p> : grupper.map(([st, l]) => (
          <div key={st} className="ks-gruppe">
            <p className="eyebrow">{STATUS[st]} ({l.length}){st === 'uavklart' ? ': koblingen må vurderes av en rådgiver' : st === 'sannsynlig' ? ': konkret regelverk, ordning eller omtale i kilden' : ': vurdert av rådgiver eller analysert'}</p>
            <ul className="ks-selskaper">{l.map((x) => {
              const m = x.mulighet ? perMulighet.get(x.mulighet) : undefined;
              return (
                <li key={x.orgnr}>
                  <div className="ks-sel-rad">
                    <a href={profil(x.orgnr)}><PaLogo navn={x.navn} logo={x.logo} /></a>
                    <span className="ks-sel-navn"><a href={profil(x.orgnr)}><b>{x.navn}</b></a>{x.kunde && <span className="status-merke" style={{ ['--sf' as string]: '#2E9E6E' }}>Kunde</span>}<span className="dempet liten-tekst">{x.grunn}{x.ansvarlig ? ` · ansvarlig ${navnPaa(r, x.ansvarlig)}` : ''}</span></span>
                    {m && r.meg && <button className="lenkeknapp liten-tekst" onClick={() => setAapen(aapen === m.id ? null : m.id)}>{aapen === m.id ? 'Lukk' : 'Følg opp'}</button>}
                  </div>
                  {m && aapen === m.id && <ul className="rd-liste"><MulighetRad m={m} s={perSignal.get(m.signal)} r={r} aapen sett={() => setAapen(null)} /></ul>}
                </li>
              );
            })}</ul>
          </div>
        ))}
        {s.antallSelskaper > s.selskaper.length && <p className="dempet liten-tekst">Viser {s.selskaper.length} av {s.antallSelskaper}.</p>}
      </Seksjon>

      <Seksjon tittel="Saksgang og kilder">
        <ol className="ks-hendelser">{s.hendelser.map((h) => (
          <li key={h.id}>
            <span className="pa-dato">{h.dato ? dato(h.dato) : ''}</span>
            <span><b>{h.type}</b>: {h.tittel}<br /><span className="dempet liten-tekst">{h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.dok || 'Kilde'}</a> : h.dok}{h.kapittel ? `, kap. ${h.kapittel}` : ''}{h.side ? `, s. ${h.side}` : ''}{h.avsnitt ? `, avsnitt ${h.avsnitt}` : ''}</span></span>
          </li>
        ))}</ol>
        {s.signaler > s.hendelser.length && <p className="dempet liten-tekst">{s.signaler} signaler i saken; de nyeste vises.</p>}
      </Seksjon>

      <details className="ks-detaljer" open={visSignal} onToggle={(e) => setVisSignal((e.target as HTMLDetailsElement).open)}>
        <summary>Kildeutdrag, analyse og tekniske vurderinger</summary>
        {visSignal && <SignalDetalj id={s.signal} r={r} />}
      </details>
    </div>
  );
}

// ---------- Sammendrag ----------
export function KsSammendrag() {
  return <MedRadar>{(r) => <Sammendrag r={r} />}</MedRadar>;
}
function Sammendrag({ r }: { r: RTilstand }) {
  const [id] = useUnderside();
  const m = useMemo(() => {
    const salg = r.saker.filter((s) => s.salg && s.kategori !== 'folg');
    const nye = r.saker.filter((s) => nylig(s, 14) && s.analyse !== 'uavklart' && s.kategori !== 'folg');
    // Tidlige signaler først blant de nye
    const nyeSortert = [...nye].sort((a, b) => Number(b.fase === 'tidlig') - Number(a.fase === 'tidlig') || b.vekt - a.vekt);
    const kundeSaker = new Map<string, RSak[]>();
    for (const s of r.saker) if (nylig(s, 14)) for (const x of s.selskaper) if (x.kunde && x.status !== 'uavklart') kundeSaker.set(x.orgnr, [...(kundeSaker.get(x.orgnr) || []), s]);
    const kunder = r.kundeliste.filter((k) => kundeSaker.has(k.orgnr)).sort((a, b) => kundeSaker.get(b.orgnr)![0].vekt - kundeSaker.get(a.orgnr)![0].vekt);
    const frister = r.saker.filter((s) => s.frist?.dager != null && s.frist.dager >= 0 && s.frist.dager <= 60 && s.kategori !== 'folg').sort((a, b) => a.frist!.dager! - b.frist!.dager!);
    return { salg, nye: nyeSortert, kunder, kundeSaker, frister };
  }, [r]);
  if (id) return <SaksProfil id={id} r={r} side="ovsammendrag" />;
  // Ingen gjentakelse: en sak vises bare i den første delen den hører til
  const brukt = new Set<string>();
  const ta = (l: RSak[], n: number) => { const ut = l.filter((s) => !brukt.has(s.id)).slice(0, n); ut.forEach((s) => brukt.add(s.id)); return ut; };
  const salg = ta(m.salg, 5), nye = ta(m.nye, 5), frister = m.frister.filter((s) => !brukt.has(s.id)).slice(0, 5);
  return (
    <div className="ks">
      <div className="stats kompakt">
        <Stat tall={m.salg.length} etikett="saker med salgsmuligheter" onClick={() => tilRadar('ovmuligheter')} />
        <Stat tall={m.nye.length} etikett="nye politiske signaler" hint="siste 14 dager" onClick={() => tilRadar('ovsignaler')} />
        {r.meg && <Stat tall={m.kunder.length} etikett="kunder med oppdateringer" hint="siste 14 dager" onClick={() => tilRadar('ovkunder')} />}
        <Stat tall={m.frister.filter((s) => s.frist!.dager! <= 30).length} etikett="frister neste 30 dager" />
      </div>
      <Seksjon tittel="Aktuelle salgsmuligheter" hoyre={<a className="lenkeknapp" href="#kunder/ovmuligheter">Alle</a>}>
        {salg.length ? <ul className="ks-saker">{salg.map((s) => <SakKort key={s.id} s={s} side="ovsammendrag" bareSalg />)}</ul> : <p className="tomt">Ingen åpne salgsmuligheter.</p>}
      </Seksjon>
      <Seksjon tittel="Viktigste nye politiske signaler" hoyre={<a className="lenkeknapp" href="#kunder/ovsignaler">Alle</a>}>
        {nye.length ? <ul className="ks-saker">{nye.map((s) => <SakKort key={s.id} s={s} side="ovsammendrag" />)}</ul> : <p className="tomt">Ingen nye signaler de siste 14 dagene.</p>}
      </Seksjon>
      {r.meg && (
        <Seksjon tittel="Oppdateringer for eksisterende kunder" hoyre={<a className="lenkeknapp" href="#kunder/ovkunder">Kundeoppfølging</a>}>
          {m.kunder.length ? (
            <ul className="ks-kunder">{m.kunder.slice(0, 5).map((k) => { const l = m.kundeSaker.get(k.orgnr)!; return (
              <li key={k.orgnr}>
                <a href={profil(k.orgnr)}><PaLogo navn={k.navn} logo={k.logo} /></a>
                <span><a href={profil(k.orgnr)}><b>{k.navn}</b></a> <span className="dempet liten-tekst">{k.ansvarlig ? `ansvarlig ${k.ansvarlig}` : 'ingen ansvarlig'}</span><br />
                  <button className="lenkeknapp" onClick={() => tilSak(l[0].id, 'ovsammendrag')}>{l[0].tittel}</button>{l.length > 1 && <span className="dempet liten-tekst"> og {l.length - 1} til</span>}</span>
              </li>); })}</ul>
          ) : <p className="tomt">Ingen nye signaler som berører kundene.</p>}
        </Seksjon>
      )}
      <Seksjon tittel="Kommende relevante frister">
        {frister.length ? (
          <ul className="pa-funn">{frister.map((s) => (
            <li key={s.id}><span className="pa-dato">{s.frist!.dato ? dato(s.frist!.dato) : `${s.frist!.dager} d`}</span>
              <span><button className="lenkeknapp pa-funn-tittel" onClick={() => tilSak(s.id, 'ovsammendrag')}>{s.tittel}</button><span className="dempet liten-tekst pa-funn-meta">{s.frist!.tekst}</span></span></li>
          ))}</ul>
        ) : <p className="tomt">Ingen frister de neste 60 dagene.</p>}
      </Seksjon>
      <p className="ks-diskret"><button className="lenkeknapp" onClick={() => tilRadar('ovrapporter')}>Lag ukesrapport</button> · <button className="lenkeknapp" onClick={() => tilRadar('ovvarsling')}>Varsling</button></p>
    </div>
  );
}

// ---------- Politiske signaler ----------
export function KsSignaler() {
  return <MedRadar>{(r) => <Signaler r={r} />}</MedRadar>;
}
function Signaler({ r }: { r: RTilstand }) {
  const [id] = useUnderside();
  const [q, setQ] = useHusk('ks/signaler:q', '');
  const [fase, setFase] = useHusk<'' | RSak['fase']>('ks/signaler:fase', '');
  const [sektor, setSektor] = useHusk('ks/signaler:sektor', '');
  const [type, setType] = useHusk('ks/signaler:type', '');
  const [flere, setFlere] = useHusk('ks/signaler:flere', false);
  const [prio, setPrio] = useHusk('ks/signaler:prio', '');
  const [kun, setKun] = useHusk('ks/signaler:kun', '');
  const [vist, setVist] = useState(25);
  const typer = useMemo(() => [...new Set(r.saker.map((s) => s.type))].sort(), [r.saker]);
  const folger = useMemo(() => new Set(r.folger), [r.folger]);
  const liste = useMemo(() => {
    const t = q.trim().toLowerCase();
    return r.saker.filter((s) => (!t || `${s.tittel} ${s.hva} ${s.avsender}`.toLowerCase().includes(t)) && (!fase || s.fase === fase) && (!sektor || s.sektorer.includes(sektor)) && (!type || s.type === type)
      && (!prio || s.prioritet === prio) && (kun !== 'selskaper' || s.selskaper.some((x) => x.status !== 'uavklart')) && (kun !== 'folger' || folger.has(s.id)) && (kun !== 'kunder' || s.kunder > 0));
  }, [r.saker, q, fase, sektor, type, prio, kun, folger]);
  useEffect(() => { setVist(25); }, [q, fase, sektor, type, prio, kun]);
  if (id) return <SaksProfil id={id} r={r} side="ovsignaler" />;
  const antallFiltre = [prio, kun].filter(Boolean).length;
  return (
    <div className="ks">
      <div className="lokale-filtre">
        <Segment etikett="Fase" verdi={fase} sett={setFase} valg={[{ id: '', navn: 'Alle' }, { id: 'tidlig', navn: 'Tidlige signaler' }, { id: 'forslag', navn: 'Til behandling' }, { id: 'vedtatt', navn: 'Vedtatt' }]} />
      </div>
      <div className="lokale-filtre">
        <input className="sokefelt" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk i sakene" aria-label="Søk i sakene" />
        <select value={sektor} onChange={(e) => setSektor(e.target.value)} aria-label="Sektor"><option value="">Alle sektorer</option>{r.hovedsektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Sakstype"><option value="">Alle sakstyper</option>{typer.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <button className={`knapp knapp--stille${flere ? ' aktiv' : ''}`} onClick={() => setFlere(!flere)} aria-expanded={flere}>{flere ? 'Skjul filtre' : `Flere filtre${antallFiltre ? ` (${antallFiltre})` : ''}`}</button>
        <a className="knapp knapp--stille" href="#kunder/ovsok">+ Ny overvåking</a>
      </div>
      {flere && (
        <div className="filterrad-kompakt">
          <label className="velger"><span className="eyebrow">Prioritet</span><select value={prio} onChange={(e) => setPrio(e.target.value)}><option value="">Alle</option><option value="høy">Høy</option><option value="middels">Middels</option><option value="lav">Lav</option></select></label>
          <label className="velger"><span className="eyebrow">Vis</span><select value={kun} onChange={(e) => setKun(e.target.value)}><option value="">Alle saker</option><option value="selskaper">Med berørte virksomheter</option><option value="kunder">Berører kunder</option>{r.meg && <option value="folger">Saker jeg følger</option>}</select></label>
        </div>
      )}
      <p className="dempet liten-tekst">{liste.length} saker</p>
      {liste.length ? <ul className="ks-saker">{liste.slice(0, vist).map((s) => <SakKort key={s.id} s={s} />)}</ul> : <p className="tomt">Ingen saker med disse valgene.</p>}
      <Mer n={liste.length} vist={vist} sett={setVist} />
    </div>
  );
}

// ---------- Salgsmuligheter ----------
export function KsSalgsmuligheter() {
  return <MedRadar>{(r) => <Salg r={r} />}</MedRadar>;
}
function Salg({ r }: { r: RTilstand }) {
  const [id] = useUnderside();
  const [visning, setVisning] = useHusk<'sak' | 'selskap'>('ks/salg:visning', 'sak');
  const [sektor, setSektor] = useHusk('ks/salg:sektor', '');
  const [ansvarlig, setAnsvarlig] = useHusk('ks/salg:ansvarlig', '');
  const [uavklarte, setUavklarte] = useHusk('ks/salg:uavklarte', false);
  const [vist, setVist] = useState(25);
  const liste = useMemo(() => r.saker.filter((s) => {
    const kandidater = s.selskaper.filter((x) => !x.kunde && x.mulighet && (uavklarte || x.status !== 'uavklart') && !['avvist', 'overfort'].includes(x.tilstand || ''));
    return kandidater.length > 0 && (uavklarte || s.salg) && (!sektor || s.sektorer.includes(sektor)) && (!ansvarlig || kandidater.some((x) => (ansvarlig === 'uten' ? !x.ansvarlig : x.ansvarlig === ansvarlig)));
  }), [r.saker, sektor, ansvarlig, uavklarte]);
  useEffect(() => { setVist(25); }, [sektor, ansvarlig, uavklarte]);
  if (id) return <SaksProfil id={id} r={r} side="ovmuligheter" />;
  return (
    <div className="ks">
      <div className="lokale-filtre">
        <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'sak', navn: 'Per politisk sak' }, { id: 'selskap', navn: 'Per selskap' }]} />
      </div>
      {visning === 'selskap' ? <RadarMuligheter bareSelskap /> : <>
        <div className="lokale-filtre">
          <select value={sektor} onChange={(e) => setSektor(e.target.value)} aria-label="Sektor"><option value="">Alle sektorer</option>{r.hovedsektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
          <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig rådgiver"><option value="">Alle rådgivere</option><option value="uten">Uten ansvarlig</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
          <label className="liten-tekst ks-avkrysning"><input type="checkbox" checked={uavklarte} onChange={(e) => setUavklarte(e.target.checked)} /> Vis uavklarte koblinger</label>
        </div>
        <p className="dempet liten-tekst">{liste.length} saker. Åpne en sak for å tildele, vurdere, avvise eller overføre per selskap. Ingen kontaktes automatisk.</p>
        {liste.length ? <ul className="ks-saker">{liste.slice(0, vist).map((s) => <SakKort key={s.id} s={s} side="ovmuligheter" visBehov bareSalg={!uavklarte} />)}</ul> : <p className="tomt">Ingen salgsmuligheter med disse valgene.</p>}
        <Mer n={liste.length} vist={vist} sett={setVist} />
      </>}
    </div>
  );
}

// ---------- Kundeoppfølging ----------
export function KsKundeoppfolging() {
  return <MedRadar>{(r) => <Kunder r={r} />}</MedRadar>;
}
function Kunder({ r }: { r: RTilstand }) {
  const [id] = useUnderside();
  const [ansvarlig, setAnsvarlig] = useHusk('ks/kunder:ansvarlig', '');
  const [aapen, setAapen] = useState<string | null>(null);
  const perKunde = useMemo(() => {
    const m = new Map<string, RSak[]>();
    for (const s of r.saker) for (const x of s.selskaper) if (x.kunde && x.status !== 'uavklart') m.set(x.orgnr, [...(m.get(x.orgnr) || []), s]);
    return m;
  }, [r.saker]);
  if (id) return <SaksProfil id={id} r={r} side="ovkunder" />;
  if (!r.meg) return <p className="tomt">Kundeoppfølgingen er bare tilgjengelig for innloggede rådgivere. <button className="lenkeknapp" onClick={() => tilRadar('ovmin')}>Logg inn</button></p>;
  const ansvarlige = [...new Set(r.kundeliste.map((k) => k.ansvarlig).filter(Boolean) as string[])].sort();
  // Kunder med nye saker (siste 30 dager) først, deretter alfabetisk
  const nye = (k: RKundeRad) => (perKunde.get(k.orgnr) || []).filter((s) => nylig(s, 30)).length;
  const liste = r.kundeliste.filter((k) => !ansvarlig || k.ansvarlig === ansvarlig).sort((a, b) => Number(nye(b) > 0) - Number(nye(a) > 0) || nye(b) - nye(a) || a.navn.localeCompare(b.navn, 'nb'));
  return (
    <div className="ks">
      <div className="lokale-filtre">
        <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig"><option value="">Alle ansvarlige</option>{ansvarlige.map((a) => <option key={a} value={a}>{a}</option>)}</select>
        <span className="dempet liten-tekst">{liste.length} kunder · {liste.filter((k) => nye(k) > 0).length} med nye signaler</span>
      </div>
      {!liste.length ? <p className="tomt">Ingen kunder registrert med status «kunde» i Kunder og salg.</p> : (
        <ul className="ks-kundeliste">{liste.map((k) => {
          const saker = perKunde.get(k.orgnr) || [];
          const n = nye(k);
          const temaer = [...k.temaer.prosesser, ...k.temaer.lover, ...k.temaer.begreper].length;
          return (
            <li key={k.orgnr} className={aapen === k.orgnr ? 'aapen' : ''}>
              <div className="ks-kunde-rad" onClick={() => setAapen(aapen === k.orgnr ? null : k.orgnr)}>
                <a href={profil(k.orgnr)} onClick={(e) => e.stopPropagation()}><PaLogo navn={k.navn} logo={k.logo} str={32} /></a>
                <span className="ks-kunde-navn"><a href={profil(k.orgnr)} onClick={(e) => e.stopPropagation()}><b>{k.navn}</b></a><span className="dempet liten-tekst">{k.ansvarlig ? `Ansvarlig: ${k.ansvarlig}` : 'Ingen ansvarlig'} · {temaer ? `${temaer} temaer fulgt` : 'ingen temaer fulgt'}</span></span>
                <span className={`ks-teller${n ? ' ny' : ''}`}>{n ? `${n} ny${n === 1 ? '' : 'e'}` : saker.length ? `${saker.length} saker` : 'Ingen saker'}</span>
              </div>
              {aapen === k.orgnr && <KundeDetalj k={k} saker={saker} r={r} />}
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}
function KundeDetalj({ k, saker, r }: { k: RKundeRad; saker: RSak[]; r: RTilstand }) {
  const [del, setDel] = useState<'saker' | 'temaer' | 'notater'>('saker');
  return (
    <div className="ks-kunde-detalj">
      <Segment verdi={del} sett={setDel} valg={[{ id: 'saker', navn: `Saker (${saker.length})` }, { id: 'temaer', navn: 'Saker, prosesser og nøkkelord som følges' }, { id: 'notater', navn: 'Notater' }]} />
      {del === 'saker' && (saker.length ? <ul className="ks-saker">{saker.slice(0, 8).map((s) => <SakKort key={s.id} s={s} side="ovkunder" />)}</ul> : <p className="tomt">Ingen aktuelle saker er koblet til kunden. Legg til prosesser, lover og nøkkelord under «Saker, prosesser og nøkkelord som følges».</p>)}
      {del === 'temaer' && <ProfilDetalj orgnr={k.orgnr} r={r} />}
      {del === 'notater' && <Notater nokkel={k.orgnr} />}
    </div>
  );
}

/** Oppdaterer radaren i bakgrunnen etter endringer andre steder (f.eks. ny kunde i Pitchlisten) */
export const oppfriskRadar = () => { void lastRadar(); };
