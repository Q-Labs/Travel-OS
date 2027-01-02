import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { TRAVELERS } from '../../lib/data';
import type { Booking } from '../../lib/types';
import { FlightCard } from './FlightCard';

const flight: Booking = {
  id: 'bk-1', category: 'flight', title: 'Lisbon to Porto', vendor: 'TAP', confirmation: 'N3V8KD', status: 'done', cost: 1480,
  segments: [{
    id: 'sg-1', carrier: 'TP', number: '1952', from: 'LIS', to: 'OPO',
    departs: { local: '2026-09-16T09:00', zone: 'Europe/Lisbon' }, arrives: { local: '2026-09-16T09:55', zone: 'Europe/Lisbon' },
  }],
};
const onStep = vi.fn();
const onWho = vi.fn();
const show = (over: Partial<Booking> = {}) => {
  render(<FlightCard to="/flight/bk-1" flight={{ ...flight, ...over }} trip={{ travelers: ['t1', 't2', 't5'], budget_currency: 'USD' }} travelers={TRAVELERS} airports={null} next="todo" onStep={onStep} onWho={onWho} />, { wrapper: MemoryRouter });
  return screen.getByRole('article', { name: 'Lisbon to Porto' });
};

describe('FlightCard (#77)', () => {
  it('shows the flight, its segments, its cost and who is on it in words', () => {
    const card = show();
    expect(card).toHaveTextContent('TAP · N3V8KD · Sep 16');
    expect(card).toHaveTextContent('TP 1952');
    expect(card).toHaveTextContent('55 min');
    expect(card).toHaveTextContent('Everyone');
    expect(card).toHaveTextContent('$1,480');
  });

  it('names the travelers when it is not everyone', () => {
    const who = within(show({ travelers: ['t1', 't5'] })).getByRole('button', { name: 'Travelers on Lisbon to Porto: Quincy, Dev. Change' });
    expect(who).toHaveTextContent('Quincy, Dev');
    fireEvent.click(who);
    expect(onWho).toHaveBeenCalledOnce();
  });

  it('steps the status when it is pressed', () => {
    const status = within(show()).getByRole('button', { name: 'Set Lisbon to Porto to todo' });
    expect(status).toHaveTextContent('Confirmed');
    fireEvent.click(status);
    expect(onStep).toHaveBeenCalledOnce();
  });

  it('needs review, with nothing to press, while a time is missing', () => {
    const card = show({ segments: [{ ...flight.segments![0], arrives: undefined }] });
    expect(within(card).getByText('Needs review')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /^Set/ })).not.toBeInTheDocument();
  });

  it('leads to everything about the flight', () => {
    expect(within(show()).getByRole('link', { name: 'Lisbon to Porto' })).toHaveAttribute('href', '/flight/bk-1');
  });

  it('says what a flight added by hand still lacks', () => {
    const card = show({ vendor: undefined, confirmation: undefined, cost: 0, status: 'todo', segments: undefined });
    expect(card).toHaveTextContent('Airline not set');
    expect(card).toHaveTextContent('No flight details yet.');
    expect(card).toHaveTextContent('No cost');
    expect(card).toHaveTextContent('To book');
  });
});
