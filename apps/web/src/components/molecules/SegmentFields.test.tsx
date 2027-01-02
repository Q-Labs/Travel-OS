import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildIndex } from '../../lib/airports';
import type { DraftProblem, SegmentDraft } from '../../lib/flightDraft';
import { SegmentFields } from './SegmentFields';

const airports = buildIndex([['LIS', 'Humberto Delgado', 'Lisbon', 'PT', 0, 38.7, -9.1]], ['Europe/Lisbon']);
const segment: SegmentDraft = {
  id: 'sg-1', number: 'TP 1952', from: 'LIS', to: 'XQP',
  departDate: '2026-09-16', departTime: '09:00', arriveDate: '2026-09-16', arriveTime: '',
};
const onChange = vi.fn();
const show = (over: Partial<SegmentDraft> = {}, rest: { problems?: DraftProblem[]; onRemove?: () => void } = {}) =>
  render(<SegmentFields legend="Segment 1" segment={{ ...segment, ...over }} problems={[]} airports={airports} onChange={onChange} {...rest} />);

describe('SegmentFields (#80)', () => {
  it('groups one segment’s fields under its name', () => {
    show();
    expect(screen.getByRole('group', { name: 'Segment 1' })).toBeInTheDocument();
    expect(screen.getByLabelText('Flight number')).toHaveValue('TP 1952');
    expect(screen.getByLabelText('From')).toHaveValue('LIS');
    expect(screen.getByLabelText('To')).toHaveValue('XQP');
  });

  it('uses the device’s own date and time pickers, and says whose local time it is', () => {
    show();
    expect(screen.getByLabelText('Departure date')).toHaveAttribute('type', 'date');
    const time = screen.getByLabelText('Departure time');
    expect(time).toHaveAttribute('type', 'time');
    expect(time).toHaveAccessibleDescription('Local time in Lisbon (GMT+1)');
  });

  it('leaves the zone out until there is a date, and the hint out for an airport it does not know', () => {
    show({ departDate: '' });
    expect(screen.getByLabelText('Departure time')).toHaveAccessibleDescription('Local time in Lisbon');
    expect(screen.getByLabelText('Arrival time')).not.toHaveAccessibleDescription();
  });

  it('names the clock in force at the time typed, for a code typed in any case', () => {
    // Lisbon's clocks go forward at 01:00 on this day, so 00:30 is still winter time.
    show({ from: ' lis', departDate: '2026-03-29', departTime: '00:30' });
    expect(screen.getByLabelText('Departure time')).toHaveAccessibleDescription(/Lisbon \((GMT|WET)\)/);
  });

  it('names the day’s clock before a time is typed, and none for text that is not a code yet', () => {
    show({ departTime: '', to: 'Porto' });
    expect(screen.getByLabelText('Departure time')).toHaveAccessibleDescription('Local time in Lisbon (GMT+1)');
    expect(screen.getByLabelText('Arrival time')).not.toHaveAccessibleDescription();
  });

  it('reports each change as its own field', () => {
    show();
    for (const [label, field, value] of [
      ['Flight number', 'number', 'TP 1'], ['From', 'from', 'OPO'], ['To', 'to', 'EWR'],
      ['Departure date', 'departDate', '2026-09-17'], ['Departure time', 'departTime', '10:00'],
      ['Arrival date', 'arriveDate', '2026-09-18'], ['Arrival time', 'arriveTime', '11:00'],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      expect(onChange).toHaveBeenLastCalledWith({ [field]: value });
    }
  });

  it('shows each problem under its own field', () => {
    show({}, { problems: [{ field: 'sg-1-number', message: 'Enter the flight number.' }, { field: 'sg-1-from', message: 'Pick an airport.' }, { field: 'sg-1-departTime', message: 'Too early.' }] });
    const number = screen.getByLabelText('Flight number');
    expect(number).toBeInvalid();
    expect(number).toHaveAccessibleDescription('Enter the flight number.');
    expect(screen.getByLabelText('From')).toBeInvalid();
    expect(screen.getByLabelText('From')).toHaveAccessibleDescription('Pick an airport.');
    expect(screen.getByLabelText('Departure time')).toHaveAccessibleDescription('Too early. Local time in Lisbon (GMT+1)');
    expect(screen.getByLabelText('To')).toBeValid();
  });

  it('can be removed only when it is allowed to be', () => {
    const onRemove = vi.fn();
    const { unmount } = show({}, { onRemove });
    fireEvent.click(screen.getByRole('button', { name: 'Remove segment 1' }));
    expect(onRemove).toHaveBeenCalledOnce();
    unmount();
    show();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
  });
});
