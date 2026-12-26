import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { EXPENSES } from '../../lib/data';
import { fixtureDetail } from '../../storybook/fixtures';
import { BookingPickerSheet } from './BookingPickerSheet';

const meta = {
  component: BookingPickerSheet,
  args: { bookings: fixtureDetail('tr-mexico').bookings, expenses: [], currency: 'USD', onPick: fn(), onClose: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof BookingPickerSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
/** Some of the bookings are in the ledger already. */
export const SomeAdded: Story = { args: { expenses: EXPENSES } };
