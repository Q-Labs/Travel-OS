import type { Integration } from './types';

/**
 * The rows of the Integrations dialog: how bookings get into the app. Every row
 * either works (the forwarding inbox and the calendar feed, once the user has a
 * token) or says plainly to forward the email. Nothing that is not built is
 * listed (#137); a new integration joins this list when it ships.
 */
export const INTEGRATIONS: Integration[] = [
  { key: 'forward', name: 'Forwarding inbox', desc: 'Forward any confirmation to your own address and it lands in the Inbox, read and matched to a trip.', status: 'available', meta: null },
  { key: 'calendar', name: 'Calendar export', desc: 'Subscribe to your trips and confirmed bookings as an iCal feed.', status: 'available', meta: '/api/calendar/<token>' },
  { key: 'airbnb', name: 'Airbnb', desc: 'No public API. Forward the confirmation email to your inbox address.', status: 'email-only', meta: null },
  { key: 'opentable', name: 'OpenTable', desc: 'Forward the reservation email to your inbox address.', status: 'email-only', meta: null },
];
