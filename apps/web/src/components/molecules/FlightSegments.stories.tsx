import type { Meta, StoryObj } from '@storybook/react-vite';
import { buildIndex } from '../../lib/airports';
import { AIRPORT_ROWS, AIRPORT_ZONES } from '../../lib/airports.data';
import type { Segment } from '../../lib/types';
import { FlightSegments } from './FlightSegments';

const toronto = (local: string) => ({ local, zone: 'America/Toronto' });
const berlin = (local: string) => ({ local, zone: 'Europe/Berlin' });
const lisbon = (local: string) => ({ local, zone: 'Europe/Lisbon' });
const first: Segment = { id: 'sg-1', carrier: 'LH', number: '471', from: 'YYZ', to: 'FRA', departs: toronto('2026-09-12T17:55'), arrives: berlin('2026-09-13T07:25') };
const second: Segment = { id: 'sg-2', carrier: 'LH', number: '1166', from: 'FRA', to: 'LIS', departs: berlin('2026-09-13T09:20'), arrives: lisbon('2026-09-13T11:25') };
const porto: Segment = { id: 'sg-3', carrier: 'TP', number: '1952', from: 'LIS', to: 'OPO', departs: lisbon('2026-09-16'), arrives: lisbon('2026-09-16') };

const meta = {
  component: FlightSegments,
  args: { segments: [first], airports: buildIndex(AIRPORT_ROWS, AIRPORT_ZONES) },
} satisfies Meta<typeof FlightSegments>;
export default meta;
type Story = StoryObj<typeof meta>;

/** One segment that lands the next day. */
export const OneSegment: Story = {};
export const Connection: Story = { args: { segments: [first, second] } };
/** Under 90 minutes between flights. */
export const ShortConnection: Story = { args: { segments: [first, { ...second, departs: berlin('2026-09-13T08:20') }] } };
/** Lands at one airport and leaves from another. */
export const ChangeOfAirport: Story = { args: { segments: [first, { ...second, from: 'MUC' }] } };
/** The day is known but neither time is. */
export const TimesNotKnown: Story = { args: { segments: [porto] } };
/** The same on a 320px phone, where nothing may overlap. */
export const TimesNotKnownNarrow: Story = { args: { segments: [porto] }, render: (args) => <div style={{ width: 256 }}><FlightSegments {...args} /></div> };
/** An airport that is not in the list has no zone, so there is no duration. */
export const UnknownAirport: Story = { args: { segments: [{ ...first, to: 'XQP', arrives: { local: '2026-09-13T07:25', zone: null } }] } };
export const TwentyFourHour: Story = { args: { segments: [first, second], clock: '24h' } };
export const NoSegments: Story = { args: { segments: undefined } };
