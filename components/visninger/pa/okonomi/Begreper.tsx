'use client';
// Begreper og kompetanse: temaene som trengs for å forstå norsk økonomisk politikk, hver med forklaring, hvordan det
// virker, hvorfor det er relevant, en graf fra dashbordets egne data og lenker til offisielle kilder. Kortere begreper
// som brukes i grafene står i en ordliste nederst.
import { useEffect, useMemo, useState } from 'react';
import { Seksjon } from '../../../felles';
import { BEGREPER, type BegrepTema } from './begreper';
import { useNokkel, useOkonomi, useBudsjettposter, useSkatt, TidsGraf, FARGER, type Punkt } from './felles';
import { total, verdi } from './budsjettdata';

export function Begreper() {
  const [apen, setApen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const vis = (id: string) => { setApen(id); setTimeout(() => document.getElementById(`begrep-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); };
    try { const id = sessionStorage.getItem('begrep'); if (id) { sessionStorage.removeItem('begrep'); vis(id); } } catch { /* */ }
    const lytt = (e: Event) => vis((e as CustomEvent).detail);
    window.addEventListener('vis-begrep', lytt);
    return () => window.removeEventListener('vis-begrep', lytt);
  }, []);
  const ql = q.toLowerCase();
  const passer = (b: BegrepTema) => !ql || `${b.navn} ${b.kort} ${b.forklaring || ''}`.toLowerCase().includes(ql);
  const temaer = BEGREPER.filter((b) => b.tema && passer(b));
  const ord = BEGREPER.filter((b) => !b.tema && passer(b)).sort((a, b) => a.navn.localeCompare(b.navn));
  return (
    <>
      <input className="sokefelt okonomi-sok" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk i begreper, for eksempel «handlingsregelen» eller «grunnrente»" aria-label="Søk i begreper" />
      <div className="begrep-temaer">
        {temaer.map((b) => (
          <article key={b.id} id={`begrep-${b.id}`} className={`begrep-tema${apen === b.id ? ' apen' : ''}`}>
            <button className="begrep-tema-hode" onClick={() => setApen(apen === b.id ? null : b.id)} aria-expanded={apen === b.id}>
              <h3>{b.navn}</h3>
              <span>{b.kort}</span>
            </button>
            {apen === b.id && (
              <div className="begrep-tema-innhold">
                {b.forklaring && <><h4>Hva det er</h4><p>{b.forklaring}</p></>}
                {b.hvordan && <><h4>Hvordan det virker</h4><p>{b.hvordan}</p></>}
                {b.relevans && <><h4>Hvorfor det er relevant</h4><p>{b.relevans}</p></>}
                {b.graf ? <BegrepGraf id={b.graf} /> : <p className="dempet liten-tekst">Tallene for dette temaet finnes ikke som åpne data, så det er ingen graf.</p>}
                {b.lenker?.length ? <p className="liten-tekst">Offisielle kilder: {b.lenker.map((l, i) => <span key={l.url}>{i ? ' · ' : ''}<a href={l.url} target={l.url.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{l.navn}</a></span>)}</p> : null}
              </div>
            )}
          </article>
        ))}
      </div>
      <Seksjon tittel="Ordliste">
        <dl className="ordliste">
          {ord.map((b) => <div key={b.id} id={`begrep-${b.id}`} className={apen === b.id ? 'markert' : ''}><dt>{b.navn}</dt><dd>{b.kort}{b.lenker?.length ? <> <a href={b.lenker[0].url} target="_blank" rel="noreferrer">{b.lenker[0].navn}</a></> : null}</dd></div>)}
        </dl>
      </Seksjon>
    </>
  );
}

/** Eksempelgraf for et tema, laget av dashbordets egne data. */
function BegrepGraf({ id }: { id: string }) {
  const n = useNokkel(); const ok = useOkonomi(); const f = useBudsjettposter(); const sk = useSkatt();
  const g = useMemo(() => {
    const S = (t: string, k: string) => n?.serier?.[t]?.serier?.[k] || [];
    const mrdS = (s: Punkt[]) => s.map((p) => ({ t: p.t, v: Math.round(p.v / 100) / 10 }));
    const kildeN = (t: string) => `${n?.serier?.[t]?.tabell || 'SSB'}. Bearbeidet av Wergeland Apenes.`;
    const budAar = f?.poster ? [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort() : [];
    switch (id) {
      case 'petroleum': return { tittel: 'Statens inntekter fra petroleumsvirksomheten', u: 'Milliarder kroner', k: kildeN('offentlig'), l: [{ navn: 'Skatt på utvinning', serie: mrdS(S('offentlig', 'petroleumsskatt')) }, { navn: 'Uttak fra SDØE', serie: mrdS(S('offentlig', 'sdoe')) }], stolpe: true };
      case 'offutgifter': return { tittel: 'Offentlig forvaltning: inntekter og utgifter', u: 'Milliarder kroner', k: kildeN('offentlig'), l: [{ navn: 'Inntekter', serie: mrdS(S('offentlig', 'inntekter')) }, { navn: 'Utgifter', serie: mrdS(S('offentlig', 'utgifter')) }] };
      case 'rente': return { tittel: 'Styringsrenten og prisveksten', u: 'Prosent', k: 'Norges Bank og SSB. Bearbeidet av Wergeland Apenes.', l: [{ navn: 'Styringsrenten', serie: ok?.serier?.styringsrente?.serie || [] }, { navn: 'KPI, tolvmånedersvekst', serie: ok?.serier?.kpi?.serie || [] }] };
      case 'budsjettversjoner': return f?.poster ? { tittel: 'Sammenlignbare utgifter: saldert budsjett og regnskap', u: 'Milliarder kroner', k: `${f.kilde} Bearbeidet av Wergeland Apenes.`, stolpe: true,
        l: (['saldert', 'regnskap'] as const).map((v) => ({ navn: v === 'saldert' ? 'Saldert budsjett' : 'Regnskap', serie: budAar.map((a) => ({ t: a, v: total(f, a, v) })).filter((x) => x.v != null).map((x) => ({ t: x.t, v: Math.round(x.v! / 1e5) / 10 })) })) } : null;
      case 'vedtak': return f?.props ? { tittel: 'Antall bevilgningsvedtak per budsjettår', u: 'Antall proposisjoner og innstillinger som endret budsjettet', k: `${f.kilde}`, stolpe: true,
        l: [{ navn: 'Vedtak', serie: Object.entries(f.props).map(([a, v]) => ({ t: a, v: v.filter((x) => /Prop|Innst/.test(x.t)).length })) }] } : null;
      case 'reallonn': return { tittel: 'Lønnsvekst og reallønnsvekst', u: 'Prosent', k: kildeN('reallonn'), stolpe: true, l: [{ navn: 'Årslønn', serie: S('reallonn', 'lonn') }, { navn: 'Reallønn', serie: S('reallonn', 'reallonn') }] };
      case 'sykefravaer': return { tittel: 'Sykefravær', u: 'Prosent av avtalte dagsverk', k: kildeN('sykefravaer'), l: [{ navn: 'Sykefravær', serie: S('sykefravaer', 'sykefravaer') }] };
      case 'selskapsskatt': return sk?.aar ? { tittel: 'Selskapsskatten', u: 'Prosent', k: 'Stortingets skattevedtak, Lovdata.', stolpe: true, l: [{ navn: 'Selskapsskatt', serie: Object.entries(sk.aar).filter(([, y]) => typeof y.skatt?.selskap === 'number').map(([a, y]) => ({ t: a, v: y.skatt!.selskap as number })) }] } : null;
      case 'rammetilskudd': return f?.poster ? { tittel: 'Innbyggertilskudd til kommunene (kap. 571 post 60)', u: 'Milliarder kroner, saldert budsjett', k: `${f.kilde}`, stolpe: true,
        l: [{ navn: 'Saldert', serie: budAar.map((a) => ({ t: a, v: f.poster['057160'] ? verdi(f.poster['057160'], a, 'saldert') : null })).filter((x) => x.v != null).map((x) => ({ t: x.t, v: Math.round(x.v! / 1e5) / 10 })) }] } : null;
      case 'naeringsformaal': return f?.poster ? { tittel: 'Programområde 17 Nærings- og fiskeriformål', u: 'Milliarder kroner, saldert budsjett', k: `${f.kilde}`, stolpe: true,
        l: [{ navn: 'Saldert', serie: budAar.map((a) => { let s = 0; let fant = false; for (const [pid, p] of Object.entries(f.poster)) if (p.omr === '17' && !p.x && Number(pid.slice(0, 4)) < 3000) { const v = verdi(p, a, 'saldert'); if (v != null) { s += v; fant = true; } } return fant ? { t: a, v: Math.round(s / 1e5) / 10 } : null; }).filter((x): x is Punkt => !!x) }] } : null;
      case 'forsorger': return { tittel: 'Framskrevet forsørgerbrøk for eldre', u: 'Eldre per 100 i yrkesaktiv alder (SSBs hovedalternativ)', k: kildeN('forsorger'), l: [{ navn: 'Eldre', serie: S('forsorger', 'eldre').map((p) => ({ t: p.t, v: Math.round(p.v * 1000) / 10 })) }] };
      case 'produktivitet': return { tittel: 'Arbeidsproduktivitet', u: 'Prosent endring i produksjon per timeverk', k: kildeN('produktivitet'), stolpe: true, l: [{ navn: 'Fastlands-Norge', serie: S('produktivitet', 'fastland') }] };
      default: return null;
    }
  }, [id, n, ok, f, sk]);
  if (!g) return <p className="dempet liten-tekst">Grafen lastes når dataene er hentet.</p>;
  return <TidsGraf id={`pa-begrep-${id}`} tittel={g.tittel} undertittel={g.u} kilde={g.k} stolpe={g.stolpe} standard="alle" linjer={g.l.map((l, i) => ({ ...l, farge: FARGER[i] }))} uten hoyde={300} />;
}
