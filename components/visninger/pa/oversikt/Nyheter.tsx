'use client';
// WA Public Affairs › Nyheter: ren nyhetsstrøm (norsk politikk som standard), der saker om samme hendelse samles.
// Medieanalysen ligger i et sammenleggbart panel.
// Mediene er lagt til på ulike tidspunkter. Uker der ikke alle mediene var med, markeres, og sammenligninger over tid
// bruker bare medier som var med i hele perioden, slik at manglende data ikke ser ut som manglende medieomtale.
import { useMemo, useState } from 'react';
import { useData, Segment } from '../../../felles';
import { Graf } from '../../../Graf';
import { ukeNokkel } from '@/lib/analyse';
import type { GrafSpec } from '@/lib/graf';
import { useNyheter, kildeFarge, type NyhetMedUrl } from '../../Nyheter';
import { useHusk } from '../../../husk';

type Periode = '7' | '30' | '90';
type Omfang = 'norsk' | 'internasjonal' | 'ovrige' | '';
const OMFANG: { id: Omfang; navn: string }[] = [{ id: 'norsk', navn: 'Norsk politikk' }, { id: 'internasjonal', navn: 'Internasjonal politikk' }, { id: 'ovrige', navn: 'Øvrige' }, { id: '', navn: 'Alle' }];
const STOPP = new Set('og i på til av for med som er det den de en et om at fra har vil kan skal ikke blir ble etter mot nå seg sin sine hun han vi ut når må så men også eller enn kunne'.split(' '));
const ord = (t: string) => new Set(t.toLowerCase().replace(/[^a-zæøå0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOPP.has(w)));
/** Samler artikler om samme hendelse: minst halvparten av de viktige ordene felles og publisert innen 48 timer. */
function grupperSaker(liste: NyhetMedUrl[]) {
  const ut: { n: NyhetMedUrl; andre: NyhetMedUrl[]; o: Set<string> }[] = [];
  for (const n of liste) {
    const o = ord(n.t);
    const g = o.size >= 3 && ut.find((x) => Math.abs(Date.parse(x.n.d) - Date.parse(n.d)) < 48 * 36e5 && x.n.k !== n.k && !x.andre.some((a) => a.k === n.k)
      && [...o].filter((w) => x.o.has(w)).length / Math.min(o.size, x.o.size) >= 0.5);
    if (g) g.andre.push(n); else ut.push({ n, andre: [], o });
  }
  return ut;
}
const GRUPPER = ['Riksmedier', 'Næringsliv', 'Politiske fagmedier', 'Regionaviser'];
const KILDE = 'Kilde: Riksmedier, næringslivsaviser, politiske fagmedier og regionaviser (åpne metadata). Politikkområder satt med nøkkelord. Bearbeidet av Wergeland Apenes.';

const tid = (iso: string) => {
  const d = new Date(iso); const idag = new Date();
  const sammeDag = d.toDateString() === idag.toDateString();
  return sammeDag ? `i dag kl. ${d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' })}`
    : d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'Europe/Oslo' }) + ` kl. ${d.toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' })}`;
};
/** Mandag i ISO-uken, for å vite når en uke starter og slutter. */
const ukeStart = (iso: string) => { const d = new Date(iso.slice(0, 10) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const plussDager = (dag: string, n: number) => new Date(Date.parse(dag + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export function PaNyheter() {
  const { data, katNavn, katFarge } = useData();
  const { liste, lastet, feil } = useNyheter();
  const kilder = (data.nyhetskilder || []) as { id: string; navn: string; gruppe?: string; status?: { ok?: boolean; funnet?: number } }[];
  const [gruppe, setGruppe] = useState('');
  const [medier, setMedier] = useHusk<string[]>('oversikt/Nyheter:medier', []);
  const [kat, setKat] = useHusk('oversikt/Nyheter:kat', '');
  const [omfang, setOmfang] = useHusk<Omfang>('oversikt/Nyheter:omfang', 'norsk');
  const [periode, setPeriode] = useHusk<Periode>('oversikt/Nyheter:periode', '30');
  const [sok, setSok] = useHusk('oversikt/Nyheter:sok', '');
  const [antall, setAntall] = useState(15);
  const [tidVis, setTidVis] = useState<'samlet' | 'grupper' | 'valgte'>('samlet');

  const gruppeAv = (id: string) => kilder.find((k) => k.id === id)?.gruppe || '';
  const navnAv = (id: string) => kilder.find((k) => k.id === id)?.navn || id;
  // Første artikkel per medium: fra da har vi data for mediet
  const forst = useMemo(() => {
    const m = new Map<string, string>();
    for (const n of liste) if (!m.has(n.k) || n.d < m.get(n.k)!) m.set(n.k, n.d);
    return m;
  }, [liste]);
  const iMedie = (n: NyhetMedUrl) => (!gruppe || gruppeAv(n.k) === gruppe) && (!medier.length || medier.includes(n.k));
  const fra = new Date(Date.now() - Number(periode) * 864e5).toISOString();
  const q = sok.trim().toLowerCase();
  const utvalg = useMemo(() => liste.filter((n) => n.d >= fra && iMedie(n) && (!omfang || (n.om || 'norsk') === omfang) && (!kat || n.kat === kat) && (!q || `${n.t} ${n.i || ''}`.toLowerCase().includes(q))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liste, fra, gruppe, medier, kat, q, omfang]);
  const saker = useMemo(() => grupperSaker(utvalg), [utvalg]);

  // ---------- Analyse ----------
  const topp = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of utvalg) if (n.kat) m.set(n.kat, (m.get(n.kat) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [utvalg]);
  const medieTopp = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of utvalg) m.set(n.k, (m.get(n.k) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [utvalg]);

  const aktiveKilder = kilder.filter((k) => forst.has(k.id));
  const tidSpec: GrafSpec = useMemo(() => {
    const iUtvalg = liste.filter((n) => iMedie(n) && (!kat || n.kat === kat));
    const uker = [...new Set(liste.map((n) => ukeNokkel(n.d)))].sort();
    const ukeFor = new Map(uker.map((u) => [u, ukeStart(liste.find((n) => ukeNokkel(n.d) === u)!.d)]));
    const naUke = ukeNokkel(new Date().toISOString());
    const etikett = (u: string) => `uke ${Number(u.slice(-2))}${u === naUke ? '*' : ''}`;
    // Et medium er med i en uke når første artikkel kom før uken startet (ellers er uken delvis eller mangler)
    const medI = (k: string, u: string) => (forst.get(k) || '9') <= ukeFor.get(u)!;
    const relevante = aktiveKilder.filter((k) => (!gruppe || k.gruppe === gruppe) && (!medier.length || medier.includes(k.id)));
    const delvis = uker.filter((u) => relevante.some((k) => !medI(k.id, u)));
    const serier = tidVis === 'samlet'
      ? [{ navn: 'Politiske artikler', farge: '#2F86B8', data: uker.map((u) => iUtvalg.filter((n) => ukeNokkel(n.d) === u).length) }]
      : tidVis === 'grupper'
        ? GRUPPER.filter((g) => !gruppe || g === gruppe).map((g, i) => ({ navn: g, farge: ['#2F86B8', '#B4502D', '#2E9E6E', '#8A5AB0'][i], data: uker.map((u) => {
            const ks = relevante.filter((k) => k.gruppe === g);
            if (!ks.some((k) => (forst.get(k.id) || '9') <= plussDager(ukeFor.get(u)!, 6))) return null; // ingen medier i gruppen hadde startet
            return iUtvalg.filter((n) => ukeNokkel(n.d) === u && gruppeAv(n.k) === g).length;
          }) }))
        : relevante.slice(0, 6).map((k) => ({ navn: k.navn, farge: kildeFarge(k.id, kilder), data: uker.map((u) => ((forst.get(k.id) || '9') <= plussDager(ukeFor.get(u)!, 6) ? iUtvalg.filter((n) => ukeNokkel(n.d) === u && n.k === k.id).length : null)) }));
    const forsteFull = uker.find((u) => !delvis.includes(u));
    return {
      id: `pa-nyheter-tid-${tidVis}`, tittel: 'Politisk nyhetsdekning over tid', undertittel: 'Antall politiske artikler per uke', form: 'linje', enhet: 'artikler', datatype: 'medieanalyse',
      kategorier: uker.map(etikett), serier, kilde: KILDE,
      omrader: delvis.length ? [{ fra: etikett(delvis[0]), til: etikett(delvis[delvis.length - 1]), tekst: 'Færre medier med', farge: 'rgba(180,80,45,0.08)' }] : undefined,
      merknad: `${delvis.length ? `Skyggelagt: uker der ikke alle valgte medier var med ennå (${forsteFull ? `full dekning fra ${etikett(forsteFull).replace('*', '')}` : 'ingen uke har full dekning ennå'}). Økningen i disse ukene skyldes i hovedsak at flere medier er lagt til. ` : ''}* Inneværende uke er ikke ferdig.`,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liste, gruppe, medier, kat, tidVis, forst]);

  // Økende oppmerksomhet: siste periode mot perioden før, bare med medier som var med i begge
  const okning = useMemo(() => {
    // Sammenlign valgt periode med perioden før. Har ikke mediene vært med lenge nok, brukes 7 dager.
    const lengeNok = (d: number) => aktiveKilder.some((k) => (forst.get(k.id) || '9') <= new Date(Date.now() - 2 * d * 864e5).toISOString());
    const n = lengeNok(Number(periode)) ? Number(periode) : 7;
    const start = new Date(Date.now() - 2 * n * 864e5).toISOString();
    const midt = new Date(Date.now() - n * 864e5).toISOString();
    const med = aktiveKilder.filter((k) => (forst.get(k.id) || '9') <= start && (!gruppe || k.gruppe === gruppe) && (!medier.length || medier.includes(k.id))).map((k) => k.id);
    if (!med.length) return { n, med, rader: [] as { k: string; na: number; for: number }[] };
    const l = liste.filter((x) => med.includes(x.k) && x.kat && x.d >= start);
    const kats = [...new Set(l.map((x) => x.kat!))];
    const rader = kats.map((k) => ({ k, na: l.filter((x) => x.kat === k && x.d >= midt).length, for: l.filter((x) => x.kat === k && x.d < midt).length }))
      .filter((r) => r.na >= 3 && r.na > r.for).sort((a, b) => (b.na - b.for) - (a.na - a.for)).slice(0, 6);
    return { n, med, rader };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liste, periode, gruppe, medier, forst]);

  if (feil) return <p className="tomt">Kunne ikke laste nyhetene.</p>;
  if (!lastet) return <p className="laster"><span className="spinner" /> Laster nyheter …</p>;
  const synligeKilder = kilder.filter((k) => !gruppe || k.gruppe === gruppe);
  const utenData = kilder.filter((k) => !forst.has(k.id));

  return (
    <div className="pa-nyheter">
      <div className="lokale-filtre">
        <Segment etikett="Omfang" verdi={omfang} sett={setOmfang} valg={OMFANG} />
        <Segment etikett="Mediekategori" verdi={gruppe} sett={(v) => { setGruppe(v); setMedier([]); }} valg={[{ id: '', navn: 'Alle medier' }, ...GRUPPER.map((g) => ({ id: g, navn: g }))]} />
      </div>
      <div className="lokale-filtre pa-nyhet-filtre">
        <input className="sokefelt" type="search" placeholder="Søk i nyhetene" value={sok} onChange={(e) => setSok(e.target.value)} />
        <details className="nedtrekk">
          <summary>Medier{medier.length ? ` (${medier.length})` : ''}</summary>
          <div className="nedtrekk-panel">
            {synligeKilder.map((k) => (
              <label key={k.id} className="bryter">
                <input type="checkbox" checked={medier.includes(k.id)} onChange={(e) => setMedier(e.target.checked ? [...medier, k.id] : medier.filter((x) => x !== k.id))} />
                <i className="prikk" style={{ background: kildeFarge(k.id, kilder) }} /> {k.navn}{!forst.has(k.id) && <span className="dempet"> (ingen artikler)</span>}
              </label>
            ))}
            {medier.length > 0 && <button className="lenkeknapp" onClick={() => setMedier([])}>Nullstill</button>}
          </div>
        </details>
        <label className="velger liten"><span className="eyebrow">Politikkområde</span>
          <select value={kat} onChange={(e) => setKat(e.target.value)}><option value="">Alle</option>{data.taksonomi.kategorier.map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}</select>
        </label>
        <Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={[{ id: '7', navn: '7 dager' }, { id: '30', navn: '30 dager' }, { id: '90', navn: '90 dager' }]} />
      </div>
      <div className="pa-nyheter-grid">
        <section className="pa-nyheter-strom">
          <h2 className="pa-del-tittel">Nyheter <span className="dempet">({saker.length} saker{saker.length !== utvalg.length ? `, ${utvalg.length} artikler` : ''})</span></h2>
          {saker.length === 0 && <p className="tomt">Ingen artikler i utvalget.</p>}
          <ul className="pa-nyhetsliste">
            {saker.slice(0, antall).map(({ n, andre }, i) => (
              <li key={n.url} className={i === 0 ? 'pa-nyhet-topp' : undefined} style={{ ['--kf' as string]: kildeFarge(n.k, kilder) }}>
                <span className="pa-nyhet-meta"><i className="prikk" style={{ background: kildeFarge(n.k, kilder) }} /><b>{navnAv(n.k)}</b> <time>{tid(n.d)}</time>
                  {n.kat && <button type="button" className="pa-nyhet-kat" onClick={() => setKat(kat === n.kat ? '' : n.kat!)} title="Filtrer på politikkområdet"><i className="prikk" style={{ background: katFarge(n.kat) }} />{katNavn(n.kat)}</button>}
                  {andre.length > 0 && <span className="pa-nyhet-antall" title="Antall medier som omtaler saken">{andre.length + 1} medier</span>}
                </span>
                <a className="pa-nyhet-tittel" href={n.url} target="_blank" rel="noreferrer">{n.t}{n.p && <span className="pluss" title="Krever abonnement"> +</span>}</a>
                {n.i && <p className="pa-nyhet-ingress">{n.i}</p>}
                {andre.length > 0 && <span className="pa-nyhet-andre dempet liten-tekst">Også omtalt i {andre.map((x, j) => <span key={x.url}>{j ? ', ' : ''}<a href={x.url} target="_blank" rel="noreferrer" title={x.t}>{navnAv(x.k)}</a></span>)}</span>}
              </li>
            ))}
          </ul>
          {antall < saker.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 50)}>Vis flere ({saker.length - antall} til)</button>}
        </section>
        <aside className="pa-nyheter-side">
          <section className="pa-kort">
            <h3 className="pa-kort-tittel">Mest omtalt</h3>
            <p className="dempet liten-tekst">Artikler siste {periode} dager i utvalget. Klikk for å filtrere.</p>
            {topp.length === 0 ? <p className="tomt">Ingen artikler med politikkområde.</p> : (
              <ul className="pa-toppliste">
                {topp.map(([id, n]) => (
                  <li key={id}>
                    <button type="button" className={kat === id ? 'valgt' : undefined} onClick={() => setKat(kat === id ? '' : id)}>
                      <span className="pa-toppliste-navn"><i className="prikk" style={{ background: katFarge(id) }} />{katNavn(id)}</span>
                      <span className="pa-toppliste-tall">{n}</span>
                      <span className="pa-toppliste-stolpe"><i style={{ width: `${(n / topp[0][1]) * 100}%`, background: katFarge(id) }} /></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="pa-kort">
            <h3 className="pa-kort-tittel">Økende oppmerksomhet</h3>
            <p className="dempet liten-tekst">Siste {okning.n} dager mot de {okning.n} dagene før. Bare medier som var med i begge periodene ({okning.med.length} av {aktiveKilder.length}).</p>
            {okning.med.length === 0 ? <p className="tomt">For kort datagrunnlag ennå. De fleste mediene ble lagt til i november og desember 2026.</p>
              : okning.rader.length === 0 ? <p className="tomt">Ingen politikkområder med tydelig økning (minst 3 artikler).</p> : (
              <ul className="pa-okning">
                {okning.rader.map((r) => (
                  <li key={r.k}><button type="button" onClick={() => setKat(kat === r.k ? '' : r.k)}><i className="prikk" style={{ background: katFarge(r.k) }} /><span>{katNavn(r.k)}</span>
                    <b className="pa-okning-tall">+{r.na - r.for}</b><span className="dempet liten-tekst">{r.for} → {r.na}</span></button></li>
                ))}
              </ul>
            )}
          </section>
          <section className="pa-kort">
            <h3 className="pa-kort-tittel">Mest aktive medier</h3>
            <ul className="pa-toppliste pa-toppliste--medier">
              {medieTopp.map(([id, n]) => (
                <li key={id}><span className="pa-toppliste-navn"><i className="prikk" style={{ background: kildeFarge(id, kilder) }} />{navnAv(id)}</span><span className="pa-toppliste-tall">{n}</span>
                  <span className="pa-toppliste-stolpe"><i style={{ width: `${(n / medieTopp[0][1]) * 100}%`, background: kildeFarge(id, kilder) }} /></span></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
      <details className="pa-analysepanel">
        <summary>Medieanalyse over tid</summary>
        <div className="pa-medieanalyse pa-medieanalyse--bred">
          <Graf spec={tidSpec} kontroller={
            <Segment etikett="Vis" verdi={tidVis} sett={setTidVis} valg={[{ id: 'samlet', navn: 'Samlet' }, { id: 'grupper', navn: 'Per mediekategori' }, { id: 'valgte', navn: medier.length ? 'Valgte medier' : 'Per medium' }]} />
          } />
          <details className="pa-dekning">
            <summary>Datadekning per medium</summary>
            <ul>
              {aktiveKilder.slice().sort((a, b) => (forst.get(a.id) || '').localeCompare(forst.get(b.id) || '')).map((k) => (
                <li key={k.id}><span>{k.navn}</span><span className="dempet">fra {new Date(forst.get(k.id)!).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' })}</span></li>
              ))}
              {utenData.map((k) => <li key={k.id}><span>{k.navn}</span><span className="dempet">ingen artikler hentet</span></li>)}
            </ul>
            <p className="dempet liten-tekst">Datoen er den første artikkelen vi har fra mediet. Før det mangler data, ikke medieomtale. Titler og ingresser hentes fra artiklenes åpne metadata; + betyr at saken krever abonnement.</p>
          </details>
        </div>
      </details>
    </div>
  );
}
