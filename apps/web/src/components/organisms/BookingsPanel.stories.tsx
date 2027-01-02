import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { TRAVELERS, TRIPS } from '../../lib/data';
import { fixtureDetail } from '../../storybook/fixtures';
import { BookingsPanel } from './BookingsPanel';

const { bookings } = fixtureDetail('tr-lisbon');
const trip = TRIPS.find((t) => t.id === 'tr-lisbon')!;

const meta = {
  component: BookingsPanel,
  args: { bookings, trip, travelers: TRAVELERS, onToggleStatus: fn() },
} satisfies Meta<typeof BookingsPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const InEuros: Story = { args: { trip: { ...trip, budget_currency: 'EUR' } } };
export const NoBookings: Story = { args: { bookings: [] } };
export const OnlyFlights: Story = { args: { bookings: bookings.filter((b) => b.category === 'flight') } };
export const OnlyOtherBookings: Story = { args: { bookings: bookings.filter((b) => b.category !== 'flight') } };
