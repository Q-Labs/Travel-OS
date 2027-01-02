import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it } from 'vitest';
import { AppProvider, type InitialAppData } from '../../app/AppContext';
import { TripDetailPage } from './TripDetailPage';

const show = (tripId: string, initial: InitialAppData = {}) => render(
  <MemoryRouter initialEntries={[`/app/trip/${tripId}`]}>
    <AppProvider initial={initial}>
      <Routes><Route path="/app/trip/:tripId" element={<TripDetailPage />} /></Routes>
    </AppProvider>
  </MemoryRouter>,
);

it('shows that a trip is loading, not that it was not found, until the account has loaded (#77)', () => {
  show('tr-lisbon', { trips: [], loading: true });
  expect(screen.getByRole('status')).toHaveTextContent('Loading trip');
  expect(screen.queryByText('Trip not found.')).not.toBeInTheDocument();
});

it('adds the first flight of a trip with nothing stored yet, then edits it (#80)', async () => {
  show('tr-kyoto');
  fireEvent.click(screen.getByRole('tab', { name: /Bookings/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Add a flight' }));
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type('Flight number', 'NH 9');
  type('From', 'JFK');
  type('To', 'NRT');
  fireEvent.click(screen.getByRole('button', { name: 'Save flight' }));
  const card = await screen.findByRole('article', { name: 'New York to Tokyo' });
  expect(card).toHaveTextContent('NH 9');
  expect(card).toHaveTextContent('Needs review');

  fireEvent.click(within(card).getByRole('button', { name: /^Edit / }));
  type('Flight number', 'NH 10');
  fireEvent.click(screen.getByRole('button', { name: 'Save flight' }));
  expect(await screen.findByText('NH 10')).toBeInTheDocument();
  expect(screen.getAllByRole('article')).toHaveLength(1);
});
