import { useEffect, useState } from 'react';
import { loadAirports, type AirportIndex } from '../lib/airports';

/** The airport list, asked for only once `wanted`. Null until it has loaded; if it can't be, codes stand in for cities. */
export function useAirports(wanted: boolean): AirportIndex | null {
  const [airports, setAirports] = useState<AirportIndex | null>(null);
  useEffect(() => {
    if (wanted) loadAirports().then(setAirports, () => {});
  }, [wanted]);
  return airports;
}
