import type { Meta, StoryObj } from '@storybook/react-vite';
import { Avatar } from '@q-labs/cobalt';
import { fn } from 'storybook/test';
import { FilterChips } from './FilterChips';

const meta = { component: FilterChips<string>, args: { onChange: fn() } } satisfies Meta<typeof FilterChips<string>>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Filtering a list. */
export const Categories: Story = {
  args: {
    label: 'Filter by category', value: 'Food',
    choices: [{ value: 'all', label: 'All categories' }, { value: 'Food', label: 'Food' }, { value: 'Transport', label: 'Transport' }],
  },
};
/** Filtering by person. The avatar is decoration: the name is the label. */
export const WithAvatars: Story = {
  args: {
    label: 'Filter by traveler', value: 'all',
    choices: [
      { value: 'all', label: 'Everyone' },
      { value: 't2', label: 'Maren', mark: <Avatar name="Maren" size="sm" aria-hidden="true" /> },
    ],
  },
};
