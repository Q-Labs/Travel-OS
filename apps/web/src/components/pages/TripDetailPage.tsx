import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Skeleton } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { ledgerFor } from '../../lib/ledger';
import { findTripById } from '../../lib/trips';
import type { TripDetail } from '../../lib/types';
import { TripDetailContent } from '../organisms/TripDetailContent';

const EMPTY_DETAIL: TripDetail = {
  itinerary: [],
  bookings: [],
  budget_breakdown: [],
  packing: [],
  documents: [],
};

/** Stands in for a trip while it loads, with about the same footprint, so nothing jumps when it arrives. Only its first line is read out. */
function TripSkeleton() {
  return (
    <div className="trip-loading">
      <p className="sr-only" role="status">Loading trip</p>
      <Skeleton variant="block" className="trip-loading-hero" />
      {[1, 2, 3].map((n) => <Skeleton key={n} variant="block" className="trip-loading-card" />)}
    </div>
  );
}

/**
 * The page for one trip, found by the id in the URL, with one of its flights open when the URL names it. While the account loads it
 * shows a skeleton. An unknown id shows "Trip not found", and a trip with no detail row yet gets an empty one.
 */
export function TripDetailPage() {
  const { trips, tripDetails, loading, today, travelers, expenses, settlements, ledgerError, updateTrip, togglePacked, toggleBookingStatus } = useApp();
  const { tripId, flightId } = useParams() as { tripId: string; flightId?: string };
  const trip = findTripById(trips, tripId);
  const ledger = useMemo(
    () => (trip && !ledgerError ? ledgerFor(trip, expenses, settlements) : null),
    [trip, ledgerError, expenses, settlements],
  );

  if (!trip) {
    if (loading) return <TripSkeleton />;
    return <p className="trip-missing">Trip not found.</p>;
  }

  return (
    <TripDetailContent
      key={trip.id}
      trip={trip}
      tripId={tripId}
      flightId={flightId}
      detail={tripDetails[tripId] ?? EMPTY_DETAIL}
      ledger={ledger}
      today={today}
      travelers={travelers}
      updateTrip={updateTrip}
      togglePacked={togglePacked}
      toggleBookingStatus={toggleBookingStatus}
    />
  );
}
