import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('./airports.data.ts');
  vi.resetModules();
});

describe('loadAirports after the chunk fails to download', () => {
  it('tries the download again on the next call instead of keeping the failure', async () => {
    vi.resetModules();
    vi.doMock('./airports.data.ts', () => { throw new Error('Failed to fetch dynamically imported module'); });
    const { loadAirports } = await import('./airports');
    await expect(loadAirports()).rejects.toThrow();

    vi.doUnmock('./airports.data.ts');
    vi.doMock('./airports.data.ts', () => ({
      AIRPORT_ROWS: [['AAA', 'Alpha', 'Alphaville', 'FR', 0, 1.5, 2.5]],
      AIRPORT_ZONES: ['Europe/Paris'],
    }));
    const index = await loadAirports();
    expect(index.byCode.has('AAA')).toBe(true);
  });
});
