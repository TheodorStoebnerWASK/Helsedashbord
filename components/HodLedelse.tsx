'use client';
import { useMemo } from 'react';
import { S } from '@/lib/sektor';
import { useData, PartiMerke, Seksjon } from './felles';
import { SPORSMAL_TYPER, type HodPerson } from '@/lib/types';
import { datoKort } from '@/lib/analyse';

const initialer = (navn: string) => navn.split(/\s+/).filter(Boolean).map((d) => d[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('');

/**
 * Politisk ledelse: statsråder, statssekretærer og politiske rådgivere (fra config/…ledelse.json).
 * Følger dashbordet flere departementer, vises hvert departement for seg med statsråden først.
 */
export function HodLedelse() {
  const { data, filtrert } = useData();
  const hod = data.hod;

  const tall = useMemo(() => {
    const reg = filtrert.filter((e) => e.type === 'regjering');
    const sp = filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && e.besvartDato);
    return Object.fromEntries((hod?.personer || []).map((p) => {
      const etternavn = p.navn.split(' ').slice(-1)[0];
      const omtaler = reg.filter((e) => `${e.tittel} ${e.beskrivelse || ''}`.includes(etternavn)).length;
      // «Næringsminister» besvarer som «næringsministeren»
      const tittel = `${p.rolle.toLowerCase()}en`;
      return [p.navn, { omtaler, besvart: p.statsraad ? sp.filter((e) => e.besvartAv === tittel).length : undefined }];
    }));
  }, [filtrert, hod]);

  if (!hod?.personer.length) return null;
  const departementer = [...new Set(hod.personer.map((p) => p.departement || S().dep))];
  const flere = departementer.length > 1;
  const kort = (p: HodPerson) => (
    <div key={p.navn} className={`leder${p.statsraad ? ' statsraad' : ''}`}>
      {p.bilde
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className="portrett" src={`/${S().id === 'helse' ? 'hod' : 'ledelse'}/${p.bilde}`} alt={p.navn} width={p.statsraad ? 120 : 88} height={p.statsraad ? 150 : 110} />
        : <div className="portrett portrett-tom" aria-hidden="true">{initialer(p.navn)}</div>}
      <div className="medlem-info">
        <span className="rolle">{p.rolle}</span>
        <strong>{p.navn}</strong>
        {p.for && <span className="dempet liten-tekst">For {p.for.toLowerCase()}en</span>}
        <span className="dempet liten-tekst"><PartiMerke parti={p.parti} />{p.fra ? ` Tiltrådte ${datoKort(p.fra)}` : ''}</span>
        <span className="medlem-tall">
          {p.statsraad && <><b>{tall[p.navn]?.besvart}</b> {S().sp} besvart · </>}
          <b>{tall[p.navn]?.omtaler}</b> omtaler fra departementet
        </span>
      </div>
    </div>
  );
  const hoyre = <span className="dempet liten-tekst">Sist kontrollert {datoKort(hod.sistKontrollert)}{hod.kilde && <> · <a href={hod.kilde} target="_blank" rel="noreferrer">regjeringen.no</a></>}</span>;

  if (!flere) {
    const st = hod.personer.filter((p) => p.statsraad);
    const andre = hod.personer.filter((p) => !p.statsraad);
    return (
      <Seksjon tittel={`Politisk ledelse i ${S().dep}`} hoyre={hoyre}>
        <div className="ledelse">{st.map(kort)}</div>
        {andre.length > 0 && <div className="ledelse ledelse-andre">{andre.map(kort)}</div>}
      </Seksjon>
    );
  }
  return (
    <Seksjon tittel="Politisk ledelse" hoyre={hoyre}>
      {departementer.map((d) => {
        const p = hod.personer.filter((x) => (x.departement || S().dep) === d);
        return (
          <div key={d} className="ledelse-dep">
            <h3 className="liten-overskrift">{d} <span className="dempet">({p.length})</span></h3>
            <div className="ledelse">{p.filter((x) => x.statsraad).map(kort)}{p.filter((x) => !x.statsraad).map(kort)}</div>
          </div>
        );
      })}
    </Seksjon>
  );
}
