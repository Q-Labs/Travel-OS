import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ActivitySheet } from './ActivitySheet';

const meta = {
  component: ActivitySheet,
  args: { tripId: 'tr-lisbon', date: '2026-09-16', onClose: fn() },
} satisfies Meta<typeof ActivitySheet>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
/** Opened from something already on the day. */
export const Editing: Story = { args: { activity: { title: 'Castle', time: '16:00', location: 'Alfama' } } };
/** Saved with nothing typed. */
export const NameMissing: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole('button', { name: 'Save' }));
    await expect(page.getByRole('alert')).toHaveTextContent('Say what it is.');
  },
};
