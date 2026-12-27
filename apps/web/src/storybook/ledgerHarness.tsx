import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp, type InitialAppData } from '../app/AppContext';
import { NoticeRegion } from '../components/molecules/NoticeRegion';
import { TripDetailPage } from '../components/pages/TripDetailPage';
import { fixtureTrip } from './fixtures';

/*
 * For the tests of the Budget tab (#95, #96, #97): the real trip page on the
 * real app state, opened on one of the tab's views, with the app's confirmations.
 */

/** A dollar trip with Quincy, Maren, Ezra and Dev on it. */
export const trip = { ...fixtureTrip('tr-lisbon'), travelers: ['t1', 't2', 't3', 't5'] };

function Notice() {
  return <NoticeRegion message={useApp().notice} />;
}

/** Renders the trip page on some data and opens the Budget tab on a view. */
export function showLedger(initial: InitialAppData, view = 'Expenses') {
  render(
    <MemoryRouter initialEntries={[`/app/trip/${trip.id}`]}>
      <AppProvider initial={{ trips: [trip], settlements: [], ...initial }}>
        <Routes><Route path="/app/trip/:tripId" element={<TripDetailPage />} /></Routes>
        <Notice />
      </AppProvider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('tab', { name: /Budget/ }));
  choose(view);
}

/** Presses the button with this name. */
export function press(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }));
}

/** Picks one option of a switch, such as a view of the Budget tab or a way to split. */
export function choose(name: string) {
  fireEvent.click(screen.getByRole('radio', { name }));
}

/** Presses a button inside a named group, for a name that is on the page more than once. */
export function pressIn(group: string, name: string) {
  fireEvent.click(within(screen.getByRole('group', { name: group })).getByRole('button', { name }));
}

/** An expense's row, by anything in it. */
export function row(name: RegExp) {
  return screen.getByRole('button', { name });
}
