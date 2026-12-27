import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDatedRate } from './useDatedRate';

const today = new Date(2026, 3, 20);
type Props = { from: string; spentOn: string };

/** Stands in for the rate service: answers each currency when it is told to. */
function service() {
  const answers: Record<string, () => void> = {};
  const fetchFn = vi.fn((url: string) => new Promise<Response>((resolve) => {
    const base = new URL(url).searchParams.get('base')!;
    answers[base] = () => resolve({ ok: true, json: async () => ({ date: '2026-04-10', rates: { USD: base === 'EUR' ? 1.1 : 1.3 } }) } as Response);
  }));
  vi.stubGlobal('fetch', fetchFn);
  return { answers, fetchFn };
}
const open = (props: Props, recorded: Parameters<typeof useDatedRate>[0]['recorded'] = null) =>
  renderHook((p: Props) => useDatedRate({ ...p, to: 'USD', today, recorded }), { initialProps: props });

describe('useDatedRate (#96)', () => {
  it('asks once for each currency, however often it is chosen, and shows only the rate for the one that is on', async () => {
    const { answers, fetchFn } = service();
    const { result, rerender } = open({ from: 'EUR', spentOn: '2026-04-10' });
    rerender({ from: 'GBP', spentOn: '2026-04-10' });
    rerender({ from: 'EUR', spentOn: '2026-04-10' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    // The answer for the currency that is no longer on arrives first.
    await act(async () => answers.GBP());
    expect(result.current.state).toBe('loading');
    const settled = result.current.settled();
    await act(async () => answers.EUR());
    expect(await settled).toEqual({ rate: 1.1, date: '2026-04-10' });
    await waitFor(() => expect(result.current.quote).toEqual({ rate: 1.1, date: '2026-04-10' }));
    expect(await result.current.settled()).toEqual({ rate: 1.1, date: '2026-04-10' });
  });

  it('uses the recorded rate for its own currency and day, and goes back to it', () => {
    const { fetchFn } = service();
    const quote = { rate: 1.085, date: '2026-04-09' };
    const { result, rerender } = open({ from: 'EUR', spentOn: '2026-04-10' }, { currency: 'EUR', spentOn: '2026-04-10', quote });
    expect(result.current).toMatchObject({ state: 'ready', quote });
    rerender({ from: 'USD', spentOn: '2026-04-10' });
    expect(result.current).toMatchObject({ state: 'unneeded', quote: null });
    rerender({ from: 'EUR', spentOn: '2026-04-10' });
    expect(result.current).toMatchObject({ state: 'ready', quote });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
