'use client';
// WA Public Affairs: makroøkonomiske nøkkeltall. Inflasjon (KPI og KPI-JAE), styringsrenten, BNP Fastlands-Norge,
// arbeidsledighet og sysselsetting fra SSB, styringsrenten og kronekursen fra Norges Bank. Hver graf har sitt eget
// periodevalg.
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { Seksjon, Segment, Stat } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';

type Punkt = { t: string; v: number };
interface Serie { navn: string; enhet: string; serie?: Punkt[]; serier?: Record<string, Punkt[]>; tabell?: string; valgt?: Record<string, string> }
interface OkonomiFil { oppdatert: string | null; serier: Record<string, Serie> }

type Periode = '2' | '5' | '10' | 'alle';
const PERIODER: { id: Periode; navn: string }[] = [{ id: '2', navn: 'Siste 2 år' }, { id: '5', navn: 'Siste 5 år' }, { id: '10', navn: 'Siste 10 år' }, { id: 'alle', navn: 'Alt' }];
const fraAar = (p: Periode) => (p === 'alle' ? '0000' : String(new Date().getFullYear() - Number(p)));

const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const tidTekst = (t: string) => {
  const m = /^(\d{4})-(\d\d)/.exec(t); if (m && !t.includes('Q')) return `${MND[Number(m[2]) - 1]} ${m[1].slice(2)}`;
  const q = /^(\d{4})-Q(\d)$/.exec(t); if (q) return `${q[2]}. kv. ${q[1].slice(2)}`;
  return t;
};
const tidLang = (t: string) => {
  const m = /^(\d{4})-(\d\d)$/.exec(t); if (m) return `${['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'][Number(m[2]) - 1]} ${m[1]}`;
  const q = /^(\d{4})-Q(\d)$/.exec(t); if (q) return `${q[2]}. kvartal ${q[1]}`;
  return t;
};
const fmt = (v?: number, d = 1) => (v == null ? '–' : v.toLocaleString('nb-NO', { minimumFractionDigits: d, maximumFractionDigits: d }));

/** Linjegraf over én eller flere serier med felles tidsakse og eget periodevalg. */
function TidsGraf({ id, tittel, undertittel, kilde, linjer, enhet, stolpe, standard = '5' }: {
  id: string; tittel: string; undertittel?: string; kilde: string; enhet?: string; stolpe?: boolean; standard?: Periode;
  linjer: { navn: string; farge: string; serie: Punkt[] }[];
}) {
  const [periode, setPeriode] = useState<Periode>(standard);
  const spec: GrafSpec = useMemo(() => {
    const fra = fraAar(periode);
    const tider = [...new Set(linjer.flatMap((l) => l.serie.map((x) => x.t)))].filter((t) => t >= fra).sort();
    return {
      id: `${id}-${periode}`, tittel, undertittel, kilde, form: stolpe ? 'stolpe' : 'linje', enhet, skraEtiketter: tider.length > 14,
      kategorier: tider.map(tidTekst),
      serier: linjer.map((l) => {
        const m = new Map(l.serie.map((x) => [x.t, x.v]));
        return { navn: l.navn, farge: l.farge, data: tider.map((t) => m.get(t) ?? 0), ...(stolpe ? { fargerPerPunkt: tider.map((t) => ((m.get(t) ?? 0) < 0 ? '#C8102E' : l.farge)) } : {}) };
      }),
    };
  }, [id, tittel, undertittel, kilde, linjer, enhet, stolpe, periode]);
  if (!linjer.some((l) => l.serie.length)) return null;
  return (
    <div>
      <div className="graf-periode"><Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={PERIODER} /></div>
      <Graf spec={spec} hoyde={340} />
    </div>
  );
}

