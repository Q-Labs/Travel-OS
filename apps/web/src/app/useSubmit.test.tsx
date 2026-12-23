import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fail, ok, type Result } from '../lib/result';
import { notSavedMessage, useSubmit } from './useSubmit';

describe('useSubmit', () => {
  it('calls onSaved when the save works', async () => {
    const onSaved = vi.fn();
    const { result } = renderHook(() => useSubmit(() => Promise.resolve(ok(undefined)), onSaved));
    await act(async () => { await result.current.submit(); });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeNull();
    expect(result.current.pending).toBe(false);
  });

  it('keeps the error, does not call onSaved, and runs again on the same call', async () => {
    const onSaved = vi.fn();
    const save = vi.fn<() => Promise<Result<void>>>()
      .mockResolvedValueOnce(fail('offline', "There's no connection."))
      .mockResolvedValueOnce(ok(undefined));
    const { result } = renderHook(() => useSubmit(save, onSaved));
    await act(async () => { await result.current.submit(); });
    expect(result.current.error).toEqual({ code: 'offline', message: "There's no connection." });
    expect(onSaved).not.toHaveBeenCalled();
    await act(async () => { await result.current.submit(); });
    expect(result.current.error).toBeNull();
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('is pending while the save is out, and ignores a second press meanwhile', async () => {
    let finish: (r: Result<void>) => void = () => {};
    const save = vi.fn(() => new Promise<Result<void>>((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useSubmit(save, vi.fn()));
    let first: Promise<void> = Promise.resolve();
    act(() => { first = result.current.submit(); });
    expect(result.current.pending).toBe(true);
    await act(async () => { await result.current.submit(); });
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => { finish(ok(undefined)); await first; });
    expect(result.current.pending).toBe(false);
  });
});

describe('notSavedMessage', () => {
  it('reads "Not saved." and the reason', () => {
    expect(notSavedMessage({ code: 'offline', message: "There's no connection." })).toBe("Not saved. There's no connection.");
  });
});
