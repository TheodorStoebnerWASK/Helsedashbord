'use client';
import { useState } from 'react';

// Filtre som huskes når man bytter mellom en liste og statistikken for den (så lenge siden er åpen)
const husket: Record<string, unknown> = {};
export function useHusk<T>(n: string, start: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(n in husket ? (husket[n] as T) : start);
  return [v, (x: T) => { husket[n] = x; setV(x); }];
}
