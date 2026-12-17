import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { RemoveTravelerSheet } from './RemoveTravelerSheet';

const meta = {
  component: RemoveTravelerSheet,
  args: { onClose: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RemoveTravelerSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A traveler on no booking and no expense: the sheet asks first. */
export const Removable: Story = {
  args: { traveler: { id: 't5', name: 'Dev', relationship: 'friend', initials: 'D' } },
  parameters: { app: { tripDetails: {} } },
};
/** A traveler on an expense split: no Remove button, and the sheet says how many. */
export const Blocked: Story = {
  args: { traveler: { id: 't1', name: 'Quincy', relationship: 'self', initials: 'Q' } },
};
