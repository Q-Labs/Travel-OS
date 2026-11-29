import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DemoBadge } from './DemoBadge';

describe('DemoBadge', () => {
  it('says the data on screen is demo data', () => {
    render(<DemoBadge />);
    expect(screen.getByText('Demo data')).toBeInTheDocument();
  });

  it('is a status, so a screen reader can find it, and does not block the page', () => {
    render(<DemoBadge />);
    expect(screen.getByRole('status')).toHaveTextContent('Demo data');
    expect(screen.getByRole('status')).toHaveStyle({ pointerEvents: 'none' });
  });
});