export function Okonomi() {
  const [d, setD] = useState<OkonomiFil | null>(null);
  useEffect(() => { fetch(api('okonomi')).then((x) => x.json()).then(setD).catch(() => setD({ oppdatert: null, serier: {} })); }, []);
  if (!d) return <div className="laster"><span className="spinner" /> Laster nøkkeltall …</div>;
  const s = d.serier;
  const siste = (id: string) => s[id]?.serie?.at(-1);
  const forrige = (id: string) => s[id]?.serie?.at(-2);
  const endr = (id: string) => { const a = siste(id), b = forrige(id); return a && b ? a.v - b.v : undefined; };
  const pil = (x?: number) => (x == null ? '' : x > 0 ? `opp ${fmt(x)}` : x < 0 ? `ned ${fmt(-x)}` : 'uendret');
  if (!Object.keys(s).length) {
    return <div className="infoboks"><h3>Nøkkeltallene hentes</h3><p className="dempet">Tallene fra SSB og Norges Bank hentes ved neste dataoppdatering og vises her så snart de er på plass.</p></div>;
  }
  const kilde = (ids: string[]) => `Kilde: ${[...new Set(ids.map((i) => s[i]?.tabell).filter(Boolean))].join(', ')}. Bearbeidet av Wergeland Apenes.`;
  const kurs = s.kronekurs?.serier || {};
  return (
    <>
      <div className="stats kompakt">
        {siste('kpi') && <Stat tall={`${fmt(siste('kpi')!.v)} %`} etikett="prisvekst (KPI)" hint={`${tidLang(siste('kpi')!.t)}, ${pil(endr('kpi'))} fra måneden før`} />}
        {siste('kpiJae') && <Stat tall={`${fmt(siste('kpiJae')!.v)} %`} etikett="kjerneinflasjon (KPI-JAE)" hint={`${tidLang(siste('kpiJae')!.t)}, ${pil(endr('kpiJae'))}`} />}
        {siste('styringsrente') && <Stat tall={`${fmt(siste('styringsrente')!.v, 2)} %`} etikett="styringsrenten" hint={`Norges Bank, ${tidLang(siste('styringsrente')!.t)}`} />}
        {siste('bnp') && <Stat tall={`${siste('bnp')!.v > 0 ? '+' : ''}${fmt(siste('bnp')!.v)} %`} etikett="BNP Fastlands-Norge" hint={`${tidLang(siste('bnp')!.t)}, fra kvartalet før`} />}
        {siste('ledighet') && <Stat tall={`${fmt(siste('ledighet')!.v)} %`} etikett="arbeidsledighet (AKU)" hint={`${tidLang(siste('ledighet')!.t)}, ${pil(endr('ledighet'))}`} />}
        {siste('sysselsatte') && <Stat tall={`${fmt(siste('sysselsatte')!.v)} %`} etikett="sysselsatte" hint={`av befolkningen 15-74 år, ${tidLang(siste('sysselsatte')!.t)}`} />}
      </div>

      <Seksjon tittel="Prisvekst og rente">
        <p className="dempet">Norges Banks inflasjonsmål er 2 prosent. KPI-JAE er konsumprisindeksen justert for avgiftsendringer og uten energivarer, og er det tallet sentralbanken legger mest vekt på.</p>
        <div className="rutenett-2">
          <TidsGraf id="ok-inflasjon" tittel="Inflasjon" undertittel="Tolvmånedersvekst, prosent" kilde={kilde(['kpi', 'kpiJae'])} enhet="%"
            linjer={[{ navn: 'KPI', farge: '#C8102E', serie: s.kpi?.serie || [] }, { navn: 'KPI-JAE', farge: '#0A2240', serie: s.kpiJae?.serie || [] }]} />
          <TidsGraf id="ok-rente" tittel="Styringsrenten" undertittel="Prosent, ved utgangen av måneden" kilde={kilde(['styringsrente'])} enhet="%" standard="10"
            linjer={[{ navn: 'Styringsrenten', farge: '#3D99C7', serie: s.styringsrente?.serie || [] }]} />
        </div>
        <p className="dempet liten-tekst">Norges Banks rentebane (prognosen for styringsrenten) publiseres i Pengepolitisk rapport og ligger ikke i bankens åpne data. Se <a href="https://www.norges-bank.no/tema/pengepolitikk/" target="_blank" rel="noreferrer">norges-bank.no</a>.</p>
      </Seksjon>

      <Seksjon tittel="Vekst og arbeidsmarked">
        <div className="rutenett-2">
          <TidsGraf id="ok-bnp" tittel="BNP Fastlands-Norge" undertittel="Volumvekst fra kvartalet før, sesongjustert, prosent" kilde={kilde(['bnp'])} enhet="%" stolpe
            linjer={[{ navn: 'BNP Fastlands-Norge', farge: '#3D99C7', serie: s.bnp?.serie || [] }]} />
          <TidsGraf id="ok-ledighet" tittel="Arbeidsledighet" undertittel="Prosent av arbeidsstyrken, AKU, sesongjustert" kilde={kilde(["ledighet"])} enhet="%"
            linjer={[{ navn: 'Arbeidsledige (% av arbeidsstyrken)', farge: '#C8102E', serie: s.ledighet?.serie || [] }]} />
        </div>
        <TidsGraf id="ok-sysselsatte" tittel="Sysselsatte" undertittel="Prosent av befolkningen 15-74 år, AKU, sesongjustert" kilde={kilde(['sysselsatte'])} enhet="%"
          linjer={[{ navn: 'Sysselsatte', farge: '#0A2240', serie: s.sysselsatte?.serie || [] }]} />
      </Seksjon>

      {Object.keys(kurs).length > 0 && (
        <Seksjon tittel="Kronekursen">
          <TidsGraf id="ok-kurs" tittel="Kronekursen" undertittel="Kroner per euro og per dollar, månedssnitt" kilde={kilde(['kronekurs'])}
            linjer={[{ navn: 'EUR', farge: '#0A2240', serie: kurs.EUR || [] }, { navn: 'USD', farge: '#3D99C7', serie: kurs.USD || [] }]} />
        </Seksjon>
      )}
      {d.oppdatert && <p className="dempet liten-tekst">Hentes ved hver dataoppdatering fra SSB (PxWebApi) og Norges Bank. Sist oppdatert {new Date(d.oppdatert).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>}
    </>
  );
}
