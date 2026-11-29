import type { Meta, StoryObj } from '@storybook/react-vite';
import { DemoBadge } from './DemoBadge';

const meta = { component: DemoBadge } satisfies Meta<typeof DemoBadge>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
