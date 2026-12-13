'use client';
import { useState } from 'react';

// Filtre og søk som huskes når man åpner en detaljside eller bytter fane og går tilbake (så lenge siden er åpen)
const husket: Record<string, unknown> = {};
export function useHusk<T>(n: string, start: T): [T, (v: T | ((f: T) => T)) => void] {
  const [v, setV] = useState<T>(n in husket ? (husket[n] as T) : start);
  return [v, (x) => {
    setV((f) => {
      const ny = typeof x === 'function' ? (x as (f: T) => T)(f) : x;
      husket[n] = ny;
      return ny;
    });
  }];
}
