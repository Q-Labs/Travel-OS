import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { fixtureTravelers } from '../../storybook/fixtures';
import { WhoButton } from './WhoButton';

const meta = {
  component: WhoButton,
  args: { booking: { title: 'Airport van' }, tripTravelers: ['t1', 't2', 't5'], travelers: fixtureTravelers, onPress: fn() },
} satisfies Meta<typeof WhoButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Everyone: Story = {};
export const SomeTravelers: Story = { args: { booking: { title: 'Airport van', travelers: ['t1', 't5'] } } };
