import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, ok, type Result } from '../../lib/result';
import type { Activity } from '../../lib/types';

const addActivity = vi.fn<(tripId: string, date: string, activity: Activity) => Promise<Result<void>>>();
const notify = vi.fn();
vi.mock('../../app/AppContext', () => ({ useApp: () => ({ addActivity, notify }) }));

import { AddActivitySheet } from './AddActivitySheet';

const onClose = vi.fn();
const open = () => render(<AddActivitySheet tripId="tr-lisbon" date="2026-09-16" onClose={onClose} />);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
  addActivity.mockReset().mockResolvedValue(ok(undefined));
  notify.mockReset();
  onClose.mockReset();
});

describe('AddActivitySheet (#82)', () => {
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
