import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { RemoveActivitySheet } from './RemoveActivitySheet';

const meta = {
  component: RemoveActivitySheet,
  args: { tripId: 'tr-lisbon', date: '2026-09-16', activity: { title: 'Castle', time: '16:00' }, onKeep: fn(), onRemoved: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof RemoveActivitySheet>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
