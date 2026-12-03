'use client';
// WA Public Affairs: alle departementene som kort, og en egen side per departement med politisk ledelse
// (statsråd og statssekretærer), budsjettet fra Gul bok, det departementet publiserer, spørsmålene til
// statsråden, sakene på området og omtalen i mediene.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, ElementListe, Stat, Segment, useUnderside } from '../../felles';
import { Graf } from '../../Graf';
import { NyhetRad, useNyheter } from '../Nyheter';
import { api } from '@/lib/sektor';
import type { GrafSpec } from '@/lib/graf';
import type { HodPerson } from '@/lib/types';
import { partiFarge, partiKort } from '@/lib/parti';
import { mndNavn, mndNokkel, maneder } from '@/lib/analyse';
import pa from '@/config/pa/etater.json';
import paData from '@/data/pa/etater.json';

interface Dep { navn: string; type?: string; rolle?: string; url?: string; orgnr?: string; rss?: number | null }
interface DepTall { leder?: string; ansatte?: number; hjemmeside?: string; logo?: string }
interface Budsjett { aar: number; navn: string; departementer: { navn: string; utgifter: number; inntekter: number; utgifterUtenLan: number; kapitler: { nr: number; navn: string; kat: string; b: number; poster: { nr: number; navn: string; b: number }[] }[] }[] }
const DEPER = pa.etater as Dep[];
const TALL = paData as Record<string, DepTall>;
// Departementets kategori i dashbordet (komitéområdet sakene og spørsmålene får)
const DEP_KAT: Record<number, string[]> = { 165: ['arbeid'], 298: ['familie'], 750: ['energi'], 216: ['okonomi'], 380: ['utenriks'], 421: ['helse'], 463: ['justis'], 668: ['energi'], 504: ['kommunal'], 545: ['familie'], 586: ['utdanning'], 627: ['naering'], 709: ['naering'], 791: ['samferdsel'], 833: ['utenriks'], 875: ['politikk'] };

const kort = (navn: string) => /\(([^)]+)\)/.exec(navn)?.[1] || navn;
const rent = (navn: string) => navn.replace(/\s*\(.*\)\s*/, '').trim();
const mrd = (mill: number) => `${(mill / 1000).toLocaleString('nb-NO', { maximumFractionDigits: mill >= 100000 ? 0 : 1 })} mrd. kr`;
const lenke = (u?: string) => (u ? (u.startsWith('http') ? u : `https://${u}`) : undefined);

function useBudsjett() {
  const [b, setB] = useState<Budsjett | null>(null);
  useEffect(() => { fetch(api('budsjett')).then((r) => r.json()).then((j) => setB(j.budsjetter?.[0] || null)).catch(() => {}); }, []);
  return b;
}

