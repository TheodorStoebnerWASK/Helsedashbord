'use client';
import { useEffect, useState } from 'react';

const NAVN: Record<string, string> = { maritim: 'WA Maritim', kritisk: 'WA Kritisk infrastruktur', pa: 'WA Public Affairs' };

export default function Login() {
  const [pw, setPw] = useState('');
  const [til, setTil] = useState('');
  useEffect(() => { setTil(new URLSearchParams(location.search).get('til') || ''); }, []);
  const [feil, setFeil] = useState('');
  const [jobber, setJobber] = useState(false);
  return (
    <main className="login">
      <div className="login-boks">
        <img className="login-logo" src="/wa-logo-hvit.svg" alt="Wergeland/Apenes" width={320} height={21} />
        <p className="eyebrow">Internt verktøy</p>
        <h1>{NAVN[til] || 'WA Helse'}</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setJobber(true);
            setFeil('');
            const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pw, til }) });
            if (r.ok) location.href = (await r.json()).sti || '/';
            else {
              const vent = r.status === 429 ? Math.ceil(((await r.json().catch(() => ({}))).vent || 900) / 60) : 0;
              setFeil(r.status === 503 ? 'Passordet er ikke satt opp ennå (miljøvariablene i Vercel).' : vent ? `For mange feil forsøk. Prøv igjen om ${vent} min.` : 'Feil passord.');
              setJobber(false);
            }
          }}
        >
          <label className="felt">
            <span>Passord</span>
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="current-password" />
          </label>
          {feil && <p className="feil">{feil}</p>}
          <button className="knapp knapp-hvit" disabled={jobber || !pw}>{jobber ? 'Logger inn …' : 'Logg inn'}</button>
        </form>
      </div>
      
    </main>
  );
}
