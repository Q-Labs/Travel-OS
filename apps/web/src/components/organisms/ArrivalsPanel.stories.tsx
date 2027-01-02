import type { Meta, StoryObj } from '@storybook/react-vite';
import { TRAVELERS, TRIPS } from '../../lib/data';
import { arrivalFlights, arrivalsTrip, arrivalVan } from '../../storybook/arrivals';
import { ArrivalsPanel } from './ArrivalsPanel';

const meta = {
  component: ArrivalsPanel,
  args: { trip: { ...TRIPS[0], ...arrivalsTrip }, bookings: [...arrivalFlights, arrivalVan], travelers: TRAVELERS },
} satisfies Meta<typeof ArrivalsPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const TwoWindows: Story = {};
/** A flight with no landing time is named, not placed. */
export const OneNotPlaced: Story = { args: { bookings: [...arrivalFlights, { ...arrivalFlights[0], id: 'porto', title: 'LIS → OPO', segments: [] }] } };
export const NoTimes: Story = { args: { bookings: [] } };
