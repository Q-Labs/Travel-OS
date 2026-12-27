import type { Meta, StoryObj } from '@storybook/react-vite';
import { EXPENSES } from '../../lib/data';
import { ledgerFor } from '../../lib/ledger';
import { fixtureDetail, fixtureTrip, makeExpense } from '../../storybook/fixtures';
import { BudgetPanel } from './BudgetPanel';

const trip = fixtureTrip('tr-mexico');
const meta = {
  component: BudgetPanel,
  args: { trip, lines: fixtureDetail('tr-mexico').budget_breakdown, ledger: ledgerFor(trip, EXPENSES, []) },
} satisfies Meta<typeof BudgetPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NothingSpent: Story = { args: { ledger: ledgerFor(trip, [], []) } };
/** Money spent in a category that has no planned amount, and one expense with no exchange rate. */
export const UnplannedAndUnconverted: Story = {
  args: {
    ledger: ledgerFor(trip, [
      ...EXPENSES,
      makeExpense({ trip_id: trip.id, category: 'Gifts', amount: 85 }),
      makeExpense({ trip_id: trip.id, currency: 'MXN', amount: 900, home_amount: null }),
    ], []),
  },
};
/** The expenses did not load, so what was spent is not known. */
export const ExpensesNotLoaded: Story = { args: { ledger: null } };
