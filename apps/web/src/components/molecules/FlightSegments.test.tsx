import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildIndex } from '../../lib/airports';
import type { Segment } from '../../lib/types';
import { FlightSegments } from './FlightSegments';

const airports = buildIndex([
  ['YYZ', 'Pearson', 'Toronto', 'CA', 0, 43.6, -79.6],
  ['FRA', 'Frankfurt', 'Frankfurt', 'DE', 1, 50, 8.5],
  ['LIS', 'Humberto Delgado', 'Lisbon', 'PT', 2, 38.7, -9.1],
], ['America/Toronto', 'Europe/Berlin', 'Europe/Lisbon']);

const toFrankfurt: Segment = {
  id: 'sg-1', carrier: 'LH', number: '471', from: 'YYZ', to: 'FRA',
  departs: { local: '2026-09-12T17:55', zone: 'America/Toronto' }, arrives: { local: '2026-09-13T07:25', zone: 'Europe/Berlin' },
};
const toLisbon = (local: string): Segment => ({
  id: 'sg-2', carrier: 'LH', number: '1166', from: 'FRA', to: 'LIS',
  departs: { local, zone: 'Europe/Berlin' }, arrives: { local: '2026-09-13T10:25', zone: 'Europe/Lisbon' },
});
const show = (segments: Segment[] | undefined) => render(<FlightSegments segments={segments} airports={airports} clock="24h" />);

describe('FlightSegments (#77)', () => {
  it('shows each segment with both local times, its zones, flight number and duration', () => {
    show([toFrankfurt, toLisbon('2026-09-13T08:55')]);
    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('17:55');
    expect(first).toHaveTextContent('YYZ EDT');
    expect(first).toHaveTextContent('LH 471');
    expect(first).toHaveTextContent('7 h 30 min');
    expect(first).toHaveTextContent('07:25+1');
    expect(first).toHaveTextContent('FRA GMT+2');
    expect(within(first).getByText('Frankfurt, next day')).toHaveClass('sr-only');
    expect(within(first).getByText('Toronto')).toHaveClass('sr-only');
    expect(second).toHaveTextContent('1 h 30 min connection in Frankfurt');
    expect(second).toHaveTextContent('LH 1166');
  });

  it('marks a connection under 90 minutes as short', () => {
    show([toFrankfurt, toLisbon('2026-09-13T08:20')]);
    expect(screen.getByText('55 min in Frankfurt · short connection')).toBeInTheDocument();
  });

  it('calls a gap of a day or more a stay', () => {
    show([toFrankfurt, toLisbon('2026-09-14T08:20')]);
    expect(screen.getByText('1 day in Frankfurt')).toBeInTheDocument();
  });

  it('counts the days of a longer stay', () => {
    show([toFrankfurt, toLisbon('2026-09-16T08:20')]);
    expect(screen.getByText('3 days in Frankfurt')).toBeInTheDocument();
  });

  it('names a change of airport, and does not say the traveler stays where they landed', () => {
    const fromMunich = (local: string): Segment => ({ ...toLisbon(local), from: 'MUC' });
    const { rerender } = show([toFrankfurt, fromMunich('2026-09-13T12:25')]);
    const words = (local: string) => {
      rerender(<FlightSegments segments={[toFrankfurt, fromMunich(local)]} airports={airports} clock="24h" />);
      return screen.getByText(/^Change of airport/).textContent;
    };
    expect(words('2026-09-13T12:25')).toBe('Change of airport, FRA to MUC · 5 h');
    expect(words('2026-09-13T08:20')).toBe('Change of airport, FRA to MUC · 55 min · short connection');
    expect(words('2026-09-16T08:20')).toBe('Change of airport, FRA to MUC · 3 days');
    expect(words('2026-09-16')).toBe('Change of airport, FRA to MUC · time not known');
  });

  it('says what is not known instead of guessing it', () => {
    show([{ ...toFrankfurt, carrier: undefined, number: undefined, departs: undefined }, toLisbon('2026-09-13')]);
    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByText('Time not known')).toBeInTheDocument();
    expect(within(first).getByText('Duration not known')).toBeInTheDocument();
    expect(within(first).getByText('Flight number not known')).toBeInTheDocument();
    expect(second).toHaveTextContent('Connection in Frankfurt · time not known');
  });

  it('shows the airline alone when only the number is missing', () => {
    show([{ ...toFrankfurt, number: undefined }]);
    expect(screen.getByText('LH')).toBeInTheDocument();
  });

  it('holds the place of a flight with no segments', () => {
    show(undefined);
    expect(screen.getByText('No flight details yet. Add segments to see times and who lands when.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
