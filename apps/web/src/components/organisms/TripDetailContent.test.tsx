import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EXPENSES, SETTLEMENTS, TRIPS, TRIP_DETAILS } from '../../lib/data';
import { ledgerFor } from '../../lib/ledger';
import type { Trip } from '../../lib/types';
import { TripDetailContent } from './TripDetailContent';

// The Overview tab renders DestinationBlurb and BudgetConversion, which would
// otherwise reach out to Wikipedia and Frankfurter.
vi.mock('../../lib/clients/wikipedia', () => ({
  fetchDestinationSummary: vi.fn().mockResolvedValue(null),
}));
vi.mock('../../lib/clients/frankfurter', () => ({
  fetchRates: vi.fn().mockResolvedValue(null),
}));

// Lisbon is the fixture trip that has a detail row.
const trip: Trip = { ...(TRIPS.find((t) => t.id === 'tr-lisbon') as Trip), notes: 'Original notes' };
const detail = TRIP_DETAILS['tr-lisbon'];
const updateTrip = vi.fn();

beforeEach(() => {
  updateTrip.mockReset();
  window.localStorage.clear();
});

function renderContent() {
  render(
    <MemoryRouter>
      <TripDetailContent
        trip={trip}
        tripId={trip.id}
        detail={detail}
        ledger={ledgerFor(trip, EXPENSES, SETTLEMENTS)}
        today={new Date(2026, 3, 20)}
        travelers={[]}
        updateTrip={updateTrip}
        togglePacked={vi.fn()}
        toggleBookingStatus={vi.fn()}
      />
    </MemoryRouter>,
  );
  return screen.getByLabelText('Trip notes');
}

describe('TripDetailContent notes', () => {
  it('saves notes that changed when the field loses focus', () => {
    const notes = renderContent();
    fireEvent.change(notes, { target: { value: 'Book the tram pass' } });
    fireEvent.blur(notes);
    expect(updateTrip).toHaveBeenCalledWith(trip.id, { notes: 'Book the tram pass' });
  });

  it('saves a revert made while the first save is still pending, so the last edit is the one kept', () => {
    // The trip prop still holds the confirmed text, because a signed-in change
    // shows only once the server answers. Going back to it must still be sent.
    const notes = renderContent();
    fireEvent.change(notes, { target: { value: 'Book the tram pass' } });
    fireEvent.blur(notes);
    fireEvent.change(notes, { target: { value: 'Original notes' } });
    fireEvent.blur(notes);
    expect(updateTrip).toHaveBeenCalledTimes(2);
    expect(updateTrip).toHaveBeenLastCalledWith(trip.id, { notes: 'Original notes' });
  });

  it('sends the same text again while it is still not confirmed, so a failed save can be retried', () => {
    const notes = renderContent();
    fireEvent.change(notes, { target: { value: 'Book the tram pass' } });
    fireEvent.blur(notes);
    fireEvent.blur(notes);
    expect(updateTrip).toHaveBeenCalledTimes(2);
  });

  it('does not write notes that did not change', () => {
    const notes = renderContent();
    fireEvent.blur(notes);
    expect(updateTrip).not.toHaveBeenCalled();
  });
});

describe('TripDetailContent tab strip', () => {
  const tabs = () => screen.getAllByRole('tab');
  const selected = () => tabs().filter((t) => t.getAttribute('aria-selected') === 'true');

  it('has one tab stop, and the arrow keys move the selection and the focus', () => {
    renderContent();
    expect(tabs().filter((t) => t.tabIndex === 0)).toHaveLength(1);
    const strip = screen.getByRole('tablist');
    const first = tabs()[0];
    fireEvent.keyDown(strip, { key: 'ArrowRight' });
    expect(selected()).toEqual([tabs()[1]]);
    expect(tabs()[1]).toHaveFocus();
    fireEvent.keyDown(strip, { key: 'ArrowLeft' });
    expect(selected()).toEqual([first]);
    // Left from the first wraps to the last, right from the last wraps back.
    fireEvent.keyDown(strip, { key: 'ArrowLeft' });
    expect(selected()).toEqual([tabs()[tabs().length - 1]]);
    fireEvent.keyDown(strip, { key: 'ArrowRight' });
    expect(selected()).toEqual([first]);
  });

  // The strip is wider than a phone, so a tab chosen at its edge can be half out of view.
  it('brings the chosen tab fully into view', () => {
    renderContent();
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    fireEvent.click(tabs()[1]);
    expect(scroll.mock.contexts.slice(-1)[0]).toBe(tabs()[1]);
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest', inline: 'nearest' });
  });

  it('names the panel after the tab that shows it', () => {
    renderContent();
    fireEvent.click(tabs()[1]);
    expect(screen.getByRole('tabpanel', { name: /Itinerary/ })).toBeInTheDocument();
  });

  it('Home and End jump to the ends, and other keys do nothing', () => {
    renderContent();
    const strip = screen.getByRole('tablist');
    fireEvent.keyDown(strip, { key: 'End' });
    expect(selected()).toEqual([tabs()[tabs().length - 1]]);
    fireEvent.keyDown(strip, { key: 'Home' });
    expect(selected()).toEqual([tabs()[0]]);
    fireEvent.keyDown(strip, { key: 'a' });
    expect(selected()).toEqual([tabs()[0]]);
  });
});
