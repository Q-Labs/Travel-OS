import type { InboxItem } from '../lib/types';

/** A Lufthansa confirmation that was read in full: Newark to Lisbon through Frankfurt, for both travelers on the Lisbon trip. */
export function readFlight(): InboxItem {
  return {
    id: 'in-lh', source: 'email', vendor: 'Lufthansa', subject: 'Booking details | Departure: 12 September 2026 | EWR-LIS',
    from: 'online@booking.lufthansa.com', received_ago: '2 hours ago', status: 'parsed', suggested_trip: 'tr-lisbon', suggested_confidence: 0.93,
    parsed: {
      type: 'flight', title: 'Newark to Lisbon', dates: '12 Sep 2026', cost: 1836, currency: 'USD', confirmation: 'K8WQ3Z',
      passengers: ['EMERSON/QUINCY', 'EMERSON/MAREN'],
      segments: [
        {
          id: 'in-lh-1', carrier: 'LH', number: '411', from: 'EWR', to: 'FRA',
          departs: { local: '2026-09-12T17:55', zone: 'America/New_York' }, arrives: { local: '2026-09-13T07:25', zone: 'Europe/Berlin' },
        },
        {
          id: 'in-lh-2', carrier: 'LH', number: '1166', from: 'FRA', to: 'LIS',
          departs: { local: '2026-09-13T09:20', zone: 'Europe/Berlin' }, arrives: { local: '2026-09-13T11:15', zone: 'Europe/Lisbon' },
        },
      ],
    },
  };
}
