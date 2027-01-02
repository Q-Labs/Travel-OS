import type { Meta, StoryObj } from '@storybook/react-vite';
import { fixtureDetail, fixtureTravelers, fixtureTrip } from '../../storybook/fixtures';
import { FlightDetail } from './FlightDetail';

const [flight] = fixtureDetail('tr-lisbon').bookings;
const [segment] = flight.segments!;

const meta = {
  component: FlightDetail,
  args: { flight, trip: fixtureTrip('tr-lisbon'), travelers: fixtureTravelers },
} satisfies Meta<typeof FlightDetail>;
export default meta;
type Story = StoryObj<typeof meta>;

/** One segment, everyone on it. */
export const Direct: Story = {};
/** Two segments with a short connection, one traveler. */
export const Connection: Story = {
  args: {
    flight: {
      ...flight, title: 'Newark to Porto', travelers: ['t1'],
      segments: [segment, { ...segment, id: 'sg-2', number: '1952', from: 'LIS', to: 'OPO', departs: { local: '2026-09-13T07:30', zone: 'Europe/Lisbon' }, arrives: { local: '2026-09-13T08:25', zone: 'Europe/Lisbon' } }],
    },
  },
};
/** The email had no arrival time. */
export const TimeMissing: Story = { args: { flight: { ...flight, segments: [{ ...segment, arrives: undefined }] } } };
/** Added with nothing but a name. */
export const NoSegments: Story = { args: { flight: { id: 'bk-x', category: 'flight', title: 'Porto to Lisbon', status: 'todo', cost: 0 } } };
