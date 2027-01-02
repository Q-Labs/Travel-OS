import { useEffect, useRef, useState } from 'react';
import { Avatar, Badge, Banner, Button, Select, Skeleton } from '@q-labs/cobalt';
import { useAirports } from '../../app/useAirports';
import { useApp } from '../../app/AppContext';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import { travelersOn } from '../../lib/bookings';
import { fmtMoneyIn, HOME_CURRENCY } from '../../lib/currency';
import { matchesIn, matchNames, readBookings, replaceMatches } from '../../lib/filing';
import { draftFlight, draftProblems } from '../../lib/flightDraft';
import { flightState } from '../../lib/flights';
import type { Booking, InboxItem } from '../../lib/types';
import { VendorMark } from '../atoms/VendorMark';
import { Block } from '../molecules/Block';
import { Field } from '../molecules/Field';
import { FlightSegments } from '../molecules/FlightSegments';
import { ParsedCard } from '../molecules/ParsedCard';
import { BookingTravelersSheet } from './BookingTravelersSheet';
import { FlightEditor } from './FlightEditor';

/** What the bookings are worked out against until a trip is picked. */
const NO_TRIP = { travelers: [], budget_currency: HOME_CURRENCY };

const STATUS = {
  parsed: <Badge variant="active">Parsed</Badge>,
  parsing: <Badge>Reading</Badge>,
  needs_review: <Badge variant="warning">Needs review</Badge>,
  pending_trip: <Badge variant="info">Needs a trip</Badge>,
};

/**
 * One forwarded email before it is filed (#84): what was read from it, who it is
 * for, and the trip it goes on, each of which can be corrected. What it shows is
 * what gets filed. Filing saves the bookings first and clears the inbox second,
 * so an email never leaves the inbox without being on a trip.
 */
