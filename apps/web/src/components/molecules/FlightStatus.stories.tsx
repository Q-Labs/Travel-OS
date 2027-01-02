import type { Meta, StoryObj } from '@storybook/react-vite';
import { FlightStatus } from './FlightStatus';

const meta = { component: FlightStatus, args: { flight: { status: 'done' } } } satisfies Meta<typeof FlightStatus>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Confirmed: Story = {};
export const Pending: Story = { args: { flight: { status: 'pending' } } };
export const ToBook: Story = { args: { flight: { status: 'todo' } } };
/** Stored as confirmed, but no times are known. */
export const TimeMissing: Story = { args: { flight: { status: 'done', segments: [{ id: 'sg-1', number: '202', from: 'EWR', to: 'LIS' }] } } };
