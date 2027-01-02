import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn, mocked } from 'storybook/test';
import { deleteInboxItem, upsertTripDetail } from '../../lib/db';
import { fail } from '../../lib/result';
import { fixtureDetail, fixtureInboxItem } from '../../storybook/fixtures';
import { readFlight } from '../../storybook/inbox';
import { InboxReview } from './InboxReview';

const item = readFlight();
const [one, two] = item.parsed!.segments!;
const [booked] = fixtureDetail('tr-lisbon').bookings;

const meta = { component: InboxReview, args: { item, onFiled: fn(), onDiscarded: fn() } } satisfies Meta<typeof InboxReview>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Read in full, for both travelers on the trip. */
export const Complete: Story = {};
/** Still being read: nothing can be filed yet. */
export const Parsing: Story = { args: { item: { ...item, status: 'parsing', parsed: null, suggested_trip: undefined } } };
/** The reply could not be used. */
export const NotRead: Story = { args: { item: { ...item, status: 'needs_review', parsed: null, note: 'The reply was cut off at the length limit.' } } };
/** A price in another currency, a name that is nobody on the trip, and no trip suggested at first. */
export const OtherCurrency: Story = { args: { item: { ...item, parsed: { ...item.parsed!, currency: 'EUR', passengers: ['EMERSON/QUINCY', 'EMERSON/BLAKE'] } } } };
export const Hotel: Story = { args: { item: fixtureInboxItem('in-1') } };
/** Press "File to trip": the save fails and the email stays. */
export const NotFiled: Story = {
  beforeEach: () => {
    mocked(upsertTripDetail).mockResolvedValue(fail('offline', 'There’s no connection.'));
    mocked(deleteInboxItem).mockResolvedValue(fail('offline', 'There’s no connection.'));
  },
};
/** The email gives no departure time for the second flight. */
export const TimeMissing: Story = { args: { item: { ...item, status: 'needs_review', parsed: { ...item.parsed!, segments: [one, { ...two, departs: { ...two.departs!, local: '2026-09-13' } }] } } } };
/** The flight is on the trip already. */
export const Duplicate: Story = { args: { item: { ...item, status: 'needs_review', parsed: { ...item.parsed!, segments: booked.segments, confirmation: booked.confirmation! } } } };
