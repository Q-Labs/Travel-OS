import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useOnline } from './useOnline';

describe('useOnline', () => {
  it('follows the browser going offline and coming back', () => {
    const state = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const { result, unmount } = renderHook(() => useOnline());
    expect(result.current).toBe(true);
    act(() => { state.mockReturnValue(false); window.dispatchEvent(new Event('offline')); });
    expect(result.current).toBe(false);
    act(() => { state.mockReturnValue(true); window.dispatchEvent(new Event('online')); });
    expect(result.current).toBe(true);
    unmount();
    state.mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event('offline')); });
  });
});
