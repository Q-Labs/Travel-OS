import { Badge, type BadgeProps } from '@q-labs/cobalt';
import { flightState } from '../../lib/flights';
import type { Booking, BookingStatus } from '../../lib/types';

const STATUS: Record<BookingStatus, { label: string; variant: BadgeProps['variant'] }> = {
  done: { label: 'Confirmed', variant: 'active' },
  pending: { label: 'Pending', variant: 'info' },
  todo: { label: 'To book', variant: 'default' },
  parsing: { label: 'Reading', variant: 'default' },
  needs_review: { label: 'Needs review', variant: 'warning' },
};

/** A flight's status in words. With a time missing it reads "Needs review", whatever is stored, until the time is added. */
export function FlightStatus({ flight }: { flight: Pick<Booking, 'status' | 'segments'> }) {
  const { label, variant } = STATUS[flightState(flight) === 'time-unknown' ? 'needs_review' : flight.status];
  return <Badge variant={variant}>{label}</Badge>;
}
