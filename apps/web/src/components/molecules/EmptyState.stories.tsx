import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@q-labs/cobalt';
import { EmptyState } from './EmptyState';

const meta = { component: EmptyState } satisfies Meta<typeof EmptyState>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { title: 'Inbox zero.', body: 'New confirmations will show up here.' } };
/** With a first step to take. */
export const WithActions: Story = {
  args: { title: 'No expenses yet', body: 'Add what each person pays as it happens.', children: <Button>Add expense</Button> },
};
