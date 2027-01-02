import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, ok, type Result } from '../../lib/result';
import type { Activity } from '../../lib/types';

const addActivity = vi.fn<(tripId: string, date: string, activity: Activity) => Promise<Result<void>>>();
const changeActivity = vi.fn<(tripId: string, date: string, was: Activity, now: Activity | null) => Promise<Result<void>>>();
const notify = vi.fn();
vi.mock('../../app/AppContext', () => ({ useApp: () => ({ addActivity, changeActivity, notify }) }));

import { ActivitySheet } from './ActivitySheet';

const onClose = vi.fn();
const open = (activity?: Activity) => render(<ActivitySheet tripId="tr-lisbon" date="2026-09-16" activity={activity} onClose={onClose} />);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
  addActivity.mockReset().mockResolvedValue(ok(undefined));
  changeActivity.mockReset().mockResolvedValue(ok(undefined));
  notify.mockReset();
  onClose.mockReset();
});

describe('ActivitySheet (#82)', () => {
  it('adds what was typed to the day, and closes', async () => {
    open();
    expect(screen.getByRole('dialog', { name: 'Add to Wed, Sep 16' })).toBeInTheDocument();
    type('What', '  Beach at Cascais ');
    type('Time', '10:30');
    type('Where', 'Cascais');
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(addActivity).toHaveBeenCalledWith('tr-lisbon', '2026-09-16', { title: 'Beach at Cascais', time: '10:30', location: 'Cascais' });
    expect(notify).toHaveBeenCalledWith('Saved.');
  });

  it('leaves out a time and place that were not given', async () => {
    open();
    type('What', 'Rest');
    save();
    await waitFor(() => expect(addActivity).toHaveBeenCalledWith('tr-lisbon', '2026-09-16', { title: 'Rest' }));
  });

  it('asks for a name, and stops asking once there is one', () => {
    open();
    type('What', '   ');
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('Say what it is.');
    expect(screen.getByLabelText('What')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('What')).toHaveFocus();
    expect(addActivity).not.toHaveBeenCalled();
    type('What', 'Rest');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps what was typed when it does not save', async () => {
    addActivity.mockResolvedValue(fail('offline', 'You are offline.'));
    open();
    type('What', 'Rest');
    save();
    expect(await screen.findByText('Not saved. You are offline.')).toBeInTheDocument();
    expect(screen.getByLabelText('What')).toHaveValue('Rest');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('editing what is already on the day (#262)', () => {
  const castle: Activity = { title: 'Castle', time: '16:00', location: 'Alfama', duration: 90, cost: 30 };

  it('opens filled in, and saves the change without losing what the sheet does not show', async () => {
    open(castle);
    expect(screen.getByRole('dialog', { name: 'Edit Wed, Sep 16' })).toBeInTheDocument();
    expect(screen.getByLabelText('What')).toHaveValue('Castle');
    expect(screen.getByLabelText('Where')).toHaveValue('Alfama');
    type('Time', '17:15');
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(changeActivity).toHaveBeenCalledWith('tr-lisbon', '2026-09-16', castle, { ...castle, time: '17:15' });
    expect(addActivity).not.toHaveBeenCalled();
  });

  it('takes off a time and place that were cleared', async () => {
    open(castle);
    type('Time', '');
    type('Where', '');
    save();
    await waitFor(() => expect(changeActivity).toHaveBeenCalledWith('tr-lisbon', '2026-09-16', castle, { title: 'Castle', duration: 90, cost: 30 }));
  });

  it('asks before removing it, and keeping it goes back to what was typed', async () => {
    open(castle);
    type('What', 'Castle and walls');
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.getByLabelText('What')).toHaveValue('Castle and walls');
    expect(changeActivity).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(changeActivity).toHaveBeenCalledWith('tr-lisbon', '2026-09-16', castle, null);
    expect(notify).toHaveBeenCalledWith('Removed.');
  });

  it('says why it was not removed, and stays open', async () => {
    changeActivity.mockResolvedValue(fail('offline', 'You are offline.'));
    open(castle);
    fireEvent.click(screen.getByRole('button', { name: 'Remove from this day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Not removed. You are offline.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('offers no removing while adding', () => {
    open();
    expect(screen.queryByRole('button', { name: 'Remove from this day' })).not.toBeInTheDocument();
  });
});
