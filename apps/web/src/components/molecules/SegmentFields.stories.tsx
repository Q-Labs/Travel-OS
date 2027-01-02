import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import { buildIndex } from '../../lib/airports';
import { AIRPORT_ROWS, AIRPORT_ZONES } from '../../lib/airports.data';
import type { SegmentDraft } from '../../lib/flightDraft';
import { SegmentFields } from './SegmentFields';

const empty: SegmentDraft = { id: 'sg-1', number: '', from: '', to: '', departDate: '', departTime: '', arriveDate: '', arriveTime: '' };
const filled: SegmentDraft = { ...empty, number: 'LH 471', from: 'YYZ', to: 'FRA', departDate: '2026-09-12', departTime: '17:55', arriveDate: '2026-09-13', arriveTime: '07:25' };

const meta = {
  component: SegmentFields,
  args: { legend: 'Segment 1', segment: empty, problems: [], airports: buildIndex(AIRPORT_ROWS, AIRPORT_ZONES), onChange: fn() },
  render: function Typed(args) {
    const [segment, setSegment] = useState(args.segment);
    return <div className="sheet-form"><SegmentFields {...args} segment={segment} onChange={(change) => setSegment({ ...segment, ...change })} /></div>;
  },
} satisfies Meta<typeof SegmentFields>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const Filled: Story = { args: { segment: filled } };
/** Every segment after the first can be removed. */
export const Removable: Story = { args: { legend: 'Segment 2', segment: filled, onRemove: fn() } };
export const WithProblems: Story = {
  args: {
    segment: { ...filled, number: '', arriveDate: '2026-09-12' },
    problems: [
      { field: 'sg-1-number', message: 'Enter the flight number, for example LH 471.' },
      { field: 'sg-1-arriveTime', message: 'Arrival is before departure. Check the dates and times.' },
    ],
  },
};
/** At 320px no label may break onto a second line. */
export const Narrow: Story = { args: { segment: filled }, decorators: [(Story) => <div style={{ width: 272 }}><Story /></div>] };
