import { arrivalsOf } from '../lib/arrivals';
import type { Booking } from '../lib/types';

const flight = (id: string, who: string, from: string, zone: string, departs: string, arrives: string): Booking => ({
  id, category: 'flight', title: `${from} → LIS`, status: 'done', cost: 0, travelers: [who],
  segments: [{ id, carrier: 'TP', number: id, from, to: 'LIS', departs: { local: departs, zone }, arrives: { local: arrives, zone: 'Europe/Lisbon' } }],
});

/** The trip the arrivals stories are about. */
export const arrivalsTrip = { id: 'tr-lisbon', travelers: ['t1', 't2', 't5'] };

/** Three flights to one airport: two people land 45 minutes apart, and a third later in the day. */
export const arrivalFlights: Booking[] = [
  flight('202', 't1', 'EWR', 'America/New_York', '2026-09-12T18:35', '2026-09-13T06:25'),
  flight('258', 't2', 'YYZ', 'America/Toronto', '2026-09-12T19:10', '2026-09-13T07:10'),
  flight('1351', 't5', 'LHR', 'Europe/London', '2026-09-13T09:05', '2026-09-13T11:50'),
];

/** The same flights as arrival windows. */
export const arrivalWindows = arrivalsOf(arrivalFlights, arrivalsTrip.travelers).points[0].windows;

/** A van for the two who land together. */
export const arrivalVan: Booking = {
  id: 'van', category: 'transport', title: 'Airport van', status: 'done', cost: 0, travelers: ['t1', 't2'],
  start: { local: '2026-09-13T07:45', zone: 'Europe/Lisbon' },
};
