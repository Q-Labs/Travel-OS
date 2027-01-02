import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { AddActivitySheet } from './AddActivitySheet';

const meta = {
  component: AddActivitySheet,
  args: { tripId: 'tr-lisbon', date: '2026-09-16', onClose: fn() },
} satisfies Meta<typeof AddActivitySheet>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
/** Saved with nothing typed. */
export const NameMissing: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole('button', { name: 'Save' }));
    await expect(page.getByRole('alert')).toHaveTextContent('Say what it is.');
  },
};
