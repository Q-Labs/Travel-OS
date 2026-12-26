import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ledgerFor } from '../../lib/ledger';
import { fixtureTrip, makeExpense, makePayment } from '../../storybook/fixtures';
import { BalanceRow } from './BalanceRow';

const trip = { ...fixtureTrip('tr-lisbon'), travelers: ['t1', 't2', 't3'] };
const { balances } = ledgerFor(trip, [
  makeExpense({ description: 'Dinner at Zé', amount: 90 }),
  makeExpense({ description: 'Taxi', amount: 20, payer_id: 't2' }),
], [makePayment({ amount: 15 })]);
const settled = ledgerFor(trip, [makeExpense({ amount: 40 })], [makePayment({ amount: 20 })]).balances;

const meta = {
  component: BalanceRow,
  args: { balance: balances[0], name: 'Quincy', currency: 'USD', open: false, onToggle: fn() },
} satisfies Meta<typeof BalanceRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const IsOwed: Story = {};
export const Owes: Story = { args: { balance: balances[1], name: 'Maren' } };
/** Opened: the expenses and the payment behind the figure, adding up to it. */
export const Open: Story = { args: { balance: balances[1], name: 'Maren', open: true } };
export const Square: Story = { args: { balance: settled[1], name: 'Maren' } };
export const NotInAnySplit: Story = { args: { balance: balances[2], name: 'Ezra' } };
