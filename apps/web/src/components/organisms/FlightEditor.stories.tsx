import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { fixtureDetail, fixtureTrip } from '../../storybook/fixtures';
import { FlightEditor } from './FlightEditor';

const meta = {
  component: FlightEditor,
  args: { trip: fixtureTrip('tr-lisbon'), onClose: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof FlightEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Adding. */
export const Add: Story = {};
/** Changing a flight that is already on the trip. */
export const Edit: Story = { args: { flight: fixtureDetail('tr-lisbon').bookings[0] } };
/** Saving with nothing filled in: every problem is listed, and focus is on the list. */
export const Problems: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole('button', { name: 'Save flight' }));
    await waitFor(() => expect(page.getByText('3 things need fixing before this can be saved')).toBeInTheDocument());
  },
};
