import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ledgerFor } from '../../lib/ledger';
import { fixtureTravelers, fixtureTrip, makeExpense, makePayment } from '../../storybook/fixtures';
import { BalancesPanel } from './BalancesPanel';

const trip = { ...fixtureTrip('tr-lisbon'), travelers: ['t1', 't2', 't5'] };
const expenses = [
  makeExpense({ description: 'Dinner at Zé', amount: 90, split: { type: 'equal', among: ['t1', 't2', 't5'] } }),
  makeExpense({ description: 'Taxi', amount: 20, payer_id: 't2', split: { type: 'equal', among: ['t2', 't5'] } }),
];
const payment = makePayment({ amount: 15 });
const square = [makePayment({ amount: 20 }), makePayment({ from_traveler: 't5', amount: 40 })];

const meta = {
  component: BalancesPanel,
  args: {
    ledger: ledgerFor(trip, expenses, [payment]), payments: [payment], travelers: fixtureTravelers, busy: false,
    onPaid: fn(), onUndo: fn(), onAdd: fn(),
  },
} satisfies Meta<typeof BalancesPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const EveryoneSquare: Story = { args: { ledger: ledgerFor(trip, expenses, square), payments: square } };
export const NothingYet: Story = { args: { ledger: ledgerFor(trip, [], []), payments: [] } };
/** While a payment is being recorded. */
export const Recording: Story = { args: { busy: true } };
/** As it is beside the expenses on a wide screen. */
export const Compact: Story = { args: { compact: true } };
