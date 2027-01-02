import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { expect, it } from 'vitest';
import { AppProvider, type InitialAppData } from '../../app/AppContext';
import { TripDetailPage } from './TripDetailPage';

/** The browser's own back button. */
function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Browser back</button>;
}

const show = (tripId: string, initial: InitialAppData = {}) => render(
  <MemoryRouter initialEntries={[`/app/trip/${tripId}`]}>
    <AppProvider initial={initial}>
      <Routes>
        <Route path="/app/trip/:tripId" element={<TripDetailPage />} />
        <Route path="/app/trip/:tripId/flight/:flightId" element={<TripDetailPage />} />
      </Routes>
      <Back />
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

  fireEvent.click(within(card).getByRole('link', { name: 'New York to Tokyo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  type('Flight number', 'NH 10');
  fireEvent.click(screen.getByRole('button', { name: 'Save flight' }));
  expect(await screen.findAllByText('NH 10')).toHaveLength(2); // in the list and in the flight's own view
});

it('opens a flight beside the list, and goes back to the card it was opened from (#79)', () => {
  show('tr-lisbon');
  fireEvent.click(screen.getByRole('tab', { name: /Bookings/ }));
  fireEvent.click(screen.getByRole('link', { name: 'EWR → LIS' }));
  expect(screen.getByRole('heading', { level: 3, name: 'EWR → LIS' })).toHaveFocus();
  expect(screen.getByRole('link', { name: 'EWR → LIS' })).toHaveAttribute('aria-current', 'true');
  fireEvent.click(screen.getByRole('link', { name: 'All bookings' }));
  expect(screen.queryByRole('region', { name: 'On this flight' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'EWR → LIS' })).toHaveFocus();
});

it('opens a flight from its address on the Bookings tab, and closes it when another tab is picked', () => {
  show('tr-lisbon/flight/bk-lisbon-1');
  expect(screen.getByRole('tab', { name: /Bookings/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('region', { name: 'On this flight' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /Packing/ }));
  expect(screen.getByRole('tab', { name: /Packing/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('region', { name: 'On this flight' })).not.toBeInTheDocument();
});

it('opens the flight again when the browser goes back to it from another tab', () => {
  show('tr-lisbon/flight/bk-lisbon-1');
  fireEvent.click(screen.getByRole('tab', { name: /Packing/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Browser back' }));
  expect(screen.getByRole('tab', { name: /Bookings/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('region', { name: 'On this flight' })).toBeInTheDocument();
});

it('closes an editor left open when the browser goes back to another flight, so neither can overwrite the other', () => {
  show('tr-lisbon/flight/bk-lisbon-1');
  fireEvent.click(screen.getByRole('link', { name: 'LIS → EWR' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  expect(screen.getByRole('dialog', { name: 'Edit flight' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Browser back', hidden: true }));
  expect(screen.getByRole('heading', { level: 3, name: 'EWR → LIS' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('says so when the flight is not on the trip', () => {
  show('tr-lisbon/flight/bk-gone');
  expect(screen.getByText('This flight is not on the trip any more.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'All bookings' }));
  expect(screen.queryByText('This flight is not on the trip any more.')).not.toBeInTheDocument();
});

it('switches the itinerary between its days and who lands when (#81)', async () => {
  show('tr-lisbon');
  fireEvent.click(screen.getByRole('tab', { name: /Itinerary/ }));
  fireEvent.click(screen.getByRole('radio', { name: 'Arrivals' }));
  expect(await screen.findByRole('region', { name: /^6:25\sAM$/ })).toHaveTextContent('Everyone lands together.');
  fireEvent.click(screen.getByRole('radio', { name: 'Days' }));
  expect(screen.getByText('Day 1 of 10 · Fly to Lisbon')).toBeInTheDocument();
});

it('adds to a planned day and to an empty one, and shows it in its place (#82)', async () => {
  show('tr-lisbon');
  fireEvent.click(screen.getByRole('tab', { name: /Itinerary/ }));
  const add = async (title: string, time: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Add to this day' }));
    fireEvent.change(screen.getByLabelText('What'), { target: { value: title } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: time } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(title)).toBeInTheDocument();
  };
  await add('Lunch', '12:30');
  const rows = screen.getAllByRole('listitem').map((li) => li.textContent);
  expect(rows[0]).toContain('Lunch');
  expect(rows[1]).toContain('Leave for the airport');
  for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
  expect(screen.getByText('Nothing planned for this day')).toBeInTheDocument();
  await add('Beach', '');
  expect(screen.getByRole('region', { name: 'Not placed in the order' })).toHaveTextContent('Beach');
});
