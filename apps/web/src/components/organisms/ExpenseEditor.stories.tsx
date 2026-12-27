import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { fixtureDetail, fixtureTravelers, fixtureTrip, makeExpense } from '../../storybook/fixtures';
import { mockFetch } from '../../storybook/fetch';
import { ExpenseEditor } from './ExpenseEditor';

const trip = { ...fixtureTrip('tr-lisbon'), travelers: ['t1', 't2', 't5'] };
const van = makeExpense({
  description: 'Van to dinner, 7 seats', amount: 68, currency: 'EUR', home_amount: 73.78, rate: 1.085, rate_date: '2026-04-10', category: 'Transport',
  split: { type: 'shares', parts: { t1: 3, t2: 1, t5: 1 } },
});
const meta = {
  component: ExpenseEditor,
  args: { trip, categories: [], travelers: fixtureTravelers, onClose: fn() },
  parameters: { layout: 'fullscreen' },
  beforeEach: () => mockFetch(async () => new Response('{}', { status: 503 })),
} satisfies Meta<typeof ExpenseEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Adding. Press Save with nothing filled in to see each field say what it needs. */
export const Add: Story = {};
/** Changing an expense in another currency, split by share: the recorded rate shows and is kept. */
export const EditByShare: Story = { args: { expense: van } };
/** Split by exact amounts. */
export const EditByAmount: Story = {
  args: { expense: { ...van, split: { type: 'exact', parts: { t1: 34, t2: 17, t5: 17 } } } },
};
/** Filled in from a booking. */
export const FromBooking: Story = { args: { booking: fixtureDetail('tr-lisbon').bookings[0] } };
/** No rate could be found: it can be saved without one, or a rate typed. */
export const RateUnavailable: Story = { args: { expense: { ...van, home_amount: null, rate: null, rate_date: null } } };
/** An old "spent" total with no payer: naming one brings the split back. */
export const CarriedOver: Story = {
  args: { expense: makeExpense({ description: 'Spent before expenses were tracked', kind: 'opening', payer_id: null, split: null }) },
};
