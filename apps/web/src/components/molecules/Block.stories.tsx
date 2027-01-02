import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@q-labs/cobalt';
import { Block } from './Block';

const meta = {
  component: Block,
  args: { title: 'Booking', children: <dl><div><dt>Confirmation code</dt><dd>K8WQ3Z</dd></div></dl> },
} satisfies Meta<typeof Block>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};
export const WithActionAndFoot: Story = { args: { action: <Button variant="ghost" size="sm">Edit</Button>, foot: 'Everyone on the trip.' } };
