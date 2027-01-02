import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import * as airports from '../lib/airports';
import { useAirports } from './useAirports';

it('loads the airport list only once it is wanted (#80)', async () => {
  const load = vi.spyOn(airports, 'loadAirports');
  const { result, rerender } = renderHook(({ wanted }) => useAirports(wanted), { initialProps: { wanted: false } });
  expect(load).not.toHaveBeenCalled();
  expect(result.current).toBeNull();
  rerender({ wanted: true });
  await waitFor(() => expect(result.current?.byCode.get('LIS')?.city).toBe('Lisbon'));
});
