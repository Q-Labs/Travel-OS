import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, ok, type Result } from '../../lib/result';
import type { Trip } from '../../lib/types';

const addTrip = vi.fn<(trip: Trip) => Promise<Result<void>>>();
const setShowModal = vi.fn();
const notify = vi.fn();

vi.mock('../../app/AppContext', () => ({
  useApp: () => ({ addTrip, setShowModal, notify, travelers: [{ id: 't1', name: 'Quincy', relationship: 'self', initials: 'Q' }] }),
}));
vi.mock('../../lib/clients/openMeteo', () => ({ geocode: vi.fn().mockResolvedValue(null) }));

import { AddTripModal } from './AddTripModal';

/** Fills the three steps and stops on the last one, with the Add trip button showing. */
function fillAndReachLastStep() {
  fireEvent.change(screen.getByPlaceholderText(/Kyoto, Patagonia/i), { target: { value: 'Lisbon' } });
  fireEvent.change(screen.getByPlaceholderText(/Japan/i), { target: { value: 'Portugal' } });
  fireEvent.click(screen.getByRole('button', { name: /Next/i }));
  fireEvent.click(screen.getByRole('button', { name: /^Couple$/i }));
  fireEvent.click(screen.getByRole('button', { name: /Next/i }));
  fireEvent.change(screen.getByLabelText(/Rough budget/i), { target: { value: '3000' } });
}

beforeEach(() => {
  addTrip.mockReset();
  setShowModal.mockReset();
  notify.mockReset();
});

describe('AddTripModal when the save does not go through (#73)', () => {
  it('stays open with everything typed, says why inside the sheet, and saves on the same button', async () => {
    addTrip
      .mockResolvedValueOnce(fail('offline', "There's no connection."))
      .mockResolvedValueOnce(ok(undefined));
    render(<AddTripModal />);
    fillAndReachLastStep();

    fireEvent.click(screen.getByRole('button', { name: 'Add trip' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Not saved. There's no connection.");
    expect(setShowModal).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Rough budget/i)).toHaveValue(3000);

    fireEvent.click(screen.getByRole('button', { name: 'Add trip' }));
    await waitFor(() => expect(setShowModal).toHaveBeenCalledWith(false));
    expect(notify).toHaveBeenCalledWith('Saved.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sends the same trip id on every press, so a lost reply cannot save two trips', async () => {
    addTrip
      .mockResolvedValueOnce(fail('offline', "There's no connection."))
      .mockResolvedValueOnce(ok(undefined));
    render(<AddTripModal />);
    fillAndReachLastStep();
    fireEvent.click(screen.getByRole('button', { name: 'Add trip' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Add trip' }));
    await waitFor(() => expect(addTrip).toHaveBeenCalledTimes(2));
    const [first, second] = addTrip.mock.calls.map(([trip]) => trip);
    expect(first.id).toMatch(/^tr-[0-9a-f-]{36}$/);
    expect(second.id).toBe(first.id);
  });

  it('shows the server\u2019s own reason when it is not a lost connection, and is busy while saving', async () => {
    let finish: (r: Result<void>) => void = () => {};
    addTrip.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    render(<AddTripModal />);
    fillAndReachLastStep();
    fireEvent.click(screen.getByRole('button', { name: 'Add trip' }));
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled();
    finish(fail('write_failed', 'Row refused.'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Row refused.');
  });
});
