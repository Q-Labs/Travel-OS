import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { fixtureDetail, fixtureTravelers, fixtureTrip } from '../../storybook/fixtures';
import { BookingTravelersSheet } from './BookingTravelersSheet';

const [flight] = fixtureDetail('tr-lisbon').bookings;
const meta = {
  component: BookingTravelersSheet,
  args: { trip: { ...fixtureTrip('tr-lisbon'), travelers: ['t1', 't2', 't5'] }, booking: flight, travelers: fixtureTravelers, onClose: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof BookingTravelersSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A booking that names nobody is for everyone. */
export const Everyone: Story = {};
export const SomeTravelers: Story = { args: { booking: { ...flight, travelers: ['t1', 't5'] } } };
/** Saving with nobody ticked. */
export const NobodyPicked: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole('checkbox', { name: 'Everyone' }));
    await userEvent.click(page.getByRole('button', { name: 'Save' }));
    await expect(page.getByText('Pick at least one traveler.')).toBeInTheDocument();
  },
};
