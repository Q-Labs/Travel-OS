import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { TRAVELERS } from '../../lib/data';
import { fixtureDetail } from '../../storybook/fixtures';
import { FlightCard } from './FlightCard';

const [flight] = fixtureDetail('tr-lisbon').bookings;

const meta = {
  component: FlightCard,
  args: {
    flight, travelers: TRAVELERS, airports: null, next: 'todo', onStep: fn(), onWho: fn(), to: '#',
    trip: { travelers: ['t1', 't2', 't5'], budget_currency: 'USD' },
  },
} satisfies Meta<typeof FlightCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Confirmed: Story = {};
/** Open beside the list on a wide screen. */
export const Open: Story = { args: { open: true } };
export const Pending: Story = { args: { flight: { ...flight, status: 'pending' }, next: 'done' } };
export const SomeTravelers: Story = { args: { flight: { ...flight, travelers: ['t1', 't5'] } } };
/** The email had no times. It reads "Needs review" until they are added. */
export const TimeMissing: Story = {
  args: { flight: { ...flight, segments: [{ ...flight.segments![0], departs: { local: '2026-09-12', zone: 'America/New_York' }, arrives: undefined }] } },
};
/** Added by hand, with nothing but a name. */
export const NoSegments: Story = {
  args: { flight: { id: 'bk-x', category: 'flight', title: 'Porto to Lisbon', status: 'todo', cost: 0 }, next: 'pending' },
};
