import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { EXPENSES } from '../../lib/data';
import { ledgerFor } from '../../lib/ledger';
import { fixtureTravelers, fixtureTrip, makeExpense } from '../../storybook/fixtures';
import { ExpensesPanel } from './ExpensesPanel';

const trip = fixtureTrip('tr-mexico');
const meta = {
  component: ExpensesPanel,
  args: {
    ledger: ledgerFor(trip, EXPENSES, []), tripTravelers: trip.travelers, travelers: fixtureTravelers,
    onAdd: fn(), onFromBooking: fn(), onOpen: fn(),
  },
} satisfies Meta<typeof ExpensesPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** Nothing recorded yet, on a trip with bookings to start from. */
export const Empty: Story = { args: { ledger: ledgerFor(trip, [], []) } };
/** Nothing recorded and no booking to start from. */
export const EmptyNoBookings: Story = { args: { ledger: ledgerFor(trip, [], []), onFromBooking: undefined } };
/** One expense has no exchange rate: it is counted in words and left out of the total. */
export const RateUnavailable: Story = {
  args: {
    ledger: ledgerFor(trip, [
      ...EXPENSES, makeExpense({ trip_id: trip.id, description: 'Fado night', amount: 95, currency: 'EUR', home_amount: null }),
    ], []),
  },
};
/** Ezra is on the trip and in no expense: press their chip, then Food as well, for the two "nothing here" states. */
export const SomeoneWithNoExpenses: Story = { args: { tripTravelers: ['t1', 't2', 't3'] } };
