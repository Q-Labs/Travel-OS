import type { Meta, StoryObj } from '@storybook/react-vite';
import { DEMO_TODAY } from '../../lib/clock';
import { TRAVELERS, TRIPS } from '../../lib/data';
import { fixtureDetail } from '../../storybook/fixtures';
import { ItineraryPanel } from './ItineraryPanel';

const trip = TRIPS.find((t) => t.id === 'tr-lisbon')!;

const meta = {
  component: ItineraryPanel,
  args: { trip, detail: fixtureDetail('tr-lisbon'), travelers: TRAVELERS, today: DEMO_TODAY },
} satisfies Meta<typeof ItineraryPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FirstDay: Story = {};
/** During the trip it opens on today. One thing that day has no time. */
export const ArrivalDay: Story = { args: { today: new Date(2026, 8, 13) } };
export const NothingPlanned: Story = { args: { today: new Date(2026, 8, 16) } };
export const NoDays: Story = { args: { trip: { ...trip, start_date: null, end_date: null }, detail: { itinerary: [], bookings: [] } } };
