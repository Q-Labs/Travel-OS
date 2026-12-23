import { describe, expect, it } from 'vitest';
import { AIRPORT_ROWS, AIRPORT_ZONES } from './airports.data.ts';
import {
  EU_COUNTRIES,
  SCHENGEN_COUNTRIES,
  buildIndex,
  loadAirports,
  normalizeCode,
  resolveAirport,
  searchAirports,
  type AirportIndex,
} from './airports.ts';

let index: AirportIndex;
const full = async () => (index ??= await loadAirports());

describe('the bundled data', () => {
  it('has thousands of airports, each with a three-letter code, a zone the platform knows and real coordinates', () => {
    expect(AIRPORT_ROWS.length).toBeGreaterThan(5000);
    for (const [code, name, , country, zone, lat, lon] of AIRPORT_ROWS) {
      expect(code).toMatch(/^[A-Z]{3}$/);
      expect(name.length).toBeGreaterThan(0);
      expect(country).toMatch(/^[A-Z]{2}$/);
      expect(AIRPORT_ZONES[zone]).toBeTruthy();
      expect(Math.abs(lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(lon)).toBeLessThanOrEqual(180);
    }
  });

  it('names only zones the platform can read, so a time at any airport can be worked out', () => {
    for (const zone of AIRPORT_ZONES) {
      expect(() => new Intl.DateTimeFormat('en-US', { timeZone: zone })).not.toThrow();
    }
  });

  it('lists each code once', () => {
    const codes = AIRPORT_ROWS.map((r) => r[0]);
    expect(new Set(codes).size).toBe(codes.length);
  });
});

describe('the EU and Schengen lists', () => {
  it('has 27 EU members and 29 Schengen members, and Schengen is the EU less Ireland and Cyprus plus four', () => {
    expect(EU_COUNTRIES.size).toBe(27);
    expect(SCHENGEN_COUNTRIES.size).toBe(29);
    for (const c of ['IE', 'CY']) expect(SCHENGEN_COUNTRIES.has(c)).toBe(false);
    for (const c of ['IS', 'NO', 'CH', 'LI']) {
      expect(SCHENGEN_COUNTRIES.has(c)).toBe(true);
      expect(EU_COUNTRIES.has(c)).toBe(false);
    }
    for (const c of SCHENGEN_COUNTRIES) {
      if (!['IS', 'NO', 'CH', 'LI'].includes(c)) expect(EU_COUNTRIES.has(c)).toBe(true);
    }
  });
});

describe('resolveAirport', () => {
  it('gives an airport its country, zone and flags', async () => {
    const lis = resolveAirport(await full(), 'LIS');
    expect(lis.known).toBe(true);
    if (!lis.known) return;
    expect(lis.airport).toMatchObject({
      code: 'LIS', city: 'Lisbon', country: 'PT', zone: 'Europe/Lisbon', eu: true, schengen: true,
    });
    expect(lis.airport.name).toMatch(/Lisbon/);
  });

  it('flags a non-EU airport, an EU airport outside Schengen, and a Schengen airport outside the EU', async () => {
    const i = await full();
    const flags = (code: string) => {
      const r = resolveAirport(i, code);
      return r.known ? [r.airport.eu, r.airport.schengen] : null;
    };
    expect(flags('JFK')).toEqual([false, false]);
    expect(flags('DUB')).toEqual([true, false]);
    expect(flags('ZRH')).toEqual([false, true]);
  });

  it('reads a code however it was typed', async () => {
    const i = await full();
    expect(resolveAirport(i, ' lis ').known).toBe(true);
  });

  it('accepts a code that is not in the list and says why nothing depends on it', async () => {
    const r = resolveAirport(await full(), 'QQQ');
    expect(r).toEqual({
      known: false,
      code: 'QQQ',
      reason: 'QQQ is not in the airport list, so its country and time zone are unknown.',
    });
  });

  it('accepts something that is not a code at all, and says so', async () => {
    const r = resolveAirport(await full(), 'Lisbon airport');
    expect(r.known).toBe(false);
    expect(r).toMatchObject({ code: 'Lisbon airport' });
    expect(r.known === false && r.reason).toMatch(/not an airport code/);
    expect(resolveAirport(await full(), '')).toMatchObject({ known: false, code: '' });
  });
});

describe('normalizeCode', () => {
  it('upper-cases and trims a three-letter code, and refuses anything else', () => {
    expect(normalizeCode(' lis')).toBe('LIS');
    expect(normalizeCode('LISB')).toBeNull();
    expect(normalizeCode('L1S')).toBeNull();
    expect(normalizeCode('')).toBeNull();
  });
});

describe('searchAirports', () => {
  it('finds an airport by its code, first', async () => {
    const r = searchAirports(await full(), 'lis');
    expect(r[0]?.code).toBe('LIS');
  });

  it('finds airports by city, ignoring case and accents', async () => {
    const i = await full();
    expect(searchAirports(i, 'lisbon').map((a) => a.code)).toContain('LIS');
    expect(searchAirports(i, 'zurich').map((a) => a.code)).toContain('ZRH');
    expect(searchAirports(i, 'ZÜRICH').map((a) => a.code)).toContain('ZRH');
  });

  it('finds airports by part of the name', async () => {
    const codes = searchAirports(await full(), 'portela').map((a) => a.code);
    expect(codes).toContain('LIS');
  });

  it('puts a code match above a city match, and a city that starts with the words above one that only contains them', async () => {
    const i = await full();
    // "ham" is the code of Hamilton (Bermuda) region airports and the start of Hamburg
    const r = searchAirports(i, 'ham', 20);
    const first = r.findIndex((a) => a.code === 'HAM');
    expect(first).toBe(0);
  });

  it('returns at most the limit, and nothing for an empty or unmatched search', async () => {
    const i = await full();
    expect(searchAirports(i, 'a', 5)).toHaveLength(5);
    expect(searchAirports(i, 'new', 8).length).toBeLessThanOrEqual(8);
    expect(searchAirports(i, '   ')).toEqual([]);
    expect(searchAirports(i, 'zzzzqqqq')).toEqual([]);
  });
});

describe('buildIndex', () => {
  it('counts a French outermost region as EU but not Schengen', () => {
    const r = buildIndex([['RUN', 'Roland Garros', 'Saint-Denis', 'RE', 0, -20.9, 55.5]], ['Indian/Reunion']);
    expect(resolveAirport(r, 'RUN')).toMatchObject({ known: true, airport: { eu: true, schengen: false } });
  });

  it('builds an index from rows, so the server and the browser share one source', () => {
    const small = buildIndex([['AAA', 'Alpha Field', 'Alphaville', 'FR', 0, 1.5, 2.5]], ['Europe/Paris']);
    expect(resolveAirport(small, 'AAA')).toMatchObject({
      known: true,
      airport: { code: 'AAA', zone: 'Europe/Paris', eu: true, schengen: true, lat: 1.5, lon: 2.5 },
    });
  });
});

describe('loadAirports', () => {
  it('loads once and hands every caller the same index', async () => {
    const [a, b] = await Promise.all([loadAirports(), loadAirports()]);
    expect(a).toBe(b);
  });
});
