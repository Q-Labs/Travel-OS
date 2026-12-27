import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, ok, type Result } from '../../lib/result';
import type { Traveler } from '../../lib/types';

const saveTraveler = vi.fn<(t: Traveler) => Promise<Result<void>>>();
const removeTraveler = vi.fn<(id: string) => Promise<Result<void>>>();
const notify = vi.fn();

vi.mock('../../app/AppContext', () => ({
  useApp: () => ({ saveTraveler, removeTraveler, notify, trips: [], tripDetails: {}, expenses: [], settlements: [], unreadableDetails: 0 }),
}));

import { RemoveTravelerSheet } from './RemoveTravelerSheet';
import { TravelerSheet } from './TravelerSheet';

const dev: Traveler = { id: 't5', name: 'Dev', relationship: 'friend', initials: 'D' };

beforeEach(() => {
  saveTraveler.mockReset();
  removeTraveler.mockReset();
  notify.mockReset();
});

describe('TravelerSheet when the save does not go through (#135, #73)', () => {
  it('keeps what was typed, says why inside the sheet, and the same button saves with the same id', async () => {
    saveTraveler
      .mockResolvedValueOnce(fail('offline', "There's no connection."))
      .mockResolvedValueOnce(ok(undefined));
    const onClose = vi.fn();
    render(<TravelerSheet onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Nia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Not saved. There's no connection.");
    expect(screen.getByLabelText('Name')).toHaveValue('Nia');
    expect(onClose).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(notify).toHaveBeenCalledWith('Saved.');
    const [first, second] = saveTraveler.mock.calls.map(([t]) => t);
    expect(first.id).toMatch(/^tv-[0-9a-f-]{36}$/);
    expect(second.id).toBe(first.id);
  });

  it('keeps the id of the traveler being edited', async () => {
    saveTraveler.mockResolvedValue(ok(undefined));
    render(<TravelerSheet traveler={dev} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Devon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveTraveler).toHaveBeenCalled());
    expect(saveTraveler.mock.calls[0][0]).toMatchObject({ id: 't5', name: 'Devon', relationship: 'friend' });
  });
});

describe('the sheets from a keyboard', () => {
  it('saves when Enter is pressed in the name field', async () => {
    saveTraveler.mockResolvedValue(ok(undefined));
    render(<TravelerSheet onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText('Name'), 'Nia{Enter}');
    expect(saveTraveler).toHaveBeenCalledTimes(1);
  });

  it('puts focus back on an empty name, and typing clears the error', async () => {
    render(<TravelerSheet onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await userEvent.type(screen.getByLabelText('Name'), 'N');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('starts a removal on Cancel, the choice that deletes nothing', () => {
    render(<RemoveTravelerSheet traveler={dev} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });
});

describe('RemoveTravelerSheet when the removal does not go through', () => {
  it('stays open with the reason and the same Remove button to try again', async () => {
    removeTraveler
      .mockResolvedValueOnce(fail('offline', "There's no connection."))
      .mockResolvedValueOnce(ok(undefined));
    const onClose = vi.fn();
    render(<RemoveTravelerSheet traveler={dev} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Not saved. There's no connection.");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(notify).toHaveBeenCalledWith('Removed.');
  });
});
