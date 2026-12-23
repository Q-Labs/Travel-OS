import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Toast } from './Toast';

describe('Toast', () => {
  it('says its message as a polite status', () => {
    render(<Toast message="Saved." />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });

  // A screen reader announces a change inside a live region it already knows, not a region that arrives with its text.
  it('keeps its status region in the page while there is nothing to say', () => {
    const { rerender } = render(<Toast message={null} />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    rerender(<Toast message="Saved." />);
    expect(screen.getByRole('status')).toBe(region);
  });
});
