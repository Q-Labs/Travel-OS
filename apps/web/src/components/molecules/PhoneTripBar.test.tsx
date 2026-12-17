import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TRAVELERS } from '../../lib/data';
import { PhoneTripBar } from './PhoneTripBar';

describe('PhoneTripBar', () => {
  it('shows back, the trip name and the travelers, with no bottom navigation', () => {
    render(<MemoryRouter><PhoneTripBar name="Lisbon" travelers={TRAVELERS.slice(0, 2)} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Back to all trips' })).toHaveAttribute('href', '/app/pipeline');
    expect(screen.getByRole('heading', { level: 2, name: 'Lisbon' })).toBeInTheDocument();
    expect(screen.getByTitle('Quincy')).toBeInTheDocument();
    expect(screen.getByTitle('Maren')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('can go back somewhere else', () => {
    render(<MemoryRouter><PhoneTripBar name="Lisbon" travelers={[]} backTo="/app/archive" /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Back to all trips' })).toHaveAttribute('href', '/app/archive');
  });
});
