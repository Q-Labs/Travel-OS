import { Badge } from '@q-labs/cobalt';
import { fmtMoneyExact } from '../../lib/currency';
import type { Booking, Expense } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { BOOKING_ICONS } from '../atoms/Icon';
import { Sheet } from '../molecules/Sheet';

/** Chooses the booking to start an expense from. One that has the title of an expense started from a booking says it is already added, and can still be chosen: a second payment on the same booking is real. */
export function BookingPickerSheet({ bookings, expenses, currency, onPick, onClose }: {
  bookings: readonly Booking[];
  expenses: readonly Expense[];
  currency: string;
  onPick: (booking: Booking) => void;
  onClose: () => void;
}) {
  const added = new Set(expenses.filter((e) => e.from_booking).map((e) => e.description));
  return (
    <Sheet title="Start from a booking" onClose={onClose}>
      <ul className="ledger-list picker-list">
        {bookings.map((booking, i) => {
          const BookingIcon = BOOKING_ICONS[booking.category];
          return (
            <li key={`${booking.title}-${i}`}>
              <button type="button" className="expense-row" onClick={() => onPick(booking)}>
                <span aria-hidden="true"><BookingIcon /></span>
                <span className="expense-title">{booking.title}</span>
                <span className="expense-amount">{fmtMoneyExact(booking.cost, currency)}</span>
                <span className="expense-meta">
                  {booking.travel_date && <span>{fmtDate(booking.travel_date)}</span>}
                  {added.has(booking.title) && <Badge>Already added</Badge>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
