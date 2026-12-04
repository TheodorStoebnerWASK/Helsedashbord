'use client';
// Sammendrag for Stortinget: operativ inngangsside. Kommende hendelser og vesentlige endringer står foran
// generell statistikk: sammensetning, dagsorden i salen, saker med frist, høringer, nye forslag, siste vedtak,
// utviklingstrekk per politikkområde og nye spørsmål og svar.
import { useMemo } from 'react';
import { useData, Seksjon, Stat, PartiMerke } from '../../../felles';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiKort } from '@/lib/parti';
import { SPORSMAL_TYPER, type Element } from '@/lib/types';
import { datoKort, datoTid } from '@/lib/analyse';
import { dagerTil } from './felles';

const DAG = 864e5;
const nyDato = (e: Element) => e.frister?.sendt || e.dato || '';

export function StortingSammendrag() {
  const { data, filtrert, katNavn, katFarge } = useData();
  const na = new Date().toISOString();
  const iDag = na.slice(0, 10);
  const seter = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of Object.values(data.personer)) if (p.aktiv && !p.vara && p.parti) m[p.parti] = (m[p.parti] || 0) + 1;
    return m;
  }, [data]);
  const regjering = new Set((data.hod?.personer || []).filter((p) => p.statsraad && p.parti).map((p) => (p.parti === 'Ap' ? 'A' : p.parti!)));
  const regSeter = [...regjering].reduce((a, p) => a + (seter[p] || 0), 0);
  const partier = PARTI_REKKEFOLGE.filter((p) => seter[p]);
  const sum = partier.reduce((a, p) => a + seter[p], 0);

  const salen = (data.kalender?.salen || []).filter((x) => x.dato.slice(0, 10) >= iDag && x.tekst !== 'Referat');
  const salenDager = [...new Set(salen.map((x) => x.dato.slice(0, 10)))].sort().slice(0, 3);
  const saker = filtrert.filter((e) => e.type === 'sak');
  const tilBeh = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet');
  const medFrist = tilBeh.filter((e) => (e.frister?.avgivelsesfrist || '') >= iDag).sort((a, b) => a.frister!.avgivelsesfrist!.localeCompare(b.frister!.avgivelsesfrist!));
  const horinger = filtrert.filter((e) => e.type === 'horing');
  const kommende = horinger.map((h) => ({ h, t: [h.frist, ...(h.tider || []).map((x) => x.tid)].filter((x): x is string => !!x && x >= na).sort()[0] })).filter((x) => x.t).sort((a, b) => a.t.localeCompare(b.t));
  const nye = saker.filter((e) => ['Representantforslag', 'Proposisjon', 'Melding'].includes(e.dokType || '') && nyDato(e) >= new Date(Date.now() - 30 * DAG).toISOString().slice(0, 10)).sort((a, b) => nyDato(b).localeCompare(nyDato(a)));
  const sp = filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type));
  const besvart = sp.filter((e) => e.besvartDato).sort((a, b) => b.besvartDato!.localeCompare(a.besvartDato!)).slice(0, 6);
  const nyeSp = [...sp].sort((a, b) => String(b.dato).localeCompare(String(a.dato))).slice(0, 6);
  const venter = sp.filter((e) => e.type === 'skriftlig' && !e.besvartDato).length;

  // Siste vedtak: saker med personlige voteringer, nyeste først
  const vedtak = useMemo(() => {
    const m = new Map<number, { t: string; v: number; f: number; n: number }>();
    for (const v of data.voteringer || []) {
      const x = m.get(v.s) || { t: '', v: 0, f: 0, n: 0 };
      if (String(v.t) > x.t) x.t = String(v.t);
      x.n++; if (v.v === 1) x.v++; if (v.v === 0) x.f++;
      m.set(v.s, x);
    }
    return [...m.entries()].sort((a, b) => b[1].t.localeCompare(a[1].t)).slice(0, 7);
  }, [data]);

  // Utviklingstrekk: aktivitet siste 30 dager mot snittet for de 90 dagene før, per politikkområde
  const trekk = useMemo(() => {
    const t30 = Date.now() - 30 * DAG, t120 = Date.now() - 120 * DAG;
    return data.taksonomi.kategorier.map((k) => {
      const l = filtrert.filter((e) => e.kategori === k.id && e.type !== 'regjering' && e.dato);
      const na30 = l.filter((e) => new Date(e.dato!).getTime() >= t30).length;
      const for90 = l.filter((e) => { const t = new Date(e.dato!).getTime(); return t >= t120 && t < t30; }).length / 3;
      return { k, na30, for90, endring: for90 >= 3 ? na30 / for90 - 1 : null };
    }).filter((x) => x.endring != null && x.na30 >= 8).sort((a, b) => b.endring! - a.endring!);
  }, [data, filtrert]);
  const opp = trekk.filter((x) => x.endring! >= 0.25).slice(0, 4);
  const ned = trekk.filter((x) => x.endring! <= -0.25).slice(-3).reverse();

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={`${regSeter} av ${sum}`} etikett="seter bak regjeringen" hint={[...regjering].map((p) => PARTIER[p]?.navn).join(', ') || 'ukjent'} />
        <Stat tall={tilBeh.length} etikett="saker til behandling" hint={`${medFrist.filter((e) => dagerTil(e.frister?.avgivelsesfrist) <= 14).length} med innstilling innen 14 dager`} />
        <Stat tall={kommende.length} etikett="kommende høringer og frister" />
        <Stat tall={nye.length} etikett="nye forslag og proposisjoner" hint="siste 30 dager" />
        <Stat tall={venter} etikett="skriftlige spørsmål venter på svar" />
      </div>
      <Seksjon tittel="Stortingets sammensetning">
        <div className="st-sammensetning">
          {partier.map((p) => <span key={p} className="partistolpe" style={{ background: partiFarge(p), flex: seter[p] }} title={`${PARTIER[p]?.navn}: ${seter[p]}`}>{seter[p] >= 5 ? `${partiKort(p)} ${seter[p]}` : seter[p]}</span>)}
          <i className="flertall-linje" style={{ left: `${(85 / sum) * 100}%` }} title="85 mandater gir flertall" />
        </div>
        <p className="dempet liten-tekst">{sum} faste representanter. 85 gir flertall (streken). Regjeringen: {[...regjering].map((p) => <span key={p}><PartiMerke parti={p} /> </span>)}{regSeter < 85 ? `mindretallsregjering, trenger ${85 - regSeter} mandater fra andre partier.` : 'flertallsregjering.'} <a href="#stortinget/partier">Partiene</a> · <a href="#malinger/mmandat">Flertall i målingene</a></p>
      </Seksjon>
      <div className="rutenett-2">
        <Seksjon tittel="Kommende i salen">
          {salenDager.length ? salenDager.map((d) => (
            <div key={d} className="salen-dag">
              <h4>{datoKort(d)}</h4>
              <ul className="enkel-liste">{salen.filter((x) => x.dato.slice(0, 10) === d).slice(0, 8).map((x, i) => <li key={i}>{x.sakId ? <a href={`#stortinget/saker/sak-${x.sakId}`}>{x.tekst.length > 160 ? `${x.tekst.slice(0, 157)} …` : x.tekst}</a> : x.tekst}{x.komite ? <span className="dempet"> · {data.komiteNavn[x.komite]}</span> : null}</li>)}</ul>
            </div>
          )) : <p className="tomt">Stortinget har ikke publisert dagsorden for kommende møter ennå.</p>}
        </Seksjon>
        <Seksjon tittel="Saker med frist for innstilling">
          {medFrist.length ? <ul className="kalender">{medFrist.slice(0, 8).map((e) => <li key={e.id}><time className={dagerTil(e.frister?.avgivelsesfrist) <= 7 ? 'haster' : ''}>{datoKort(e.frister?.avgivelsesfrist)}</time><a href={`#stortinget/saker/${e.id}`}>{e.tittel}</a><span className="dempet liten-tekst">{data.komiteNavn[e.komite || '']}</span></li>)}</ul> : <p className="tomt">Ingen saker med kommende frist i utvalget.</p>}
          <p className="dempet liten-tekst"><a href="#stortinget/saker">Alle saker</a></p>
        </Seksjon>
      </div>
      <div className="rutenett-2">
        <Seksjon tittel="Kommende høringer og innspillsfrister">
          {kommende.length ? <ul className="kalender">{kommende.slice(0, 8).map(({ h, t }) => <li key={h.id}><time className={dagerTil(t) <= 7 ? 'haster' : ''}>{h.frist === t ? 'Frist ' : ''}{datoTid(t)}</time><a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a><span className="dempet liten-tekst">{data.komiteNavn[h.komite || '']}</span></li>)}</ul> : <p className="tomt">Ingen kommende høringer i utvalget.</p>}
          <p className="dempet liten-tekst"><a href="#stortinget/horinger">Alle høringer</a></p>
        </Seksjon>
        <Seksjon tittel="Nye representantforslag og proposisjoner">
          {nye.length ? <ul className="kalender">{nye.slice(0, 8).map((e) => <li key={e.id}><time>{datoKort(nyDato(e))}</time><a href={`#stortinget/saker/${e.id}`}>{e.tittel}</a><span className="dempet liten-tekst">{e.dokType}{e.forslagstillere?.length ? `, ${[...new Set(e.forslagstillere.map((x) => partiKort(data.personer[x]?.parti)))].join(', ')}` : ''}</span></li>)}</ul> : <p className="tomt">Ingen nye forslag siste 30 dager i utvalget.</p>}
        </Seksjon>
      </div>
      <div className="rutenett-2">
        <Seksjon tittel="Siste vedtak med votering">
          {vedtak.length ? <ul className="kalender">{vedtak.map(([s, x]) => <li key={s}><time>{datoKort(x.t)}</time><a href={`#stortinget/saker/sak-${s}`}>{data.voteringSaker?.[s]?.tittel}</a><span className="dempet liten-tekst">{x.n} {x.n === 1 ? 'votering' : 'voteringer'}{x.v + x.f ? `: ${x.v} vedtatt, ${x.f} forkastet` : ''}</span></li>)}</ul> : <p className="tomt">Ingen voteringer registrert.</p>}
          <p className="dempet liten-tekst">Bare personlige voteringer. <a href="#stortinget/saker">Siste vedtak og voteringer</a></p>
        </Seksjon>
        <Seksjon tittel="Utviklingstrekk på politikkområdene">
          {opp.length || ned.length ? <ul className="enkel-liste">
            {opp.map((x) => <li key={x.k.id}><i className="prikk" style={{ background: katFarge(x.k.id) }} /> <strong>{katNavn(x.k.id)}</strong>: <span className="opp">mer aktivitet</span>, {x.na30} spørsmål, saker og høringer siste 30 dager mot {Math.round(x.for90)} i snitt før.</li>)}
            {ned.map((x) => <li key={x.k.id}><i className="prikk" style={{ background: katFarge(x.k.id) }} /> <strong>{katNavn(x.k.id)}</strong>: <span className="ned">mindre aktivitet</span>, {x.na30} siste 30 dager mot {Math.round(x.for90)} i snitt før.</li>)}
          </ul> : <p className="tomt">Ingen områder med tydelig endring i aktiviteten siste 30 dager.</p>}
          <p className="dempet liten-tekst">Antall spørsmål, saker og høringer siste 30 dager mot snittet per 30 dager i de 90 dagene før. Viser aktivitet, ikke standpunkter. <a href="#stortinget/analyse">Politisk analyse</a></p>
        </Seksjon>
      </div>
      <div className="rutenett-2">
        <Seksjon tittel="Nye svar fra regjeringen">
          <ul className="kalender">{besvart.map((e) => <li key={e.id}><time>{datoKort(e.besvartDato)}</time><a href={e.url} target="_blank" rel="noreferrer">{e.tittel.length > 170 ? `${e.tittel.slice(0, 167)} …` : e.tittel}</a><span className="dempet liten-tekst">{e.besvartAv || e.til} svarte {e.fra ? data.personer[e.fra]?.navn : ''}</span></li>)}</ul>
        </Seksjon>
        <Seksjon tittel="Nye spørsmål til regjeringen">
          <ul className="kalender">{nyeSp.map((e) => <li key={e.id}><time>{datoKort(e.dato)}</time><a href={e.url} target="_blank" rel="noreferrer">{e.tittel.length > 170 ? `${e.tittel.slice(0, 167)} …` : e.tittel}</a><span className="dempet liten-tekst">{e.fra ? `${data.personer[e.fra]?.navn} (${partiKort(data.personer[e.fra]?.parti)})` : ''} til {e.til}</span></li>)}</ul>
          <p className="dempet liten-tekst"><a href="#stortinget/sporsmal">Alle spørsmål</a></p>
        </Seksjon>
      </div>
    </>
  );
}
