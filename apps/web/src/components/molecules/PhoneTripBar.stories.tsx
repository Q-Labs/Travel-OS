import type { Meta, StoryObj } from '@storybook/react-vite';
import { fixtureTravelers } from '../../storybook/fixtures';
import { PhoneTripBar } from './PhoneTripBar';

const meta = {
  component: PhoneTripBar,
  args: { name: 'Lisbon', travelers: fixtureTravelers.slice(0, 2) },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
} satisfies Meta<typeof PhoneTripBar>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Shown only under 720px wide: narrow the window to see it. */
export const Default: Story = {};
/** More travelers than fit: the rest are counted. */
export const ManyTravelers: Story = { args: { name: 'Kyoto in cherry blossom season', travelers: fixtureTravelers } };
