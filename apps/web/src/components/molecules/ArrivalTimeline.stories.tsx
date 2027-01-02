import type { Meta, StoryObj } from '@storybook/react-vite';
import { TRAVELERS } from '../../lib/data';
import { arrivalWindows } from '../../storybook/arrivals';
import { ArrivalTimeline } from './ArrivalTimeline';

const meta = {
  component: ArrivalTimeline,
  args: { windows: arrivalWindows, travelers: TRAVELERS },
} satisfies Meta<typeof ArrivalTimeline>;
export default meta;
type Story = StoryObj<typeof meta>;

/** It shows from 720px only. */
export const SharedWindow: Story = {};
export const NobodyTogether: Story = { args: { windows: [arrivalWindows[1]] } };
