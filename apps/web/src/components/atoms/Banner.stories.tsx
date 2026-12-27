import type { Meta, StoryObj } from '@storybook/react-vite';
import { Banner } from './Banner';

const meta = { component: Banner } satisfies Meta<typeof Banner>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A one-tap action that did not save: the reason and a way to try again. */
export const ErrorWithRetry: Story = {
  args: { tone: 'error', children: "Not saved. There's no connection.", action: { label: 'Try again', onClick: () => {} } },
};
/** An error with nothing to press. */
export const ErrorPlain: Story = { args: { tone: 'error', children: 'Not saved. The server said no.' } };
/** A plain status line. */
export const Notice: Story = { args: { tone: 'notice', children: 'Saved.' } };
/** Two ways on. */
export const TwoActions: Story = {
  args: {
    tone: 'notice', children: 'One exchange rate is unavailable.',
    action: { label: 'Try again', onClick: () => {} }, otherAction: { label: 'Enter a rate', onClick: () => {} },
  },
};
