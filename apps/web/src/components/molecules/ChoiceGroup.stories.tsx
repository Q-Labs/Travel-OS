import type { Meta, StoryObj } from '@storybook/react-vite';
import { Avatar } from '@q-labs/cobalt';
import { fn } from 'storybook/test';
import { ChoiceGroup } from './ChoiceGroup';

const meta = { component: ChoiceGroup<string>, args: { onChange: fn() } } satisfies Meta<typeof ChoiceGroup<string>>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Switching between views of the same thing. */
export const Segments: Story = {
  args: {
    label: 'Budget view', look: 'segments', value: 'expenses',
    choices: [{ value: 'budget', label: 'Budget' }, { value: 'expenses', label: 'Expenses' }, { value: 'balances', label: 'Balances' }],
  },
};
/** Filtering a list. */
export const Chips: Story = {
  args: {
    label: 'Filter by category', look: 'chips', value: 'Food',
    choices: [{ value: 'all', label: 'All categories' }, { value: 'Food', label: 'Food' }, { value: 'Transport', label: 'Transport' }],
  },
};
/** Filtering by person. The avatar is decoration: the name is the label. */
export const ChipsWithAvatars: Story = {
  args: {
    label: 'Filter by traveler', look: 'chips', value: 'all',
    choices: [
      { value: 'all', label: 'Everyone' },
      { value: 't2', label: 'Maren', mark: <Avatar name="Maren" size="sm" aria-hidden="true" /> },
    ],
  },
};
