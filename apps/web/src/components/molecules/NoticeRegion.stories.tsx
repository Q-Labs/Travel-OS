import type { Meta, StoryObj } from '@storybook/react-vite';
import { NoticeRegion } from './NoticeRegion';

const meta = { component: NoticeRegion } satisfies Meta<typeof NoticeRegion>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Saved: Story = { args: { message: 'Saved.' } };
/** Nothing to say: an empty region, so nothing shows. */
export const Empty: Story = { args: { message: null } };
