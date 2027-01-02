import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRIPS, TRIP_DETAILS } from '../../lib/data';
import { fail, ok, type Result } from '../../lib/result';
import type { Booking } from '../../lib/types';

const saveBookings = vi.fn<(tripId: string, flights: Booking[]) => Promise<Result<void>>>();
const notify = vi.fn();
vi.mock('../../app/AppContext', () => ({ useApp: () => ({ saveBookings, notify }) }));
vi.mock('../../lib/airports', async (original) => {
  const real = await original<typeof import('../../lib/airports')>();
  return { ...real, loadAirports: vi.fn(real.loadAirports) };
});

import { loadAirports } from '../../lib/airports';
import { FlightEditor } from './FlightEditor';

const trip = TRIPS.find((t) => t.id === 'tr-lisbon')!;
const [flight] = TRIP_DETAILS['tr-lisbon'].bookings;
const onClose = vi.fn();
const open = (booking?: Booking) => render(<FlightEditor trip={trip} flight={booking} onClose={onClose} />);
const group = (name: string) => within(screen.getByRole('group', { name }));
const type = (name: string, fields: Record<string, string>) => {
  for (const [label, value] of Object.entries(fields)) fireEvent.change(group(name).getByLabelText(label), { target: { value } });
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const sent = () => saveBookings.mock.calls[0][1];

beforeEach(() => {
  saveBookings.mockReset().mockResolvedValue(ok(undefined));
  notify.mockReset();
  onClose.mockReset();
});

describe('FlightEditor (#80)', () => {
  it('saves a connection and a return flight', async () => {
    open();
    type('Segment 1', { 'Flight number': 'LH 471', From: 'YYZ', To: 'FRA' });
    press('Add a connection');
    type('Segment 2', { 'Flight number': 'LH 1166', To: 'LIS' });
    press('Add a return flight');
    expect(screen.queryByRole('button', { name: 'Add a return flight' })).not.toBeInTheDocument();
    expect(group('Return segment 1').getByLabelText('From')).toHaveValue('LIS');
    type('Return segment 1', { 'Flight number': 'AC 821' });
    fireEvent.change(screen.getByLabelText('Airline'), { target: { value: 'Lufthansa' } });
    fireEvent.change(screen.getByLabelText('Confirmation code'), { target: { value: '6QZ4RN' } });
    fireEvent.change(screen.getByLabelText('Cost in USD'), { target: { value: '918' } });
    press('Save flight');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saveBookings).toHaveBeenCalledWith('tr-lisbon', expect.anything());
    expect(sent()).toMatchObject([
      { title: 'Toronto to Lisbon', vendor: 'Lufthansa', confirmation: '6QZ4RN', cost: 918, segments: [{ from: 'YYZ' }, { from: 'FRA', to: 'LIS' }] },
      { title: 'Lisbon to Toronto', cost: 0, segments: [{ carrier: 'AC', number: '821' }] },
    ]);
    expect(notify).toHaveBeenCalledWith('Saved.');
  });

  it('lists every problem, moves focus to the list, and keeps what was typed', async () => {
    open(flight);
    type('Segment 1', { 'Flight number': '', 'Arrival date': '2026-09-12' });
    press('Save flight');
    const summary = await screen.findByText('2 things need fixing before this can be saved');
    expect(summary.closest('[tabindex="-1"]')).toHaveFocus();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Segment 1: Enter the flight number, for example LH 471.',
      'Segment 1: Arrival is before departure. Check the dates and times.',
    ]);
    expect(group('Segment 1').getByLabelText('Flight number')).toBeInvalid();
    expect(group('Segment 1').getByLabelText('From')).toHaveValue('EWR');
    expect(saveBookings).not.toHaveBeenCalled();
    type('Segment 1', { 'Flight number': 'TP 202' });
    expect(screen.getByText('1 thing needs fixing before this can be saved')).toBeInTheDocument();
  });

  it('stays open with everything typed when the save does not go through, and saves the same flight next time', async () => {
    saveBookings.mockResolvedValueOnce(fail('offline', "There's no connection."));
    open();
    type('Segment 1', { 'Flight number': 'TP 1', From: 'LIS', To: 'XQP' });
    press('Save flight');
    expect(await screen.findByText("Not saved. There's no connection.")).toBeInTheDocument();
    expect(group('Segment 1').getByLabelText('To')).toHaveValue('XQP');
    expect(onClose).not.toHaveBeenCalled();
    press('Save flight');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [[, [first]], [, [second]]] = saveBookings.mock.calls;
    expect(second).toEqual(first);
  });

  it('does not save without the airport list, because every time would lose its zone', async () => {
    vi.mocked(loadAirports).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    open(flight);
    press('Save flight');
    expect(await screen.findByText('Not saved. The airport list didn’t load. Check your connection and try again.')).toBeInTheDocument();
    expect(saveBookings).not.toHaveBeenCalled();
    press('Save flight');
    await waitFor(() => expect(sent()).toEqual([flight]));
  });

  it('saves nothing when it is closed while the airport list is still on its way', async () => {
    const list = await loadAirports();
    let arrive: (index: typeof list) => void = () => {};
    vi.mocked(loadAirports).mockReturnValue(new Promise((done) => { arrive = done; }));
    const { unmount } = open(flight);
    press('Save flight');
    unmount();
    await act(async () => arrive(list));
    vi.mocked(loadAirports).mockResolvedValue(list);
    expect(saveBookings).not.toHaveBeenCalled();
  });

  it('saves what was typed while the airport list was on its way, and can’t be sent twice meanwhile', async () => {
    const list = await loadAirports();
    let arrive: (index: typeof list) => void = () => {};
    vi.mocked(loadAirports).mockReturnValue(new Promise((done) => { arrive = done; }));
    open(flight);
    press('Save flight');
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Airline'), { target: { value: 'TAP' } });
    vi.mocked(loadAirports).mockResolvedValue(list);
    await act(async () => arrive(list));
    await waitFor(() => expect(sent()).toEqual([{ ...flight, vendor: 'TAP' }]));
  });

  it('asks for a cost that can be read', async () => {
    open(flight);
    fireEvent.change(screen.getByLabelText('Cost in USD'), { target: { value: 'free' } });
    press('Save flight');
    expect(await screen.findByRole('listitem')).toHaveTextContent(/^Enter the cost as a number, such as 918\.$/);
    expect(screen.getByLabelText('Cost in USD')).toBeInvalid();
  });

  it('removes a segment, and has no way to remove the first', () => {
    open();
    press('Add a connection');
    expect(screen.queryByRole('button', { name: 'Remove segment 1' })).not.toBeInTheDocument();
    press('Remove segment 2');
    expect(screen.queryByRole('group', { name: 'Segment 2' })).not.toBeInTheDocument();
  });

  it('closes on Cancel without saving', () => {
    open(flight);
    expect(screen.getByRole('dialog', { name: 'Edit flight' })).toBeInTheDocument();
    press('Cancel');
    expect(onClose).toHaveBeenCalled();
    expect(saveBookings).not.toHaveBeenCalled();
  });

  it('hands the flights of an email back instead of saving them (#84)', async () => {
    const onApply = vi.fn();
    const back = TRIP_DETAILS['tr-lisbon'].bookings[1];
    render(<FlightEditor trip={trip} read={[flight, back]} onApply={onApply} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'Edit details' })).toBeInTheDocument();
    type('Return segment 1', { 'Departure time': '14:10' });
    press('Done');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onApply).toHaveBeenCalledWith([flight, { ...back, segments: [{ ...back.segments![0], departs: { local: '2026-09-21T14:10', zone: 'Europe/Lisbon' } }] }]);
    expect(saveBookings).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});
