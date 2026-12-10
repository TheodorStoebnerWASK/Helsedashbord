'use client';
// Overvåking › Lagrede søk: egne og delte overvåkingssøk, og skjemaet for å lage eller endre et søk. Enkelt søk
// krever ingen søkesyntaks; avansert søk tar AND, OR, NOT, «fraser» og parenteser. Treffene vises før søket lagres.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, Segment, Chips } from '../../../felles';
import { DEPER } from '../regjering/felles';
import { fraEnkel, tolk } from '@/lib/overvaking/sok';
import { DOKTYPER, KILDER, MAL, type Enkel, type Filter, type Kilde, type Sok, type Tilgang, type Tilstand, type Treff } from '@/lib/overvaking/typer';
import { KreverBruker, BrukerLinje, TilgangMerke, TilgangValg, MappeVelger, TreffRad, gjor, useStartValg, dato, fornavn } from './felles';

export function LagredeSok() {
  return <KreverBruker>{(t) => <Innhold t={t} />}</KreverBruker>;
}

function Innhold({ t }: { t: Tilstand & { meg: string } }) {
  const start = useStartValg('ovsok');
  const [redigerer, setRedigerer] = useState<Sok | 'ny' | null>(null);
  const [apen, setApen] = useState<string | null>(null);
  useEffect(() => {
    if (start?.ny) setRedigerer('ny');
    if (start?.sok) setApen(start.sok);
  }, [start]);
  if (redigerer) return <Skjema t={t} sok={redigerer === 'ny' ? null : redigerer} ferdig={(id) => { setRedigerer(null); if (id) setApen(id); }} />;
  const egne = t.sok.filter((s) => s.min);
  const delt = t.sok.filter((s) => !s.min && s.tilgang === 'delt');
  const abonnert = t.sok.filter((s) => !s.min && s.tilgang === 'felles' && s.aktiv);
  return (
    <div className="ov">
      <BrukerLinje t={t} />
      <div className="ov-knapper"><button className="knapp" onClick={() => setRedigerer('ny')}>Nytt overvåkingssøk</button></div>
      <SokListe tittel="Mine søk" liste={egne} t={t} apen={apen} setApen={setApen} rediger={setRedigerer} tom="Du har ingen egne søk ennå." />
      {delt.length > 0 && <SokListe tittel="Delt med meg" liste={delt} t={t} apen={apen} setApen={setApen} rediger={setRedigerer} />}
      {abonnert.length > 0 && <SokListe tittel="Felles søk jeg abonnerer på" liste={abonnert} t={t} apen={apen} setApen={setApen} rediger={setRedigerer} />}
    </div>
  );
}

export function kriterier(s: Pick<Sok, 'uttrykk' | 'filter'>, navn: { kat: (id: string) => string; komite: (id: string) => string }) {
  const f = s.filter, deler: string[] = [];
  if (f.kilder?.length) deler.push(f.kilder.map((k) => KILDER.find((x) => x.id === k)?.navn).join(', '));
  if (f.kategorier?.length) deler.push(f.kategorier.map(navn.kat).join(', '));
  if (f.departementer?.length) deler.push(f.departementer.map((d) => DEPER.find((x) => (x.rss ?? 0) === d)?.kort || d).join(', '));
  if (f.komiteer?.length) deler.push(f.komiteer.map(navn.komite).join(', '));
  if (f.typer?.length) deler.push(f.typer.map((x) => DOKTYPER.find((y) => y.id === x)?.navn || x).join(', '));
  if (f.fylker?.length) deler.push(f.fylker.join(', '));
  return deler;
}

function SokListe({ tittel, liste, t, apen, setApen, rediger, tom }: { tittel: string; liste: Tilstand['sok']; t: Tilstand & { meg: string }; apen: string | null; setApen: (id: string | null) => void; rediger: (s: Sok) => void; tom?: string }) {
  const { katNavn, data } = useData();
  return (
    <Seksjon tittel={tittel}>
      {liste.length === 0 ? <p className="tomt">{tom}</p> : (
        <ul className="ov-sokkort">
          {liste.map((s) => {
            const st = t.status[MAL.sok(s.id)];
            const k = kriterier(s, { kat: katNavn, komite: (id) => data.komiteNavn[id] || id });
            return (
              <li key={s.id} className={apen === s.id ? 'apen' : ''}>
                <div className="ov-sokkort-hode" onClick={() => setApen(apen === s.id ? null : s.id)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setApen(apen === s.id ? null : s.id); }}>
                  <span className="ov-sak-navn">{s.navn}</span>
                  <span className="liten-tekst">{st?.nye ? <span className="ov-ny">{st.nye} nye</span> : null} <span className="dempet">{st?.antall ?? 0} treff totalt</span> <TilgangMerke tilgang={s.tilgang} eier={s.eier} meg={t.meg} />{!s.aktiv && <span className="dempet"> · skjult</span>}</span>
                  <code className="ov-uttrykk">{s.uttrykk || '(bare filtre)'}</code>
                  {k.length > 0 && <span className="dempet liten-tekst">{k.join(' · ')}</span>}
                </div>
                {apen === s.id && <SokTreff s={s} t={t} rediger={() => rediger(s)} />}
              </li>
            );
          })}
        </ul>
      )}
    </Seksjon>
  );
}

