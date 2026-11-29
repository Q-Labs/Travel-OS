import type { Meta, StoryObj } from '@storybook/react-vite';
import { ErrorState } from './ErrorState';

const meta = { component: ErrorState } satisfies Meta<typeof ErrorState>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithRetry: Story = {
  args: { title: 'Could not load your trips', body: 'There is no connection.', action: { label: 'Try again', onClick: () => {} } },
};
export const WithoutAction: Story = { args: { title: 'Could not load your trips', body: 'There is no connection.' } };
