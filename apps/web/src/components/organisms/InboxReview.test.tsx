import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRAVELERS, TRIPS } from '../../lib/data';
import { fail, ok, type Result } from '../../lib/result';
import { readFlight } from '../../storybook/inbox';
import type { Booking, InboxItem, ParsedInbox } from '../../lib/types';

const saveBookings = vi.fn<(tripId: string, bookings: Booking[]) => Promise<Result<void>>>();
const removeInboxItem = vi.fn<(id: string) => Promise<Result<void>>>();
vi.mock('../../app/AppContext', () => ({
  useApp: () => ({ trips: TRIPS, travelers: TRAVELERS, saveBookings, removeInboxItem, notify: vi.fn() }),
}));

import { InboxReview } from './InboxReview';

const onFiled = vi.fn();
const onDiscarded = vi.fn();
const base = readFlight();
const open = (parsed: Partial<ParsedInbox> = {}, over: Partial<InboxItem> = {}) =>
  render(<InboxReview item={{ ...base, parsed: { ...base.parsed!, ...parsed }, ...over }} onFiled={onFiled} onDiscarded={onDiscarded} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const block = (name: string) => within(screen.getByRole('region', { name }));
const [one, two] = base.parsed!.segments!;
const offline = fail('offline', 'There’s no connection.');

beforeEach(() => {
  saveBookings.mockReset().mockResolvedValue(ok(undefined));
  removeInboxItem.mockReset().mockResolvedValue(ok(undefined));
  onFiled.mockReset();
  onDiscarded.mockReset();
});

describe('InboxReview (#84)', () => {
  it('shows the email, its segments, the travelers it names and the trip it fits, and files exactly that', async () => {
    open();
    expect(screen.getByRole('heading', { name: base.subject })).toHaveFocus();
    expect(screen.getByText(/online@booking.lufthansa.com/)).toBeInTheDocument();
    expect((await screen.findAllByText(/Frankfurt/)).length).toBeGreaterThan(0);
    expect(block('What we read').getByText('K8WQ3Z')).toBeInTheDocument();
    expect(block('Travelers').getByText('Quincy')).toBeInTheDocument();
    expect(screen.getByLabelText('File it under')).toHaveValue('tr-lisbon');
    expect(screen.getByText('93% match')).toBeInTheDocument();
    press('File to trip');
    await waitFor(() => expect(onFiled).toHaveBeenCalledWith('tr-lisbon'));
    expect(saveBookings).toHaveBeenCalledWith('tr-lisbon', [expect.objectContaining({ title: 'Newark to Lisbon', segments: [one, two], travelers: undefined })]);
    expect(removeInboxItem).toHaveBeenCalledWith(base.id);
  });

  it('files for the travelers picked, and says which names are nobody on the trip', async () => {
    open({ passengers: ['EMERSON/QUINCY', 'EMERSON/BLAKE'] });
    expect(block('Travelers').getByText(/EMERSON\/BLAKE/)).toBeInTheDocument();
    expect(block('Travelers').queryByText('Maren')).not.toBeInTheDocument();
    press('Change who is on this booking');
    fireEvent.click(screen.getByRole('checkbox', { name: /Maren/ }));
    press('Done');
    expect(await block('Travelers').findByText('Maren')).toBeInTheDocument();
    press('File to trip');
    await waitFor(() => expect(saveBookings.mock.calls[0][1][0].travelers).toBeUndefined());
  });

  it('files for everyone when the email names nobody', () => {
    open({ passengers: undefined });
    expect(block('Travelers').getByText('The email names nobody, so this is for everyone on the trip.')).toBeInTheDocument();
  });

  it('never files euros as dollars, and keeps a cost that was typed only for a trip in its currency', async () => {
    open({ cost: 84, currency: 'EUR' });
    expect(block('What we read').getByText('€84')).toBeInTheDocument();
    expect(block('What we read').getByText(/The trip is in USD/)).toBeInTheDocument();
    press('Edit details');
    fireEvent.change(screen.getByLabelText('Cost in USD'), { target: { value: '91' } });
    press('Done');
    expect(await block('What we read').findByText('$91')).toBeInTheDocument();
    press('File to trip');
    await waitFor(() => expect(saveBookings.mock.calls[0][1][0].cost).toBe(91));
  });

  it('goes back to the email’s cost for a trip in another currency than the one it was typed for', async () => {
    TRIPS.push({ ...TRIPS[0], id: 'tr-eur', destination: 'Porto', budget_currency: 'EUR', stage: 'planning' });
    const back = { ...two, id: 'back', from: 'LIS', to: 'EWR', departs: { local: '2026-09-20T12:00', zone: 'Europe/Lisbon' }, arrives: { local: '2026-09-20T15:00', zone: 'America/New_York' } };
    open({ cost: 84, currency: 'EUR', segments: [one, two, back] });
    press('Edit details');
    fireEvent.change(screen.getByLabelText('Cost in USD'), { target: { value: '91' } });
    press('Done');
    await block('What we read').findByText('$91');
    fireEvent.change(screen.getByLabelText('File it under'), { target: { value: 'tr-eur' } });
    expect(block('What we read').getByText('€84')).toBeInTheDocument();
    press('File to trip');
    await waitFor(() => expect(saveBookings.mock.calls[0][1].map((x) => x.cost)).toEqual([84, 0]));
  });

  it('needs a trip when none was suggested', async () => {
    open({}, { suggested_trip: undefined });
    expect(button('File to trip')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('File it under'), { target: { value: 'tr-iceland' } });
    expect(screen.queryByText(/% match/)).not.toBeInTheDocument();
    press('File to trip');
    await waitFor(() => expect(onFiled).toHaveBeenCalledWith('tr-iceland'));
  });

  it('says nothing was filed when the save fails, and files on a second press', async () => {
    saveBookings.mockResolvedValueOnce(offline);
    open();
    press('File to trip');
    expect(await screen.findByText('Not filed. There’s no connection.')).toBeInTheDocument();
    expect(screen.getByText(/still in your inbox and nothing was added/)).toBeInTheDocument();
    expect(removeInboxItem).not.toHaveBeenCalled();
    press('File to trip');
    await waitFor(() => expect(onFiled).toHaveBeenCalled());
  });

  it('does not file twice when only clearing the inbox failed', async () => {
    removeInboxItem.mockResolvedValueOnce(offline);
    open();
    press('File to trip');
    expect(await screen.findByText('Filed, but the email is still in your inbox')).toBeInTheDocument();
    press('Clear it from the inbox');
    await waitFor(() => expect(onFiled).toHaveBeenCalledWith('tr-lisbon'));
    expect(saveBookings).toHaveBeenCalledTimes(1);
  });

  it('says so when an email could not be discarded', async () => {
    removeInboxItem.mockResolvedValueOnce(offline);
    open();
    press('Discard');
    expect(await screen.findByText('Not discarded. There’s no connection.')).toBeInTheDocument();
    expect(onDiscarded).not.toHaveBeenCalled();
  });

  it('waits while the email is being read', () => {
    open({}, { parsed: null, status: 'parsing' });
    expect(screen.getByText('Reading the email')).toBeInTheDocument();
    expect(button('File to trip')).toBeDisabled();
  });

  it('has nothing to file from an email it could not read, and passes on why', () => {
    open({}, { parsed: null, status: 'needs_review', note: 'The reply was cut off.' });
    expect(screen.getByText('We couldn’t read this email')).toBeInTheDocument();
    expect(screen.getByText(/The reply was cut off\./)).toBeInTheDocument();
    expect(button('File to trip')).toBeDisabled();
  });

  it('says what the email did not give', () => {
    open({ confirmation: null, cost: 0 });
    expect(block('What we read').getAllByText('Not given')).toHaveLength(2);
  });

  it('does not file a hotel’s cost in another currency', () => {
    open({ type: 'lodging', title: 'Hotel', segments: undefined, currency: 'EUR' });
    expect(block('What we read').getByText('The trip is in USD, so this cost is not filed.')).toBeInTheDocument();
  });

  it('files a hotel as it was read', async () => {
    open({ type: 'lodging', title: 'Riad Dar Anika', dates: 'Oct 22 – 26', segments: undefined, passengers: undefined }, { note: 'Saved listing', suggested_trip: 'tr-lisbon' });
    expect(block('What we read').getByText('Riad Dar Anika')).toBeInTheDocument();
    expect(screen.getByText('Saved listing')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    press('File to trip');
    await waitFor(() => expect(saveBookings).toHaveBeenCalledWith('tr-lisbon', [expect.objectContaining({ category: 'lodging', notes: 'Oct 22 – 26' })]));
  });
});