function SokTreff({ s, t, rediger }: { s: Tilstand['sok'][number]; t: Tilstand & { meg: string }; rediger: () => void }) {
  const [d, setD] = useState<{ treff: Treff[]; antall: number } | null>(null);
  useEffect(() => { fetch('/api/pa/overvaking/sok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uttrykk: s.uttrykk, filter: s.filter }) }).then((r) => r.json()).then(setD).catch(() => setD({ treff: [], antall: 0 })); }, [s.uttrykk, s.filter]);
  const nye = new Set(t.strom.filter((x) => x.ny && x.kilder.some((k) => k.mal === MAL.sok(s.id))).map((x) => x.dok.id));
  const lagret = new Set(t.lagret.map((l) => l.dok.id));
  return (
    <div className="ov-sokkort-innhold">
      <div className="ov-knapper">
        {s.min && <button className="knapp knapp--stille" onClick={rediger}>Endre søket</button>}
        {nye.size > 0 && <button className="knapp knapp--stille" onClick={() => gjor('lest', { mal: MAL.sok(s.id) })}>Marker som lest</button>}
        {s.min && <button className="lenkeknapp" onClick={() => { if (confirm(`Slette søket «${s.navn}»?`)) gjor('slettSok', { id: s.id }); }}>Slett</button>}
        {!s.min && s.tilgang === 'delt' && <button className="lenkeknapp" onClick={() => gjor('abonner', { id: s.id, pa: !s.aktiv })}>{s.aktiv ? 'Skjul fra min oversikt' : 'Vis i min oversikt'}</button>}
        {!s.min && s.tilgang === 'felles' && <button className="lenkeknapp" onClick={() => gjor('abonner', { id: s.id, pa: false })}>Avslutt abonnement</button>}
        {!s.min && <span className="dempet liten-tekst">Laget av {fornavn(s.eier)}{s.endret ? `, endret ${dato(s.endret)}` : ''}</span>}
        {s.min && <MappeVelger mapper={t.mapper} verdi={s.mappe} sett={(m) => gjor('lagreSok', { sok: { ...s, mappe: m } })} />}
      </div>
      {!d ? <p className="laster"><span className="spinner" /> Henter treff …</p> : d.treff.length === 0 ? <p className="tomt">Ingen treff ennå.</p> : (
        <ul className="ov-treffliste">{d.treff.slice(0, 25).map((x) => <TreffRad key={x.dok.id} x={{ ...x, ny: nye.has(x.dok.id), kilder: x.kilder.map((k) => ({ ...k, navn: 'Treff på' })) }} lagret={lagret.has(x.dok.id)} />)}</ul>
      )}
      {d && d.antall > 25 && <p className="dempet liten-tekst">Viser de 25 nyeste av {d.antall} treff.</p>}
    </div>
  );
}

// ---------- Skjemaet ----------
const TOM: Enkel = { alle: '', noen: '', frase: '', ikke: '' };
function Skjema({ t, sok, ferdig }: { t: Tilstand & { meg: string }; sok: Sok | null; ferdig: (id?: string) => void }) {
  const { data, katNavn } = useData();
  const [navn, setNavn] = useState(sok?.navn || '');
  const [modus, setModus] = useState<'enkel' | 'avansert'>(sok && !sok.enkel ? 'avansert' : 'enkel');
  const [enkel, setEnkel] = useState<Enkel>(sok?.enkel || TOM);
  const [avansert, setAvansert] = useState(sok?.uttrykk || '');
  const [filter, setFilter] = useState<Filter>(sok?.filter || {});
  const [tilgang, setTilgang] = useState<Tilgang>(sok?.tilgang || 'personlig');
  const [medlemmer, setMedlemmer] = useState<string[]>(sok?.medlemmer || []);
  const [mappe, setMappe] = useState(sok?.mappe || '');
  const [feil, setFeil] = useState('');
  const [lagrer, setLagrer] = useState(false);
  const uttrykk = modus === 'enkel' ? fraEnkel(enkel) : avansert;
  const tolket = useMemo(() => tolk(uttrykk), [uttrykk]);
  const settF = <K extends keyof Filter>(k: K, v: Filter[K]) => setFilter((f) => ({ ...f, [k]: v }));
  const fylker = useMemo(() => [...new Set(Object.values(data.personer).map((p) => p.fylke).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'nb')), [data.personer]);
  const deper = DEPER.filter((d) => d.rss != null || /digitalisering/i.test(d.navn));
  const iBruk = new Set(data.elementer.map((e) => e.komite).filter(Boolean));
  const komiteer = Object.entries(data.komiteNavn).filter(([id]) => iBruk.has(id)).sort((a, b) => a[1].localeCompare(b[1], 'nb'));
  const typer = DOKTYPER.filter((x) => !filter.kilder?.length || x.kilde === 'begge' || filter.kilder.includes(x.kilde as Kilde));
  const lagre = async () => {
    setFeil(''); setLagrer(true);
    try {
      const r = await gjor('lagreSok', { sok: { id: sok?.id, navn, uttrykk, enkel: modus === 'enkel' ? enkel : undefined, filter, tilgang, medlemmer, mappe } });
      ferdig(r.id);
    } catch (e) { setFeil((e as Error).message); }
    setLagrer(false);
  };
  return (
    <div className="ov ov-skjema">
      <div className="lokale-filtre"><button className="knapp knapp--naken" onClick={() => ferdig()}>← Avbryt</button></div>
      <h2 className="pa-tittel">{sok ? `Endre «${sok.navn}»` : 'Nytt overvåkingssøk'}</h2>
      <div className="ov-to ov-to--skjema">
        <div>
          <label className="felt"><span>Navn på søket</span><input value={navn} onChange={(e) => setNavn(e.target.value)} placeholder="F.eks. Kunde X: refusjon av legemidler" /></label>
          <Segment etikett="Søketype" verdi={modus} sett={(m) => { if (m === 'avansert' && !avansert) setAvansert(fraEnkel(enkel)); setModus(m); }} valg={[{ id: 'enkel', navn: 'Enkelt søk' }, { id: 'avansert', navn: 'Avansert søk' }]} />
          {modus === 'enkel' ? (
            <div className="ov-enkel">
              <label className="felt"><span>Alle disse ordene</span><input value={enkel.alle} onChange={(e) => setEnkel({ ...enkel, alle: e.target.value })} placeholder="skatt bolig" /></label>
              <label className="felt"><span>Minst ett av disse ordene</span><input value={enkel.noen} onChange={(e) => setEnkel({ ...enkel, noen: e.target.value })} placeholder="sykefravær sykmelding" /></label>
              <label className="felt"><span>Eksakte fraser (skill med komma)</span><input value={enkel.frase} onChange={(e) => setEnkel({ ...enkel, frase: e.target.value })} placeholder="offentlige anskaffelser, digital helse" /></label>
              <label className="felt"><span>Ingen av disse ordene</span><input value={enkel.ikke} onChange={(e) => setEnkel({ ...enkel, ikke: e.target.value })} placeholder="kommune" /></label>
            </div>
          ) : (
            <label className="felt"><span>Søkeuttrykk</span><textarea rows={3} value={avansert} onChange={(e) => setAvansert(e.target.value)} placeholder='(helseteknologi OR "digital helse") AND anskaffelse NOT kommune' /></label>
          )}
          <p className="dempet liten-tekst">Ord treffer også bøyde og sammensatte former som starter med ordet («refusjon» gir «refusjonsordningen»). Skriv * foran for å treffe inne i ord («*skatt» gir «formuesskatt»). {modus === 'avansert' && 'Bruk AND, OR og NOT med store bokstaver, «anførselstegn» for fraser og parenteser for å gruppere.'}</p>
          {uttrykk && <p className="liten-tekst">Søket blir: <code className="ov-uttrykk">{uttrykk}</code></p>}
          {tolket.feil && <p className="advarsel liten-tekst">{tolket.feil}</p>}

          <h3 className="ov-h3">Avgrensning</h3>
          <div className="ov-filter">
            <span className="eyebrow">Datakilder</span>
            <Chips valg={KILDER.map((k) => ({ id: k.id, navn: k.navn }))} valgt={filter.kilder || []} sett={(v) => settF('kilder', v)} />
            <span className="eyebrow">Politikkområder</span>
            <Chips valg={data.taksonomi.kategorier.map((k) => ({ id: k.id, navn: k.navn }))} valgt={filter.kategorier || []} sett={(v) => settF('kategorier', v)} />
            <span className="eyebrow">Dokumenttyper</span>
            <Chips valg={typer.map((x) => ({ id: x.id, navn: x.navn }))} valgt={filter.typer || []} sett={(v) => settF('typer', v)} />
            <span className="eyebrow">Departementer <span className="dempet">(regjeringens dokumenter og spørsmål til statsråden)</span></span>
            <Chips valg={deper.map((d) => ({ id: String(d.rss ?? 0), navn: d.kort }))} valgt={(filter.departementer || []).map(String)} sett={(v) => settF('departementer', v.map(Number))} />
            <span className="eyebrow">Komiteer <span className="dempet">(saker og høringer på Stortinget)</span></span>
            <Chips valg={komiteer.map(([id, n]) => ({ id, navn: n.replace(/komiteen$/, '').replace(/-$/, '') || n }))} valgt={filter.komiteer || []} sett={(v) => settF('komiteer', v)} />
            <span className="eyebrow">Geografi <span className="dempet">(representantens valgdistrikt, og regionaviser)</span></span>
            <Chips valg={fylker.map((f) => ({ id: f, navn: f }))} valgt={filter.fylker || []} sett={(v) => settF('fylker', v)} />
          </div>
          <p className="dempet liten-tekst">Tomme avgrensninger betyr alt. Dokumenter som mangler et felt (for eksempel komité for nyhetsartikler), faller bort når du avgrenser på det feltet.</p>

          <h3 className="ov-h3">Hvem kan se søket</h3>
          <TilgangValg tilgang={tilgang} medlemmer={medlemmer} meg={t.meg} sett={(a, m) => { setTilgang(a); setMedlemmer(m); }} />
          <MappeVelger etikett="Arbeidsområde" mapper={t.mapper.filter((m) => m.min || m.tilgang !== 'personlig')} verdi={mappe} sett={setMappe} />
          {tilgang === 'felles' && t.sok.some((s) => s.tilgang === 'felles' && s.id !== sok?.id && s.uttrykk.toLowerCase() === uttrykk.toLowerCase()) && <p className="advarsel liten-tekst">Et felles søk med samme uttrykk finnes allerede. Vurder å abonnere på det under Felles overvåking.</p>}

          {feil && <p className="advarsel">{feil}</p>}
          <div className="ov-knapper">
            <button className="knapp" disabled={lagrer || !navn.trim() || !!tolket.feil} onClick={lagre}>{lagrer ? 'Lagrer …' : sok ? 'Lagre endringene' : 'Lagre søket'}</button>
            <button className="knapp knapp--stille" onClick={() => ferdig()}>Avbryt</button>
          </div>
          {!sok && <p className="dempet liten-tekst">Treffene som finnes nå, regnes som sett. Etter at søket er lagret, vises bare nye treff som nye.</p>}
        </div>
        <Forhandsvisning uttrykk={uttrykk} filter={filter} gyldig={!tolket.feil} katNavn={katNavn} />
      </div>
    </div>
  );
}

function Forhandsvisning({ uttrykk, filter, gyldig }: { uttrykk: string; filter: Filter; gyldig: boolean; katNavn: (id: string) => string }) {
  const [d, setD] = useState<{ antall: number; siste90: number; perKilde: Record<string, number>; treff: Treff[]; feil?: string } | null>(null);
  const [laster, setLaster] = useState(false);
  const nokkel = JSON.stringify({ uttrykk, filter });
  useEffect(() => {
    if (!gyldig) { setD(null); return; }
    const harFilter = Object.values(filter).some((v) => Array.isArray(v) && v.length);
    if (!uttrykk.trim() && !harFilter) { setD(null); return; }
    setLaster(true);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch('/api/pa/overvaking/sok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: nokkel, signal: ctl.signal })
        .then((r) => r.json()).then((j) => { setD(j); setLaster(false); }).catch(() => {});
    }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [nokkel, gyldig]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ov-forhand">
      <h3 className="ov-h3">Forhåndsvisning</h3>
      {!d && !laster ? <p className="tomt">Skriv inn søkeord for å se treffene som finnes nå.</p> : laster && !d ? <p className="laster"><span className="spinner" /> Søker …</p> : d?.feil ? <p className="advarsel">{d.feil}</p> : d && (
        <>
          <p className="ov-forhand-tall"><strong>{d.antall}</strong> treff · {d.siste90} siste 90 dager · {KILDER.map((k) => `${k.navn} ${d.perKilde[k.id] || 0}`).join(' · ')}{laster && <span className="spinner" />}</p>
          {d.antall > 300 && <p className="advarsel liten-tekst">Mange treff. Vurder flere ord, en frase eller en avgrensning, så blir overvåkingen mer presis.</p>}
          <ul className="ov-treffliste">{d.treff.slice(0, 20).map((x) => <TreffRad key={x.dok.id} x={{ ...x, kilder: x.kilder.map((k) => ({ ...k, navn: 'Utløst av' })) }} merkLest={false} />)}</ul>
          <p className="dempet liten-tekst">{KILDER.map((k) => `${k.navn}: ${k.felt.charAt(0).toLowerCase()}${k.felt.slice(1)}`).join('. ')}. Fulltekst i dokumentene overvåkes ikke.</p>
        </>
      )}
    </div>
  );
}
