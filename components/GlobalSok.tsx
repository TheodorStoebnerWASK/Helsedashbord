'use client';
// Søk øverst: finner sider, selskaper, legemidler, politikere og saker, og hopper rett dit.
import { S, api } from '@/lib/sektor';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from './felles';
import { datoKort } from '@/lib/analyse';
import type { AccessData, MarkedData } from '@/lib/types';
import { FestKnapp } from './visninger/pa/overvaking/felles';

export interface SokSide { id: string; navn: string; sti: string }
interface Treff { gruppe: string; tittel: string; under?: string; gjor: () => void }

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Sender søkeord videre til en visning som allerede kan være åpen (Finn metode, Selskapsradar, Kundekort). */
export function sendTil(nokkel: 'metode-sok' | 'kunde-valgt' | 'crm-valgt', verdi: string) {
  try { sessionStorage.setItem(nokkel, verdi); } catch { /* ok */ }
  window.dispatchEvent(new Event('wa-sok'));
}
/** Leser en verdi sendt med sendTil, nå og ved senere søk. */
export function useSendt(nokkel: 'metode-sok' | 'kunde-valgt' | 'crm-valgt', sett: (v: string) => void) {
  useEffect(() => {
    const les = () => { try { const v = sessionStorage.getItem(nokkel); if (v) { sett(v); sessionStorage.removeItem(nokkel); } } catch { /* ok */ } };
    les();
    window.addEventListener('wa-sok', les);
    return () => window.removeEventListener('wa-sok', les);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nokkel]);
}

export function GlobalSok({ sider, gaTil }: { sider: SokSide[]; gaTil: (id: string) => void }) {
  const { data, visPerson } = useData();
  const [q, setQ] = useState('');
  const [apen, setApen] = useState(false);
  const [aktiv, setAktiv] = useState(0);
  const [marked, setMarked] = useState<MarkedData | null>(null);
  const [acc, setAcc] = useState<AccessData | null>(null);
  const boks = useRef<HTMLDivElement>(null);
  const felt = useRef<HTMLInputElement>(null);

  // Henter selskaper og Nye metoder først når søket brukes
  const hent = () => {
    if (!marked) fetch(api('marked')).then((r) => r.json()).then(setMarked).catch(() => {});
    if (!acc && S().id === 'helse') fetch('/api/access').then((r) => r.json()).then(setAcc).catch(() => {});
  };
  useEffect(() => {
    const ut = (e: MouseEvent) => { if (boks.current && !boks.current.contains(e.target as Node)) setApen(false); };
    const tast = (e: KeyboardEvent) => { if (e.key === '/' && !/input|textarea|select/i.test((e.target as HTMLElement).tagName)) { e.preventDefault(); felt.current?.focus(); } };
    document.addEventListener('mousedown', ut);
    document.addEventListener('keydown', tast);
    return () => { document.removeEventListener('mousedown', ut); document.removeEventListener('keydown', tast); };
  }, []);

  const treff = useMemo<Treff[]>(() => {
    const t = norm(q.trim());
    if (t.length < 2) return [];
    const har = (s?: string) => !!s && norm(s).includes(t);
    const ut: Treff[] = [];
    for (const s of sider.filter((x) => har(x.navn)).slice(0, 3)) ut.push({ gruppe: 'Sider', tittel: s.navn, under: s.sti, gjor: () => gaTil(s.id) });
    for (const s of (marked?.selskaper || []).filter((x) => har(x.navn)).slice(0, 6)) {
      ut.push({ gruppe: 'Selskaper', tittel: s.navn, under: marked!.sektorer.find((x) => x.id === s.sektor)?.navn, gjor: () => { if (S().id === 'helse') location.hash = `kunder/profil/${encodeURIComponent(s.nokkel)}`; else gaTil('selskaper'); } });
    }
    const sett = new Set<string>();
    for (const [id, m] of Object.entries(acc?.metoder || {}).filter(([id, m]) => har(id) || har(m.tittel) || har(m.selskap)).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6)) {
      sett.add(id);
      ut.push({ gruppe: 'Legemidler og metoder', tittel: m.tittel.slice(0, 110), under: [id, m.selskap].filter(Boolean).join(' · '), gjor: () => { sendTil('metode-sok', id); gaTil('metode'); } });
    }
    if (ut.filter((x) => x.gruppe === 'Legemidler og metoder').length < 3) {
      const merker = new Map<string, string>();
      for (const r of acc?.emaRegister || []) if (har(r.n) && !merker.has(r.n)) merker.set(r.n, r.i || '');
      for (const [n, i] of [...merker].slice(0, 4)) ut.push({ gruppe: 'Legemidler og metoder', tittel: n, under: `EU-registeret${i ? ' · ' + i : ''}`, gjor: () => { sendTil('metode-sok', n); gaTil('metode'); } });
    }
    const personer = Object.entries(data.personer).filter(([, p]) => har(p.navn)).sort((a, b) => Number(!!b[1].aktiv) - Number(!!a[1].aktiv)).slice(0, 5);
    for (const [id, p] of personer) ut.push({ gruppe: 'Personer', tittel: p.navn, under: [p.parti, p.fylke].filter(Boolean).join(' · '), gjor: () => visPerson(id) });
    const el = data.elementer.filter((e) => har(e.tittel) || har(e.fullTittel)).sort((a, b) => (b.dato || '').localeCompare(a.dato || '')).slice(0, 6);
    for (const e of el) ut.push({ gruppe: 'Saker, spørsmål og høringer', tittel: e.tittel.slice(0, 120), under: datoKort(e.dato), gjor: () => { if (e.url) window.open(e.url, '_blank', 'noopener'); } });
    return ut;
  }, [q, sider, marked, acc, data, gaTil, visPerson]);

  const velg = (t?: Treff) => { if (!t) return; t.gjor(); setApen(false); setQ(''); felt.current?.blur(); };
  let gruppe = '';

  return (
    <div className="globalsok" ref={boks}>
      <input ref={felt} type="search" value={q} placeholder={S().id === 'helse' ? 'Søk etter selskap, legemiddel, politiker eller sak' : 'Søk etter selskap, politiker eller sak'} aria-label={`Søk i hele ${S().navn}`}
        onFocus={() => { hent(); setApen(true); }}
        onChange={(e) => { setQ(e.target.value); setAktiv(0); setApen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAktiv((a) => Math.min(a + 1, treff.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setAktiv((a) => Math.max(a - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); velg(treff[aktiv]); }
          else if (e.key === 'Escape') { setApen(false); felt.current?.blur(); }
        }} />
      {apen && q.trim().length >= 2 && (
        <div className="globalsok-treff" role="listbox">
          {S().id === 'pa' && <div className="globalsok-fest"><FestKnapp ord={q.trim()} /></div>}
          {treff.length === 0 ? <p className="dempet liten-tekst">{marked && acc ? 'Ingen treff.' : 'Søker …'}</p> : treff.map((t, i) => {
            const ny = t.gruppe !== gruppe; gruppe = t.gruppe;
            return (
              <div key={i}>
                {ny && <p className="eyebrow">{t.gruppe}</p>}
                <button role="option" aria-selected={i === aktiv} className={i === aktiv ? 'aktiv' : ''} onMouseEnter={() => setAktiv(i)} onClick={() => velg(t)}>
                  <span>{t.tittel}</span>{t.under && <span className="dempet liten-tekst">{t.under}</span>}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
