import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { INBOX, TRAVELERS, TRIPS, TRIP_DETAILS } from '../../lib/data';
import { ok } from '../../lib/result';
import type { InboxItem } from '../../lib/types';

const app = vi.hoisted(() => ({
  inbox: [] as InboxItem[], loading: false, trips: [] as unknown[], tripDetails: {}, travelers: [] as unknown[],
  saveBookings: vi.fn(), removeInboxItem: vi.fn(), notify: vi.fn(),
}));
vi.mock('../../app/AppContext', () => ({ useApp: () => app }));

import { InboxReviewPage } from './InboxReviewPage';

const at = (id: string) => (
  <MemoryRouter initialEntries={[`/app/inbox/${id}`]}>
    <Routes>
      <Route path="/app/inbox" element={<p>The inbox</p>} />
      <Route path="/app/inbox/:itemId" element={<InboxReviewPage />} />
      <Route path="/app/trip/:tripId" element={<p>The trip</p>} />
    </Routes>
  </MemoryRouter>
);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  Object.assign(app, { inbox: INBOX, loading: false, trips: TRIPS, tripDetails: TRIP_DETAILS, travelers: TRAVELERS });
  app.saveBookings.mockReset().mockResolvedValue(ok(undefined));
  app.removeInboxItem.mockReset().mockResolvedValue(ok(undefined));
  app.notify.mockReset();
});

describe('InboxReviewPage (#84)', () => {
  it('opens the trip once the email is filed, and says where it went', async () => {
    render(at('in-5'));
    press('File to trip');
    expect(await screen.findByText('The trip')).toBeInTheDocument();
    expect(app.notify).toHaveBeenCalledWith('Filed to Lisbon.');
  });

  it('goes back to the inbox once it is discarded', async () => {
    render(at('in-5'));
    press('Discard');
    expect(await screen.findByText('The inbox')).toBeInTheDocument();
    expect(app.notify).toHaveBeenCalledWith('Discarded.');
  });

  it('takes the suggested trip when an email it was waiting for has been read', async () => {
    const { rerender } = render(at('in-5'));
    app.inbox = [{ ...INBOX[4], status: 'parsing', parsed: null, suggested_trip: undefined }];
    rerender(at('in-5'));
    expect(screen.getByRole('button', { name: 'File to trip' })).toBeDisabled();
    app.inbox = INBOX;
    rerender(at('in-5'));
    await waitFor(() => expect(screen.getByLabelText('File it under')).toHaveValue('tr-lisbon'));
  });

  it('says so when the email is not in the inbox, and waits while the inbox loads', () => {
    app.loading = true;
    const { rerender } = render(at('gone'));
    expect(screen.getByRole('status')).toHaveTextContent('Loading the email');
    app.loading = false;
    rerender(at('gone'));
    expect(screen.getByText('Not in the inbox.')).toBeInTheDocument();
  });
});
