import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OfflineBar } from './OfflineBar';

describe('OfflineBar', () => {
  it('is not there while online, appears once on going offline, and goes when back', () => {
    const state = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<OfflineBar />);
    // The region is there from the start, empty, so a screen reader announces what appears in it.
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    act(() => { state.mockReturnValue(false); window.dispatchEvent(new Event('offline')); });
    expect(region).toHaveTextContent(/offline/i);
    act(() => { state.mockReturnValue(true); window.dispatchEvent(new Event('online')); });
    expect(region).toBeEmptyDOMElement();
  });
});
