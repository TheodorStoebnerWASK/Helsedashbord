'use client';
// WA Public Affairs › Norsk økonomi › Konjunkturer: prisvekst (KPI og KPI-JAE), styringsrenten, BNP Fastlands-Norge,
// arbeidsledighet, sysselsetting og kronekursen (SSB og Norges Bank). Ett felles periodevalg for alle grafene.
import { Stat, Seksjon } from '../../felles';
import { useOkonomi, TidsGraf, KildeNote, fmt, tidLang, ettAarFor, type Punkt } from './okonomi/felles';
import { PeriodeRamme } from './okonomi/Nokkeltall';

const diff = (a?: Punkt, b?: Punkt | null, d = 1, tekst = 'fra ett år før') => (a && b ? `${a.v - b.v > 0 ? '+' : ''}${fmt(a.v - b.v, d)} pe. ${tekst}` : undefined);

export function Okonomi() {
  const d = useOkonomi();
  if (d === null) return <div className="laster"><span className="spinner" /> Laster nøkkeltall …</div>;
  const s = d?.serier || {};
  if (!Object.keys(s).length) return <p className="tomt">Tallene fra SSB og Norges Bank hentes ved neste dataoppdatering.</p>;
  const se = (id: string) => s[id]?.serie || [];
  const siste = (id: string) => se(id).at(-1);
  const aarFor = (id: string) => { const x = siste(id); return x ? ettAarFor(se(id), x.t) : null; };
  const kilde = (ids: string[]) => `${[...new Set(ids.map((i) => s[i]?.tabell).filter(Boolean))].join(', ')}. Bearbeidet av Wergeland Apenes.`;
  const kurs = s.kronekurs?.serier || {};
  const bnpF = se('bnp').at(-2);
  return (
    <PeriodeRamme standard="5">
      <div className="stats kompakt">
        <Stat tall={siste('kpi') ? `${fmt(siste('kpi')!.v)} %` : '–'} etikett="prisvekst (KPI)" hint={`${tidLang(siste('kpi')?.t)}${diff(siste('kpi'), aarFor('kpi')) ? `, ${diff(siste('kpi'), aarFor('kpi'))}` : ''}`} />
        <Stat tall={siste('kpiJae') ? `${fmt(siste('kpiJae')!.v)} %` : '–'} etikett="KPI-JAE" hint={`${tidLang(siste('kpiJae')?.t)}${diff(siste('kpiJae'), aarFor('kpiJae')) ? `, ${diff(siste('kpiJae'), aarFor('kpiJae'))}` : ''}`} />
        <Stat tall={siste('styringsrente') ? `${fmt(siste('styringsrente')!.v, 2)} %` : '–'} etikett="styringsrenten" hint={`${tidLang(siste('styringsrente')?.t)}${diff(siste('styringsrente'), aarFor('styringsrente'), 2) ? `, ${diff(siste('styringsrente'), aarFor('styringsrente'), 2)}` : ''}`} />
        <Stat tall={siste('bnp') ? `${siste('bnp')!.v > 0 ? '+' : ''}${fmt(siste('bnp')!.v)} %` : '–'} etikett="BNP Fastlands-Norge" hint={`${tidLang(siste('bnp')?.t)}, kv./kv.${bnpF ? ` (forrige: ${fmt(bnpF.v)} %)` : ''}`} />
        <Stat tall={siste('ledighet') ? `${fmt(siste('ledighet')!.v)} %` : '–'} etikett="arbeidsledighet (AKU)" hint={`${tidLang(siste('ledighet')?.t)}${diff(siste('ledighet'), aarFor('ledighet')) ? `, ${diff(siste('ledighet'), aarFor('ledighet'))}` : ''}`} />
        <Stat tall={siste('sysselsatte') ? `${fmt(siste('sysselsatte')!.v)} %` : '–'} etikett="sysselsatte, 15-74 år" hint={`${tidLang(siste('sysselsatte')?.t)}${diff(siste('sysselsatte'), aarFor('sysselsatte')) ? `, ${diff(siste('sysselsatte'), aarFor('sysselsatte'))}` : ''}`} />
      </div>
      <Seksjon tittel="Prisvekst og rente">
        <div className="rutenett-2 tett">
          <TidsGraf id="ok-inflasjon" tittel="Prisvekst" undertittel="Tolvmånedersvekst, prosent" kilde={kilde(['kpi', 'kpiJae'])} desimaler={1}
            linjer={[{ navn: 'KPI', farge: '#C8102E', serie: se('kpi') }, { navn: 'KPI-JAE', farge: '#0A2240', serie: se('kpiJae') }]} referanselinjer={[{ verdi: 2, tekst: 'Inflasjonsmål 2 %' }]} />
          <TidsGraf id="ok-rente" tittel="Styringsrenten" undertittel="Prosent, ved utgangen av måneden" kilde={kilde(['styringsrente'])} desimaler={2}
            linjer={[{ navn: 'Styringsrenten', farge: '#3D99C7', serie: se('styringsrente') }]} />
        </div>
        <p className="dempet liten-tekst">Norges Banks rentebane ligger ikke i bankens åpne data: <a href="https://www.norges-bank.no/tema/pengepolitikk/" target="_blank" rel="noreferrer">norges-bank.no</a>.</p>
      </Seksjon>
      <Seksjon tittel="Vekst og arbeidsmarked">
        <div className="rutenett-2 tett">
          <TidsGraf id="ok-bnp" tittel="BNP Fastlands-Norge" undertittel="Volumvekst fra kvartalet før, sesongjustert, prosent" kilde={kilde(['bnp'])} stolpe desimaler={1}
            linjer={[{ navn: 'BNP Fastlands-Norge', farge: '#3D99C7', serie: se('bnp') }]} />
          <TidsGraf id="ok-ledighet" tittel="Arbeidsledighet (AKU)" undertittel="Prosent av arbeidsstyrken, sesongjustert" kilde={kilde(['ledighet'])} desimaler={1}
            linjer={[{ navn: 'Arbeidsledige', farge: '#C8102E', serie: se('ledighet') }]} />
          <TidsGraf id="ok-sysselsatte" tittel="Sysselsatte" undertittel="Prosent av befolkningen 15-74 år, AKU, sesongjustert" kilde={kilde(['sysselsatte'])} desimaler={1}
            linjer={[{ navn: 'Sysselsatte', farge: '#0A2240', serie: se('sysselsatte') }]} />
          {Object.keys(kurs).length > 0 && <TidsGraf id="ok-kurs" tittel="Kronekursen" undertittel="Kroner per euro og per dollar, månedssnitt" kilde={kilde(['kronekurs'])} desimaler={2}
            linjer={[{ navn: 'EUR', farge: '#0A2240', serie: kurs.EUR || [] }, { navn: 'USD', farge: '#3D99C7', serie: kurs.USD || [] }]} />}
        </div>
      </Seksjon>
      <KildeNote kilde="SSB (PxWebApi) og Norges Bank" oppdatert={d?.oppdatert} />
    </PeriodeRamme>
  );
}
