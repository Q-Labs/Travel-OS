import type { Meta, StoryObj } from '@storybook/react-vite';
import { Toast } from './Toast';

const meta = { component: Toast } satisfies Meta<typeof Toast>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Saved: Story = { args: { message: 'Saved.' } };
/** Nothing to say: an empty region, so nothing shows. */
export const Empty: Story = { args: { message: null } };
