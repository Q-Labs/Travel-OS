import type { Meta, StoryObj } from '@storybook/react-vite';
import { EXPENSES, SETTLEMENTS } from '../../lib/data';
import { ledgerFor } from '../../lib/ledger';
import { fixtureDetail, fixtureTravelers, fixtureTrip } from '../../storybook/fixtures';
import { LedgerPanel } from './LedgerPanel';

const trip = fixtureTrip('tr-mexico');
const detail = fixtureDetail('tr-mexico');
const meta = {
  component: LedgerPanel,
  args: {
    trip, lines: detail.budget_breakdown, bookings: detail.bookings, travelers: fixtureTravelers,
    ledger: ledgerFor(trip, EXPENSES, SETTLEMENTS),
  },
} satisfies Meta<typeof LedgerPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

/** It opens on the budget. Press Expenses or Balances for the other two. */
export const Default: Story = {};
/** Press Expenses: the list is being read. */
export const Loading: Story = { parameters: { app: { ledgerLoading: true } } };
/** Press Expenses: the list did not load, and can be read again. */
export const DidNotLoad: Story = { args: { ledger: null } };
/** Press Expenses: some records did not read, so the figures may be too low. */
export const SomeUnreadable: Story = { parameters: { app: { unreadableLedger: 2 } } };
