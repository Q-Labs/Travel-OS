import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { TRAVELERS } from '../../lib/data';
import { dayItems } from '../../lib/itinerary';
import { arrivalFlights, arrivalsTrip, arrivalVan } from '../../storybook/arrivals';
import { DayTimeline } from './DayTimeline';

const date = '2026-09-13';
const day = dayItems(date, [{ day: 2, date, summary: '', activities: [
  { title: 'Walk up to Miradouro de Santa Luzia', time: '16:00', location: 'Alfama' },
  { title: 'Pick up pastéis de nata for the morning' },
] }], [...arrivalFlights, arrivalVan]);

const meta = {
  component: DayTimeline,
  args: { items: day.timed, trip: { ...arrivalsTrip, budget_currency: 'USD' }, travelers: TRAVELERS, airports: null, onEdit: fn() },
} satisfies Meta<typeof DayTimeline>;
export default meta;
type Story = StoryObj<typeof meta>;

export const InTimeOrder: Story = {};
export const NoTimeSet: Story = { args: { items: day.unplaced } };
