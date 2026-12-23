import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@q-labs/cobalt';
import { fn } from 'storybook/test';
import { Sheet } from './Sheet';

const meta = {
  component: Sheet,
  args: {
    title: 'Remove Dev?',
    onClose: fn(),
    children: (
      <>
        <div className="modal-body"><p>This cannot be undone.</p></div>
        <div className="modal-foot"><Button variant="ghost" data-autofocus>Cancel</Button><Button>Remove</Button></div>
      </>
    ),
  },
} satisfies Meta<typeof Sheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Focus starts on Cancel, the marked control. */
export const Default: Story = {};
