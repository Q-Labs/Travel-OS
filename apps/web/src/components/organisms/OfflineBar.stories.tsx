import type { Meta, StoryObj } from '@storybook/react-vite';
import { OfflineBar } from './OfflineBar';

const meta = { component: OfflineBar } satisfies Meta<typeof OfflineBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Online: the bar is not there. Turn the network off in the browser to see it. */
export const Online: Story = {};
