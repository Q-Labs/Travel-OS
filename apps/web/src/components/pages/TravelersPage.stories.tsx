import type { Meta, StoryObj } from '@storybook/react-vite';
import { TravelersPage } from './TravelersPage';

const meta = { component: TravelersPage, parameters: { layout: 'fullscreen' } } satisfies Meta<typeof TravelersPage>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The five sample people on the sample trips. */
export const Default: Story = {};
/** A new account: just the holder, marked "You". */
export const NewAccount: Story = { parameters: { app: { trips: [], tripDetails: {}, travelers: [] } } };
