import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OfflineBar } from './OfflineBar';

describe('OfflineBar', () => {
  it('is not there while online, appears once on going offline, and goes when back', () => {
    const state = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<OfflineBar />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    act(() => { state.mockReturnValue(false); window.dispatchEvent(new Event('offline')); });
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(/offline/i);
    act(() => { state.mockReturnValue(true); window.dispatchEvent(new Event('online')); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
