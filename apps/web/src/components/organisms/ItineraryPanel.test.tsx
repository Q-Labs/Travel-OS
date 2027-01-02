import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../app/AppContext';
import { TRAVELERS, TRIPS } from '../../lib/data';
import type { Trip, TripDetail } from '../../lib/types';
import { arrivalFlights, arrivalVan } from '../../storybook/arrivals';
import { ItineraryPanel } from './ItineraryPanel';

const trip: Trip = { ...TRIPS.find((t) => t.id === 'tr-lisbon')!, travelers: ['t1', 't2', 't5'], start_date: '2026-09-12', end_date: '2026-09-14' };
const date = '2026-09-13';
const detail: Pick<TripDetail, 'itinerary' | 'bookings'> = {
  bookings: [...arrivalFlights, arrivalVan],
  itinerary: [{ day: 2, date, summary: 'Arrive Lisbon', activities: [{ title: 'Pastries' }, { title: 'Castle', time: '16:00' }] }],
};
const show = (over: Partial<typeof detail> = {}, on = trip, today = new Date(2026, 3, 20)) =>
  render(<AppProvider><ItineraryPanel trip={on} detail={{ ...detail, ...over }} travelers={TRAVELERS} today={today} /></AppProvider>, { wrapper: MemoryRouter });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const heading = () => screen.getByRole('heading', { level: 4 });

describe('ItineraryPanel (#82)', () => {
  it('opens on the first day and steps through the trip a day at a time', () => {
    show();
    expect(heading()).toHaveTextContent('Sat, Sep 12');
    expect(screen.getByText('Day 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous day' })).toBeDisabled();
    press('Next day');
    expect(heading()).toHaveTextContent('Sun, Sep 13');
    expect(screen.getByText('Day 2 of 3 · Arrive Lisbon')).toBeInTheDocument();
    press('Next day');
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();
    expect(screen.getByText('Nothing planned for this day')).toBeInTheDocument();
    press('Previous day');
    expect(heading()).toHaveTextContent('Sun, Sep 13');
  });

  it('puts what has no time under its own heading, after the day in order', () => {
    show();
    press('Next day');
    const [timed, apart] = screen.getAllByRole('list');
    expect(within(timed).getAllByRole('listitem')).toHaveLength(6);
    expect(within(timed).getAllByRole('listitem').pop()).toHaveTextContent('Castle');
    const section = screen.getByRole('region', { name: 'Not placed in the order' });
    expect(section).toContainElement(apart);
    expect(apart).toHaveTextContent('Pastries');
  });

  it('knows who is where: a time is not placed while travelers are in two zones', () => {
    // At 8:00 on the 13th Quincy has landed in Lisbon, and Maren has yet to leave Toronto.
    show({ bookings: [arrivalFlights[0], { ...arrivalFlights[1], segments: [{ ...arrivalFlights[1].segments![0], departs: { local: '2026-09-13T09:00', zone: 'America/Toronto' }, arrives: { local: '2026-09-13T21:00', zone: 'Europe/Lisbon' } }] }],
      itinerary: [{ day: 2, date, summary: '', activities: [{ title: 'Breakfast', time: '08:00' }] }] });
    press('Next day');
    expect(screen.getByRole('region', { name: 'Not placed in the order' })).toHaveTextContent('Breakfast');
  });

  it('opens on today during the trip', () => {
    show({}, trip, new Date(2026, 8, 13));
    expect(heading()).toHaveTextContent('Sun, Sep 13');
  });

  it('shows a day outside the trip’s dates without a number', () => {
    show({ itinerary: [{ day: 9, date: '2026-09-20', summary: '', activities: [{ title: 'Rest' }] }], bookings: [] }, { ...trip, start_date: null });
    expect(heading()).toHaveTextContent('Sun, Sep 20');
    expect(screen.queryByText(/^Day /)).not.toBeInTheDocument();
  });

  it('offers to add to a day, and adding nothing changes nothing', () => {
    show();
    press('Add to this day');
    expect(screen.getByRole('dialog', { name: 'Add to Sat, Sep 12' })).toBeInTheDocument();
    press('Cancel');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens something on the day to change or remove it, whether it has a time or not (#262)', () => {
    show();
    press('Next day');
    press('Edit Castle');
    expect(screen.getByRole('dialog', { name: 'Edit Sun, Sep 13' })).toBeInTheDocument();
    press('Cancel');
    press('Edit Pastries');
    expect(screen.getByLabelText('What')).toHaveValue('Pastries');
    press('Cancel');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says what would bring days when there are none', () => {
    show({ itinerary: [], bookings: [] }, { ...trip, start_date: null, end_date: null });
    expect(screen.getByText('No days yet')).toBeInTheDocument();
  });

  it('switches to who lands when, and back to the same day', async () => {
    show();
    press('Next day');
    fireEvent.click(screen.getByRole('radio', { name: 'Arrivals' }));
    expect(await screen.findByText(/in 2 arrival windows/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Days' }));
    expect(heading()).toHaveTextContent('Sun, Sep 13');
  });
});
