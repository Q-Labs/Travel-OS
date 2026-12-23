import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { TravelerSheet } from './TravelerSheet';

const meta = {
  component: TravelerSheet,
  args: { onClose: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TravelerSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Adding a traveler. Press Save with no name to see "Enter a name." */
export const Add: Story = {};
/** Changing a traveler's name and relationship. */
export const Edit: Story = { args: { traveler: { id: 't2', name: 'Maren', relationship: 'spouse', initials: 'M' } } };
/** Changing the account holder: the name only, as the relationship is "You". */
export const EditYourself: Story = { args: { traveler: { id: 't1', name: 'Quincy', relationship: 'self', initials: 'Q' } } };
