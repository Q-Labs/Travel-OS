import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { makeExpense } from '../../storybook/fixtures';
import { DeleteExpenseSheet } from './DeleteExpenseSheet';

const meta = {
  component: DeleteExpenseSheet,
  args: { expense: makeExpense({ description: 'Van to dinner, 7 seats', amount: 68, currency: 'EUR' }), onKeep: fn(), onDeleted: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof DeleteExpenseSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
