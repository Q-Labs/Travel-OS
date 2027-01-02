import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRAVELERS, TRIPS } from '../../lib/data';
import { fail, ok, type Result } from '../../lib/result';
import type { Booking } from '../../lib/types';

const saveBookings = vi.fn<(tripId: string, bookings: Booking[]) => Promise<Result<void>>>();
const notify = vi.fn();
vi.mock('../../app/AppContext', () => ({ useApp: () => ({ saveBookings, notify }) }));

import { BookingTravelersSheet } from './BookingTravelersSheet';

const trip = { ...TRIPS.find((t) => t.id === 'tr-lisbon')!, travelers: ['t1', 't2', 't5'] };
const van: Booking = { id: 'bk-7', category: 'transport', title: 'Airport van', status: 'done', cost: 90, travelers: ['t1', 't5'] };
const onClose = vi.fn();
const open = (booking: Partial<Booking> = {}, on = trip) =>
  render(<BookingTravelersSheet trip={on} booking={{ ...van, ...booking }} travelers={TRAVELERS} onClose={onClose} />);
const ticked = () => (screen.getAllByRole('checkbox') as HTMLInputElement[]).filter((c) => c.checked).map((c) => c.getAttribute('aria-label') ?? c.closest('label')?.textContent);
const tick = (name: string | RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
  saveBookings.mockReset().mockResolvedValue(ok(undefined));
  notify.mockReset();
  onClose.mockReset();
});

describe('BookingTravelersSheet (#78)', () => {
  it('opens with the booking’s travelers ticked, and saves the ones left', async () => {
    open();
    expect(screen.getByRole('dialog', { name: 'Who is on this booking?' })).toHaveTextContent('Airport van');
    expect(ticked()).toHaveLength(2);
    tick(/Dev/);
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saveBookings).toHaveBeenCalledWith('tr-lisbon', [{ ...van, travelers: ['t1'] }]);
    expect(notify).toHaveBeenCalledWith('Saved.');
  });

  it('saves everyone as nobody in particular, so a traveler added to the trip later is on it too', async () => {
    open();
    tick(/^Everyone/);
    expect(ticked()).toHaveLength(4);
    save();
    await waitFor(() => expect(saveBookings).toHaveBeenCalledWith('tr-lisbon', [{ ...van, travelers: undefined }]));
  });

  it('needs at least one traveler', () => {
    open({ travelers: undefined });
    expect(ticked()).toHaveLength(4);
    tick(/^Everyone/);
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one traveler.');
    expect(saveBookings).not.toHaveBeenCalled();
    tick(/Quincy/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the ticks when the save does not go through', async () => {
    saveBookings.mockResolvedValue(fail('offline', "There's no connection."));
    open();
    tick(/Dev/);
    save();
    expect(await screen.findByText("Not saved. There's no connection.")).toBeInTheDocument();
    expect(ticked()).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('offers someone who is on the booking but no longer on the trip', () => {
    open({ travelers: ['t1', 't3'] });
    expect(screen.getAllByRole('checkbox')).toHaveLength(5);
  });

  it('offers everyone on the account when the trip has nobody on it yet', () => {
    open({ travelers: undefined }, { ...trip, travelers: [] });
    expect(screen.getAllByRole('checkbox')).toHaveLength(TRAVELERS.length + 1);
    expect(ticked()).toHaveLength(0);
  });

  it('hands the travelers back instead of saving them, for a booking that is not on the trip yet (#84)', async () => {
    const onApply = vi.fn();
    render(<BookingTravelersSheet trip={trip} booking={van} travelers={TRAVELERS} onApply={onApply} onClose={onClose} />);
    tick(/Dev/);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onApply).toHaveBeenCalledWith(['t1']);
    expect(saveBookings).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});