export function InboxReview({ item, onFiled, onDiscarded }: {
  item: InboxItem;
  onFiled: (tripId: string) => void;
  onDiscarded: () => void;
}) {
  const { trips, tripDetails, travelers, saveBookings, removeInboxItem } = useApp();
  const { parsed, status } = item;
  const isFlight = parsed?.type === 'flight';
  const airports = useAirports(isFlight);
  const [tripId, setTripId] = useState(item.suggested_trip ?? '');
  const [edits, setEdits] = useState<{ currency: string; bookings: Booking[] } | null>(null);
  const [who, setWho] = useState<{ tripId: string; travelers?: string[] } | null>(null);
  const [sheet, setSheet] = useState<'details' | 'who' | null>(null);
  const [filed, setFiled] = useState(false);
  const toFile = useRef<Booking[]>([]);
  // Opening an email is a change of page: focus goes to its subject, so a screen reader starts there.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);

  const offered = trips.filter((t) => t.stage !== 'archived');
  const trip = offered.find((t) => t.id === tripId);
  const { budget_currency: currency, travelers: onTrip } = trip ?? NO_TRIP;

  // What the email says, then what was corrected. A cost that was typed is in the currency of the trip it was typed for.
  const read = readBookings(item, { budget_currency: currency, travelers: onTrip }, travelers, airports);
  const people = who?.tripId === tripId ? who.travelers : read[0]?.travelers;
  const corrected = edits?.bookings.map((b, i) => (edits.currency === currency ? b : { ...b, cost: i === 0 ? read[0].cost : 0 }));
  const bookings = (corrected ?? read).map((b) => ({ ...b, travelers: people }));
  const [first] = bookings;

  const segments = bookings.flatMap((b) => b.segments ?? []);
  const timeMissing = isFlight && flightState({ segments }) === 'time-unknown';
  const noDeparture = segments.some((s) => !s.departs?.local.includes('T'));
  // A flight number the email left out doesn't stop it; times that contradict each other do.
  const wrong = airports && segments.length > 0
    ? [...new Set(draftProblems(draftFlight(bookings, currency), airports, currency).filter((p) => !p.field.endsWith('-number')).map((p) => p.message))]
    : [];
  const matches = matchesIn(bookings, tripDetails[tripId]?.bookings ?? []);
  const [match] = matches.values();
  const { matched, unmatched } = matchNames(parsed?.passengers ?? [], onTrip, travelers);
  const saysWho = matched.length > 0 || who?.tripId === tripId;
  const cost = bookings.reduce((sum, b) => sum + b.cost, 0);
  const foreign = !cost && parsed?.currency && parsed.currency !== currency && parsed.cost > 0 ? fmtMoneyIn(parsed.cost, parsed.currency) : null;

  const filing = useSubmit(
    async () => {
      if (!filed) {
        const saved = await saveBookings(tripId, toFile.current);
        if (!saved.ok) return saved;
        setFiled(true);
      }
      return removeInboxItem(item.id);
    },
    () => onFiled(tripId),
  );
  const discarding = useSubmit(() => removeInboxItem(item.id), onDiscarded);
  const file = (chosen: Booking[]) => {
    toFile.current = chosen;
    void filing.submit();
  };
  const busy = filing.pending || discarding.pending;
  const blocked = busy || !trip || !first || wrong.length > 0;
  const edit = (label: string) => trip && <Button type="button" size="sm" onClick={() => setSheet('details')}>{label}</Button>;

  return (
    <article className="flight-detail inbox-review" aria-label={item.subject}>
      <div className="flight-title">
        <VendorMark vendor={item.vendor} />
        <div className="flight-name">
          <h3 ref={title} tabIndex={-1}>{item.subject}</h3>
          <p>{item.from} · {item.received_ago}</p>
        </div>
        {STATUS[status]}
      </div>

      {status === 'parsing' && (
        <div className="review-parsing">
          <p role="status">Reading the email</p>
          <Skeleton variant="block" height={96} />
          <Skeleton variant="block" height={44} />
        </div>
      )}
      {!parsed && status !== 'parsing' && (
        <Banner tone="unknown" title="We couldn’t read this email">
          {item.note} Add the booking on the trip by hand, then discard this email.
        </Banner>
      )}
      {parsed && item.note && !timeMissing && !edits && <Banner tone="info" title={item.note} />}
      {timeMissing && (
        <Banner tone="warning" title={`We couldn’t read the ${noDeparture ? 'departure' : 'arrival'} time`} action={edit('Add the time')}>
          The email doesn’t give it, and we didn’t guess. Add it now, or file the flight and it will stay marked “Needs review”.
        </Banner>
      )}
      {wrong.length > 0 && <Banner tone="warning" title="These times don’t add up" action={edit('Fix the times')}>{wrong.join(' ')}</Banner>}
      {match && !filed && (
        <Banner
          tone="warning"
          title={`This matches a ${isFlight ? 'flight' : 'booking'} already on the trip`}
          action={
            <div className="review-choices">
              <Button type="button" size="sm" disabled={blocked} onClick={() => file(replaceMatches(bookings, matches, saysWho))}>Replace the existing one</Button>
              <Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={() => file(bookings)}>Keep both</Button>
            </div>
          }
        >
          {[match.title, match.confirmation && `confirmation ${match.confirmation}`].filter(Boolean).join(', ')}. {!saysWho && 'If you replace it, its travelers stay as they are. '}Choose what to do with this email.
        </Banner>
      )}

      {parsed && (
        <div className="review-blocks">
          <Block
            title="What we read"
            action={isFlight && trip && <Button type="button" variant="ghost" size="sm" onClick={() => setSheet('details')}>Edit details</Button>}
            foot={foreign && trip && `The trip is in ${currency}, so this cost is not filed. ${isFlight ? 'Add it under Edit details.' : ''}`}
          >
            {isFlight
              ? bookings.map((b) => <FlightSegments key={b.id} segments={b.segments} airports={airports} />)
              : <div className="review-card"><ParsedCard parsed={parsed} /></div>}
            {isFlight && (
              <dl>
                <div><dt>Confirmation</dt><dd>{first.confirmation ?? 'Not given'}</dd></div>
                <div><dt>Cost</dt><dd>{foreign ?? (cost ? fmtMoneyIn(cost, currency) : 'Not given')}</dd></div>
              </dl>
            )}
          </Block>
          <div className="review-side">
            {trip && (
              <Block
                title="Travelers"
                action={<Button type="button" variant="ghost" size="sm" aria-label="Change who is on this booking" onClick={() => setSheet('who')}>Change</Button>}
                foot={!parsed.passengers?.length ? !who && 'The email names nobody, so this is for everyone on the trip.'
                  : unmatched.length > 0 && `On the ticket, but not matched to anyone on the trip: ${unmatched.join(', ')}.`}
              >
                <ul className="flight-people">
                  {travelers.filter((t) => travelersOn(first, onTrip).includes(t.id)).map((t) => (
                    <li key={t.id}><span aria-hidden="true"><Avatar name={t.name} size="sm" /></span>{t.name}</li>
                  ))}
                </ul>
              </Block>
            )}
            <Block
              title="Trip"
              foot={trip && tripId === item.suggested_trip && item.suggested_confidence !== undefined && `${Math.round(item.suggested_confidence * 100)}% match`}
            >
              <div className="review-card sheet-form">
                <Field id="review-trip" label="File it under">
                  <Select
                    id="review-trip" value={trip ? tripId : ''} disabled={filed} placeholder="Pick a trip"
                    options={offered.map((t) => ({ value: t.id, label: t.destination }))} onChange={(e) => setTripId(e.target.value)}
                  />
                </Field>
              </div>
            </Block>
          </div>
        </div>
      )}

      {filing.error && !filed && (
        <Banner tone="danger" title={`Not filed. ${filing.error.message}`}>The email is still in your inbox and nothing was added to the trip. Try again.</Banner>
      )}
      {filing.error && filed && (
        <Banner tone="danger" title="Filed, but the email is still in your inbox">{filing.error.message} Clearing it will not add the booking again.</Banner>
      )}
      {discarding.error && <Banner tone="danger" title={notSavedMessage(discarding.error).replace('Not saved', 'Not discarded')} />}
      <div className="review-bar">
        {!filed && <Button type="button" variant="ghost" disabled={busy} onClick={discarding.submit}>{discarding.pending ? 'Discarding…' : 'Discard'}</Button>}
        <Button type="button" disabled={blocked || (match !== undefined && !filed)} onClick={() => file(bookings)}>
          {filing.pending ? 'Filing…' : filed ? 'Clear it from the inbox' : timeMissing ? 'File without a time' : 'File to trip'}
        </Button>
      </div>

      {trip && sheet === 'details' && <FlightEditor trip={trip} read={bookings} onApply={(next) => setEdits({ currency, bookings: next })} onClose={() => setSheet(null)} />}
      {trip && sheet === 'who' && (
        <BookingTravelersSheet trip={trip} booking={first} travelers={travelers} onApply={(picked) => setWho({ tripId, travelers: picked })} onClose={() => setSheet(null)} />
      )}
    </article>
  );
}
