'use client';
// Overvåking › Min overvåking: rådgiverens arbeidsflate. Nye treff fra egne, delte og abonnerte søk og festede
// nøkkelord (hvert dokument én gang, med hvilke søk det traff), oppdateringer i fulgte saker og kommende frister.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Seksjon, Stat, Segment } from '../../../felles';
import { MAL, MAPPE_ART, KILDER, type Kilde, type Mappe, type Tilstand, type Treff } from '@/lib/overvaking/typer';
import { KreverBruker, BrukerLinje, TreffRad, LagretRad, TilgangMerke, gjor, telling, tilOvervaking, useStartValg, dato, dagerTil } from './felles';

export function MinOvervaking() {
  return <KreverBruker>{(t) => <Innhold t={t} />}</KreverBruker>;
}

function Innhold({ t }: { t: Tilstand & { meg: string } }) {
  const start = useStartValg('ovmin');
  const [mappe, setMappe] = useState('');
  const [ord, setOrd] = useState<string | null>(null);
  const [visning, setVisning] = useState<'nye' | 'alle' | 'lagret'>('nye');
  const forrige = useRef(t.sistBesok);
  // Registrer besøket (forrige besøk brukes til å vise hva som har kommet siden sist)
  useEffect(() => { gjor('besok').catch(() => {}); }, []);
  useEffect(() => { if (start?.ord) setOrd(start.ord); }, [start]);
  const n = telling(t);
  const iMappe = (m?: string) => !mappe || m === mappe;
  const sok = t.sok.filter((s) => s.aktiv && iMappe(s.mappe));
  const festet = t.festet.filter((f) => iMappe(f.mappe));
  const saker = t.saker.filter((s) => s.aktiv && iMappe(s.mappe));
  const malIMappe = new Set([...sok.map((s) => MAL.sok(s.id)), ...festet.map((f) => MAL.ord(f.ord))]);
  const strom = t.strom.filter((x) => !mappe || x.kilder.some((k) => malIMappe.has(k.mal)));
  const vist = visning === 'nye' ? strom.filter((x) => x.ny) : strom;
  const lagretIder = new Set(t.lagret.map((l) => l.dok.id));
  const oppdaterte = saker.filter((s) => t.sakStatus[s.id]?.nye || t.sakStatus[s.id]?.statusEndret);
  const tomt = !t.sok.some((s) => s.aktiv) && !t.festet.length && !t.saker.some((s) => s.aktiv);
  const nyeSidenBesok = forrige.current ? strom.filter((x) => x.ny && x.dok.dato > forrige.current!).length : 0;

  return (
    <div className="ov">
      <BrukerLinje t={t} />
      <div className="stats">
        <Stat tall={n.treff} etikett="nye treff" hint={nyeSidenBesok ? `${nyeSidenBesok} publisert siden forrige besøk` : 'Uleste treff i søk og nøkkelord'} onClick={() => setVisning('nye')} />
        <Stat tall={n.saker} etikett="oppdaterte saker" hint="Nye dokumenter eller ny status" onClick={() => tilOvervaking('ovsaker')} />
        <Stat tall={n.frister} etikett="frister neste 30 dager" hint="Fra fulgte saker og treff" />
        <Stat tall={t.sok.filter((s) => s.aktiv).length} etikett="aktive overvåkingssøk" hint={`${t.festet.length} festede nøkkelord`} onClick={() => tilOvervaking('ovsok')} />
      </div>

      {t.mapper.length > 0 && (
        <div className="ov-mappelinje">
          <span className="eyebrow">Arbeidsområde</span>
          <div className="chips">
            <button className={`chip${!mappe ? ' på' : ''}`} onClick={() => setMappe('')}>Alle</button>
            {t.mapper.map((m) => <button key={m.id} className={`chip${mappe === m.id ? ' på' : ''}`} onClick={() => setMappe(mappe === m.id ? '' : m.id)}>{m.navn}</button>)}
          </div>
        </div>
      )}

      {tomt && (
        <div className="ov-kom-i-gang">
          <h3>Sett opp overvåkingen din</h3>
          <p className="dempet">Fest et nøkkelord, lag et overvåkingssøk eller følg en sak. Nye treff dukker opp her når dataene oppdateres.</p>
          <div className="ov-knapper">
            <button className="knapp" onClick={() => tilOvervaking('ovsok', { ny: '1' })}>Lag ditt første overvåkingssøk</button>
            <button className="knapp knapp--stille" onClick={() => tilOvervaking('ovfelles')}>Se felles overvåking</button>
          </div>
        </div>
      )}

      <Nokkelord t={t} festet={festet} valgt={ord} velg={setOrd} mappe={mappe} />
      {ord && <OrdTreff ord={ord} lukk={() => setOrd(null)} lagret={lagretIder} />}

      <div className="ov-to">
        <Seksjon tittel={visning === 'lagret' ? 'Lagrede treff' : visning === 'nye' ? 'Nye treff' : 'Siste treff'} hoyre={
          <div className="ov-hode-hoyre">
            <Segment etikett="Vis" verdi={visning} sett={setVisning} valg={[{ id: 'nye', navn: `Nye (${strom.filter((x) => x.ny).length})` }, { id: 'alle', navn: 'Siste tre uker' }, { id: 'lagret', navn: `Lagret (${t.lagret.length})` }]} />
            {visning !== 'lagret' && strom.some((x) => x.ny) && <button className="lenkeknapp" onClick={() => gjor('lest', { alle: true })}>Marker alt som lest</button>}
          </div>
        }>
          {visning === 'lagret' ? (
            t.lagret.filter((l) => iMappe(l.mappe)).length === 0 ? <p className="tomt">Ingen lagrede treff{mappe ? ' i dette arbeidsområdet' : ''}. Trykk «Lagre» på et treff for å ta vare på det.</p>
              : <ul className="ov-treffliste">{t.lagret.filter((l) => iMappe(l.mappe)).map((l) => <LagretRad key={l.dok.id} dok={l.dok} mappe={l.mappe} mapper={t.mapper} />)}</ul>
          ) : vist.length === 0 ? (
            <p className="tomt">{visning === 'nye' ? 'Ingen nye treff. Du er à jour.' : 'Ingen treff de siste tre ukene.'}</p>
          ) : <Strom liste={vist} lagret={lagretIder} />}
        </Seksjon>

        <div className="ov-side">
          <Seksjon tittel="Fulgte saker" hoyre={<button className="lenkeknapp" onClick={() => tilOvervaking('ovsaker')}>Alle saker</button>}>
            {saker.length === 0 ? <p className="tomt">Du følger ingen saker. Trykk «Følg sak» på en sak under Stortinget eller Regjeringen.</p> : (
              <ul className="ov-sakliste">
                {(oppdaterte.length ? oppdaterte : saker).slice(0, 6).map((s) => {
                  const st = t.sakStatus[s.id];
                  return (
                    <li key={s.id}>
                      <button className="ov-sak-tittel" onClick={() => tilOvervaking('ovsaker', { sak: s.id })}>{s.tittel}</button>
                      <span className="liten-tekst">
                        {st?.statusEndret && <span className="ov-ny">Ny status: {st.statusEndret.til}</span>}
                        {st?.nye ? <span className="ov-ny">{st.nye} nye dokumenter</span> : null}
                        {!st?.statusEndret && !st?.nye && <span className="dempet">{st?.status || ''}{st?.siste ? ` · ${dato(st.siste.dato)}: ${st.siste.tekst}` : ''}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {oppdaterte.length > 0 && saker.length > oppdaterte.length && <p className="dempet liten-tekst">{saker.length - oppdaterte.length} andre fulgte saker uten nye oppdateringer.</p>}
          </Seksjon>

          <Seksjon tittel="Kommende frister">
            {t.frister.length === 0 ? <p className="tomt">Ingen kjente frister i det du følger de neste 90 dagene.</p> : (
              <ul className="ov-frister">
                {t.frister.slice(0, 8).map((f, i) => {
                  const d = dagerTil(f.dato);
                  return (
                    <li key={i}>
                      <time className={d <= 7 ? 'haster' : ''}>{dato(f.dato)}<span className="dempet"> {d === 0 ? 'i dag' : `om ${d} d`}</span></time>
                      <span><a href={f.intern || f.url} target={f.intern ? undefined : '_blank'} rel="noreferrer">{f.tekst.length > 140 ? `${f.tekst.slice(0, 137)} …` : f.tekst}</a><span className="dempet liten-tekst"> · {f.fra}</span></span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Seksjon>

          <Seksjon tittel="Overvåkingssøk" hoyre={<button className="lenkeknapp" onClick={() => tilOvervaking('ovsok', { ny: '1' })}>Nytt søk</button>}>
            {sok.length === 0 ? <p className="tomt">Ingen aktive søk{mappe ? ' i dette arbeidsområdet' : ''}.</p> : (
              <ul className="ov-sokliste">
                {sok.map((s) => {
                  const st = t.status[MAL.sok(s.id)];
                  return (
                    <li key={s.id}>
                      <button className="ov-sak-tittel" onClick={() => tilOvervaking('ovsok', { sok: s.id })}>{s.navn}</button>
                      <span className="liten-tekst">{st?.nye ? <span className="ov-ny">{st.nye} nye</span> : <span className="dempet">ingen nye</span>} <TilgangMerke tilgang={s.tilgang} eier={s.eier} meg={t.meg} /></span>
                      {st?.nye ? <button className="lenkeknapp liten" onClick={() => gjor('lest', { mal: MAL.sok(s.id) })}>Marker som lest</button> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Seksjon>

          <Arbeidsomrader t={t} valgt={mappe} velg={setMappe} />
        </div>
      </div>
    </div>
  );
}

function Strom({ liste, lagret }: { liste: Treff[]; lagret: Set<string> }) {
  const [antall, setAntall] = useState(30);
  return (
    <>
      <ul className="ov-treffliste">{liste.slice(0, antall).map((x) => <TreffRad key={x.dok.id} x={x} lagret={lagret.has(x.dok.id)} />)}</ul>
      {antall < liste.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 50)}>Vis flere ({liste.length - antall} til)</button>}
      <p className="dempet liten-tekst">Søkene dekker tittel, ingress og emneord, ikke fulltekst i dokumentene. Treff som er eldre enn 120 dager, regnes ikke som nye.</p>
    </>
  );
}

// ---------- Festede nøkkelord ----------
function Nokkelord({ t, festet, valgt, velg, mappe }: { t: Tilstand & { meg: string }; festet: Tilstand['festet']; valgt: string | null; velg: (o: string | null) => void; mappe: string }) {
  const [nytt, setNytt] = useState('');
  const [kilder, setKilder] = useState<Kilde[]>([]);
  const [feil, setFeil] = useState('');
  const leggTil = async () => {
    setFeil('');
    try { await gjor('festOrd', { ord: nytt, kilder, mappe: mappe || undefined }); setNytt(''); } catch (e) { setFeil((e as Error).message); }
  };
  return (
    <div className="ov-nokkelord">
      <span className="eyebrow">Festede nøkkelord</span>
      <div className="chips">
        {festet.map((f) => {
          const st = t.status[MAL.ord(f.ord)];
          return (
            <span key={f.ord} className={`ov-ord${valgt === f.ord ? ' på' : ''}`}>
              <button onClick={() => velg(valgt === f.ord ? null : f.ord)} title={`${st?.antall ?? 0} treff totalt${f.kilder?.length ? ` i ${f.kilder.join(', ')}` : ''}`}>
                {f.ord}{st?.nye ? <span className="ov-ord-nye">{st.nye}</span> : null}
              </button>
              <button className="ov-ord-x" aria-label={`Fjern ${f.ord}`} onClick={() => gjor('fjernOrd', { ord: f.ord })}>×</button>
            </span>
          );
        })}
        <form className="ov-ord-ny" onSubmit={(e) => { e.preventDefault(); if (nytt.trim()) leggTil(); }}>
          <input value={nytt} onChange={(e) => setNytt(e.target.value)} placeholder="Fest et ord, f.eks. formuesskatt" aria-label="Nytt nøkkelord" />
          {nytt.trim() && (
            <select value={kilder.join(',')} onChange={(e) => setKilder(e.target.value ? (e.target.value.split(',') as Kilde[]) : [])} aria-label="Kilder">
              <option value="">Alle kilder</option>
              {KILDER.map((k) => <option key={k.id} value={k.id}>Bare {k.navn.toLowerCase()}</option>)}
            </select>
          )}
          <button className="knapp knapp--stille" disabled={!nytt.trim()}>Fest</button>
        </form>
      </div>
      {feil && <p className="advarsel liten-tekst">{feil}</p>}
    </div>
  );
}

function OrdTreff({ ord, lukk, lagret }: { ord: string; lukk: () => void; lagret: Set<string> }) {
  const [d, setD] = useState<{ antall: number; perKilde: Record<string, number>; treff: Treff[]; feil?: string } | null>(null);
  const [kilde, setKilde] = useState<'' | Kilde>('');
  useEffect(() => { setD(null); fetch(`/api/pa/overvaking/sok?ord=${encodeURIComponent(ord)}`).then((r) => r.json()).then(setD).catch((e) => setD({ antall: 0, perKilde: {}, treff: [], feil: e.message })); }, [ord]);
  const liste = (d?.treff || []).filter((x) => !kilde || x.dok.kilde === kilde);
  return (
    <Seksjon tittel={`Treff for «${ord}»`} hoyre={<button className="lenkeknapp" onClick={lukk}>Lukk</button>}>
      {!d ? <p className="laster"><span className="spinner" /> Søker …</p> : d.feil ? <p className="advarsel">{d.feil}</p> : (
        <>
          <Segment etikett="Kilde" verdi={kilde} sett={setKilde} valg={[{ id: '' as const, navn: `Alle (${d.antall})` }, ...KILDER.map((k) => ({ id: k.id, navn: `${k.navn} (${d.perKilde[k.id] || 0})` }))]} />
          {liste.length === 0 ? <p className="tomt">Ingen treff.</p> : <Strom liste={liste.map((x) => ({ ...x, kilder: [] }))} lagret={lagret} />}
          {d.antall > d.treff.length && <p className="dempet liten-tekst">Viser de {d.treff.length} nyeste av {d.antall} treff.</p>}
        </>
      )}
    </Seksjon>
  );
}

// ---------- Arbeidsområder ----------
function Arbeidsomrader({ t, valgt, velg }: { t: Tilstand & { meg: string }; valgt: string; velg: (m: string) => void }) {
  const [ny, setNy] = useState(false);
  const [navn, setNavn] = useState('');
  const [art, setArt] = useState<Mappe['art']>('kunde');
  const [feil, setFeil] = useState('');
  const m = t.mapper.find((x) => x.id === valgt);
  const tell = (id: string) => t.sok.filter((s) => s.mappe === id).length + t.saker.filter((s) => s.mappe === id).length + t.festet.filter((f) => f.mappe === id).length + t.lagret.filter((l) => l.mappe === id).length;
  return (
    <Seksjon tittel="Arbeidsområder" hoyre={<button className="lenkeknapp" onClick={() => setNy(!ny)}>{ny ? 'Avbryt' : 'Ny mappe'}</button>}>
      {ny && (
        <form className="ov-ny-mappe" onSubmit={async (e) => { e.preventDefault(); setFeil(''); try { const r = await gjor('nyMappe', { navn, art }); setNavn(''); setNy(false); if (r.id) velg(r.id); } catch (x) { setFeil((x as Error).message); } }}>
          <input value={navn} onChange={(e) => setNavn(e.target.value)} placeholder="Navn, f.eks. kunde eller prosjekt" aria-label="Navn på mappen" />
          <select value={art} onChange={(e) => setArt(e.target.value as Mappe['art'])} aria-label="Type">{(Object.keys(MAPPE_ART) as Mappe['art'][]).map((a) => <option key={a} value={a}>{MAPPE_ART[a]}</option>)}</select>
          <button className="knapp knapp--stille" disabled={!navn.trim()}>Opprett</button>
          {feil && <p className="advarsel liten-tekst">{feil}</p>}
        </form>
      )}
      {t.mapper.length === 0 && !ny ? <p className="tomt">Samle søk, saker, nøkkelord og lagrede treff per kunde, prosjekt eller politikkområde.</p> : (
        <ul className="ov-sokliste">
          {t.mapper.map((x) => (
            <li key={x.id}>
              <button className={`ov-sak-tittel${valgt === x.id ? ' på' : ''}`} onClick={() => velg(valgt === x.id ? '' : x.id)}>{x.navn}</button>
              <span className="liten-tekst dempet">{MAPPE_ART[x.art]} · {tell(x.id)} {tell(x.id) === 1 ? "element" : "elementer"} <TilgangMerke tilgang={x.tilgang} eier={x.eier} meg={t.meg} /></span>
            </li>
          ))}
        </ul>
      )}
      {m && <MappeDetalj m={m} t={t} />}
    </Seksjon>
  );
}

function MappeDetalj({ m, t }: { m: Tilstand['mapper'][number]; t: Tilstand & { meg: string } }) {
  const [notat, setNotat] = useState(m.notat || '');
  const [lagrer, setLagrer] = useState(false);
  useEffect(() => setNotat(m.notat || ''), [m.id, m.notat]);
  const festetUten = t.festet.filter((f) => !f.mappe);
  return (
    <div className="ov-mappe-detalj">
      <label className="ov-notat"><span className="eyebrow">Interne notater</span>
        <textarea value={notat} onChange={(e) => setNotat(e.target.value)} rows={3} disabled={!m.min} placeholder={m.min ? 'Notater for arbeidsområdet' : ''} />
      </label>
      {m.min && notat !== (m.notat || '') && <button className="knapp knapp--stille" disabled={lagrer} onClick={async () => { setLagrer(true); try { await gjor('endreMappe', { id: m.id, notat }); } finally { setLagrer(false); } }}>Lagre notat</button>}
      {festetUten.length > 0 && (
        <p className="liten-tekst dempet">Legg nøkkelord i mappen: {festetUten.map((f, i) => <span key={f.ord}>{i > 0 && ', '}<button className="lenkeknapp" onClick={() => gjor('flyttTilMappe', { ord: f.ord, mappe: m.id })}>{f.ord}</button></span>)}</p>
      )}
      {m.min && <p className="liten-tekst"><button className="lenkeknapp" onClick={() => { if (confirm(`Slette mappen «${m.navn}»? Innholdet beholdes, bare uten mappe.`)) gjor('slettMappe', { id: m.id }); }}>Slett mappen</button></p>}
    </div>
  );
}
