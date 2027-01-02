import type { Meta, StoryObj } from '@storybook/react-vite';
import { TRAVELERS } from '../../lib/data';
import { arrivalsTrip, arrivalVan, arrivalWindows } from '../../storybook/arrivals';
import { ArrivalGroup } from './ArrivalGroup';

const meta = {
  component: ArrivalGroup,
  args: { window: arrivalWindows[0], transfer: null, trip: arrivalsTrip, travelers: TRAVELERS, airports: null },
} satisfies Meta<typeof ArrivalGroup>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Two people could share one transfer, and nothing is booked. */
export const NothingBooked: Story = {};
export const TransferBooked: Story = { args: { transfer: arrivalVan } };
export const LandsAlone: Story = { args: { window: arrivalWindows[1] } };
