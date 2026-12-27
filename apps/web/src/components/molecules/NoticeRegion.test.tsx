import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NoticeRegion } from './NoticeRegion';

describe('NoticeRegion', () => {
  it('says its message as a polite status', () => {
    render(<NoticeRegion message="Saved." />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });

  // A screen reader announces a change inside a live region it already knows, not a region that arrives with its text.
  it('keeps its status region in the page while there is nothing to say', () => {
    const { rerender } = render(<NoticeRegion message={null} />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    rerender(<NoticeRegion message="Saved." />);
    expect(screen.getByRole('status')).toBe(region);
  });
});