export function Departementer() {
  const { data, filtrert } = useData();
  const [valgt, setValgt] = useUnderside();
  const budsjett = useBudsjett();
  const ledelse = (d: Dep) => (data.hod?.personer || []).filter((p) => (p.departement || '').startsWith(rent(d.navn)));
  const dep = DEPER.find((d) => kort(d.navn).toLowerCase() === valgt.toLowerCase());
  if (dep) return <Departement dep={dep} lukk={() => setValgt('')} budsjett={budsjett} />;

  return (
    <>
      <div className="dep-rutenett">
        {DEPER.map((d) => {
          const t = TALL[d.orgnr || ''] || {};
          const sr = ledelse(d).filter((p) => p.statsraad);
          const b = budsjett?.departementer.find((x) => x.navn === rent(d.navn));
          const pub = d.rss ? filtrert.filter((e) => e.type === 'regjering' && e.dep === d.rss).length : 0;
          return (
            <button key={d.navn} className="dep-kort" onClick={() => setValgt(kort(d.navn).toLowerCase())}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={t.logo || '/logo/riksvapen.png'} alt="" width={40} height={44} className="dep-logo" />
              <span className="dep-tekst">
                <strong>{rent(d.navn)}</strong>
                <span className="dep-statsrad">{sr.map((p) => <span key={p.navn}>{p.navn} <span className="dempet">({partiKort(p.parti)})</span></span>)}</span>
                <span className="dempet liten-tekst">{[b && `${mrd(b.utgifter)} i 2027`, t.ansatte && `${t.ansatte.toLocaleString('nb-NO')} ansatte`, pub && `${pub} publisert`].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="dempet liten-tekst">Klikk på et departement for å åpne siden. Statsrådene fra Stortingets oversikt over regjeringen, budsjettet fra Gul bok, ansatte fra Enhetsregisteret.</p>
    </>
  );
}

function Person({ p }: { p: HodPerson }) {
  return (
    <div className="dep-person">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.bilde ? <img src={`/ledelse/${p.bilde}`} alt={p.navn} width={72} height={90} /> : <span className="dep-person-tom">{p.navn.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>}
      <div>
        <span className="eyebrow">{p.rolle}</span>
        <strong>{p.url ? <a href={p.url} target="_blank" rel="noreferrer">{p.navn}</a> : p.navn}</strong>
        {p.parti && <span className="dempet liten-tekst"><i className="prikk" style={{ background: partiFarge(p.parti) }} /> {partiKort(p.parti)}</span>}
        {p.fra && <span className="dempet liten-tekst">Fra {p.fra}</span>}
      </div>
    </div>
  );
}

function Departement({ dep, lukk, budsjett }: { dep: Dep; lukk: () => void; budsjett: Budsjett | null }) {
  const c = useData();
  const { data, filtrert } = c;
  const t = TALL[dep.orgnr || ''] || {};
  const navn = rent(dep.navn);
  const ledelse = (data.hod?.personer || []).filter((p) => (p.departement || '').startsWith(navn));
  const statsrader = ledelse.filter((p) => p.statsraad);
  const sekretarer = ledelse.filter((p) => !p.statsraad);
  const titler = statsrader.map((p) => `${p.rolle.toLowerCase()}en`);
  const kat = dep.rss ? DEP_KAT[dep.rss] || [] : [];
  const publisert = useMemo(() => (dep.rss ? filtrert.filter((e) => e.type === 'regjering' && e.dep === dep.rss) : []), [filtrert, dep]);
  const sporsmal = useMemo(() => filtrert.filter((e) => ['skriftlig', 'muntlig', 'interpellasjon'].includes(e.type) && titler.includes((e.til || '').toLowerCase())),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtrert, titler.join()]);
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing') && kat.includes(e.kategori)), [filtrert, kat]);
  const aapne = saker.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet'));
  const { liste: nyheter } = useNyheter();
  const omtale = useMemo(() => {
    const ord = [navn, kort(dep.navn).length > 2 ? kort(dep.navn) : '', ...ledelse.map((p) => p.navn)].filter((x) => x && x !== navn.split(' ')[0]);
    const rx = new RegExp(ord.map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
    return nyheter.filter((n) => rx.test(`${n.t} ${n.i || ''}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nyheter, navn]);
  const [visning, setVisning] = useState<'publisert' | 'sporsmal' | 'saker' | 'medier'>('publisert');
  const b = budsjett?.departementer.find((x) => x.navn === navn);
  const [visKap, setVisKap] = useState<number | null>(null);
  const [alleKap, setAlleKap] = useState(false);

  const aktivitet: GrafSpec = useMemo(() => {
    const mnd = maneder().slice(-18);
    return {
      id: `dep-aktivitet-${kort(dep.navn)}`, tittel: `${navn}: aktivitet per måned`, form: 'stolpe', kilde: 'Stortinget og regjeringen.no',
      kategorier: mnd.map(mndNavn),
      serier: [
        { navn: 'Publisert på regjeringen.no', farge: '#2F86B8', data: mnd.map((m) => publisert.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
        { navn: 'Spørsmål til statsråden', farge: '#E5402A', data: mnd.map((m) => sporsmal.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
      ],
    };
  }, [publisert, sporsmal, dep, navn]);
  const kapGraf: GrafSpec | null = useMemo(() => {
    if (!b) return null;
    const topp = b.kapitler.filter((k) => k.nr < 3000).sort((x, y) => y.b - x.b).slice(0, 15);
    return { id: `dep-budsjett-${kort(dep.navn)}`, tittel: `Største utgiftskapitler i ${budsjett!.navn}`, undertittel: 'Millioner kroner', kilde: 'Gul bok', form: 'liggende', kategorier: topp.map((k) => `${k.nr} ${k.navn}`), serier: [{ navn: 'Bevilgning', farge: '#2F86B8', data: topp.map((k) => Math.round(k.b)) }] };
  }, [b, budsjett, dep]);
  const kap = b?.kapitler.find((k) => k.nr === visKap);

  return (
    <>
      <div className="lokale-filtre">
        <button className="knapp knapp--naken" onClick={lukk}>← Alle departementene</button>
      </div>
      <div className="dep-hode">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={t.logo || '/logo/riksvapen.png'} alt="" width={64} height={70} />
        <div>
          <h2 className="pa-tittel">{navn}</h2>
          {dep.rolle && <p>{dep.rolle}</p>}
          <p className="dempet liten-tekst">{[t.leder && `Departementsråd: ${t.leder}`, t.ansatte && `${t.ansatte.toLocaleString('nb-NO')} ansatte`].filter(Boolean).join(' · ')}{lenke(dep.url) && <> · <a href={lenke(dep.url)} target="_blank" rel="noreferrer">regjeringen.no ↗</a></>}</p>
        </div>
      </div>
      <Seksjon tittel="Politisk ledelse">
        {statsrader.map((sr) => {
          const egne = sekretarer.filter((p) => (p.under ? p.under === sr.navn : statsrader.length === 1 || sr === statsrader[0]) && (p.departement === sr.departement || !p.under));
          return (
            <div key={sr.navn} className="dep-ledelse-gruppe">
              {statsrader.length > 1 && <h4 className="verv-under">{sr.rolle}</h4>}
              <div className="dep-ledelse">
                <Person p={sr} />
                {egne.filter((p) => !p.radgiver).map((p) => <Person key={p.navn} p={p} />)}
                {egne.filter((p) => p.radgiver).map((p) => <Person key={p.navn} p={p} />)}
              </div>
            </div>
          );
        })}
        {!sekretarer.length && <p className="dempet liten-tekst">Statssekretærene er ikke registrert for dette departementet ennå.</p>}
        {data.hod?.sistKontrollert && <p className="dempet liten-tekst">Statsråder, statssekretærer og politiske rådgivere slik regjeringen.no viser dem, kontrollert {new Date(data.hod.sistKontrollert).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>}
      </Seksjon>
      <div className="stats kompakt">
        {b && <Stat tall={mrd(b.utgifter)} etikett={`utgifter i ${budsjett!.navn.replace(/ \(.*\)/, '')}`} hint={b.utgifterUtenLan !== b.utgifter ? `${mrd(b.utgifterUtenLan)} uten lån og fond` : undefined} />}
        <Stat tall={publisert.length} etikett="publisert på regjeringen.no" />
        <Stat tall={sporsmal.length} etikett="spørsmål til statsråden" hint={`${sporsmal.filter((e) => e.type === 'skriftlig' && !e.besvartDato).length} venter på svar`} />
        <Stat tall={aapne.length} etikett="saker til behandling på området" />
        <Stat tall={omtale.length} etikett="omtaler i mediene" hint="siste 45 dager" />
      </div>
      <div className="rutenett-2">
        <Graf spec={aktivitet} />
        {kapGraf ? <Graf spec={kapGraf} /> : <div className="infoboks"><h3>Budsjett</h3><p className="dempet">Ikke eget budsjettområde i Gul bok.</p></div>}
      </div>
      {b && (
        <Seksjon tittel={`Budsjettet kapittel for kapittel (${b.kapitler.length})`} hoyre={<span className="dempet liten-tekst">Klikk på et kapittel for postene</span>}>
          <div className="tabell-rull">
            <table className="pa-tabell">
              <thead><tr><th>Kap.</th><th>Navn</th><th>Programkategori</th><th style={{ textAlign: 'right' }}>Mill. kr</th></tr></thead>
              <tbody>
                {(alleKap ? b.kapitler : [...b.kapitler].sort((x, y) => y.b - x.b).slice(0, 12)).map((k) => (
                  <tr key={k.nr} className="klikkbar" onClick={() => setVisKap(visKap === k.nr ? null : k.nr)}>
                    <td>{k.nr}</td><td>{k.navn}{k.nr >= 3000 && <span className="dempet"> (inntekt)</span>}</td><td className="dempet">{k.kat}</td><td style={{ textAlign: 'right' }}>{k.b.toLocaleString('nb-NO')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {b.kapitler.length > 12 && <button className="knapp knapp-lys vis-flere" onClick={() => setAlleKap(!alleKap)}>{alleKap ? 'Vis de 12 største' : `Vis alle ${b.kapitler.length} kapitlene i nummerrekkefølge`}</button>}
          {kap && (
            <div className="infoboks">
              <h3>Kap. {kap.nr} {kap.navn}</h3>
              <ul className="enkel-liste">{kap.poster.map((p) => <li key={p.nr}>Post {p.nr} {p.navn}: <strong>{p.b.toLocaleString('nb-NO')} mill. kr</strong></li>)}</ul>
            </div>
          )}
        </Seksjon>
      )}
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={visning} sett={setVisning} valg={[
          { id: 'publisert', navn: `Publisert (${publisert.length})` }, { id: 'sporsmal', navn: `Spørsmål til statsråden (${sporsmal.length})` },
          { id: 'saker', navn: `Saker og høringer (${saker.length})` }, { id: 'medier', navn: `I mediene (${omtale.length})` },
        ]} />
      </div>
      {visning === 'publisert' && <ElementListe liste={publisert} tom={dep.rss ? 'Ingenting publisert i perioden.' : 'Departementet har ikke egen nyhetsstrøm på regjeringen.no ennå.'} />}
      {visning === 'sporsmal' && <ElementListe liste={sporsmal} />}
      {visning === 'saker' && <ElementListe liste={saker} />}
      {visning === 'medier' && (omtale.length ? <ul className="elementer">{omtale.slice(0, 60).map((n) => <NyhetRad key={n.url} n={n} />)}</ul> : <p className="tomt">Ingen omtale i de politiske nyhetene de siste ukene.</p>)}
    </>
  );
}
