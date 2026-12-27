import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { fixtureTravelers, makeExpense } from '../../storybook/fixtures';
import { ExpenseRow } from './ExpenseRow';

const meta = {
  component: ExpenseRow,
  args: { row: { expense: makeExpense(), home: 4000, shares: {} }, currency: 'USD', travelers: fixtureTravelers, onOpen: fn() },
} satisfies Meta<typeof ExpenseRow>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Paid in the trip's own currency and split equally. */
export const Default: Story = {};
/** Paid in another currency, with the rate it was converted at and the day of that rate. */
export const Converted: Story = {
  args: {
    row: {
      expense: makeExpense({
        description: 'Van to dinner, 7 seats', amount: 68, currency: 'EUR', home_amount: 73.78, rate: 1.085, rate_date: '2026-04-10',
        split: { type: 'shares', parts: { t1: 3, t2: 1, t5: 1 } },
      }),
      home: 7378, shares: {},
    },
  },
};
/** No rate yet, so it is in no total. */
export const RateUnavailable: Story = {
  args: { row: { expense: makeExpense({ description: 'Fado night', amount: 95, currency: 'EUR', home_amount: null }), home: null, shares: {} } },
};
/** Started from a booking. */
export const FromBooking: Story = {
  args: { row: { expense: makeExpense({ description: 'BA 501, Lisbon to London', amount: 890, from_booking: true }), home: 89000, shares: {} } },
};
/** An old split total, carried over with its payer. */
export const CarriedOver: Story = {
  args: { row: { expense: makeExpense({ description: 'Paid before expenses were tracked', kind: 'opening' }), home: 4000, shares: {} } },
};
/** An old typed "spent" total: no payer, so it is not in balances. */
export const NoPayer: Story = {
  args: {
    row: { expense: makeExpense({ description: 'Spent before expenses were tracked', kind: 'opening', payer_id: null, split: null }), home: 4000, shares: {} },
  },
};
/** Only the payer had a share. */
export const ForOnePerson: Story = {
  args: { row: { expense: makeExpense({ description: 'Museum', split: { type: 'equal', among: ['t1'] } }), home: 4000, shares: {} } },
};
