import type { AirportIndex } from '../../lib/airports';
import { cityOf, connectionBetween, flightMinutes, formatDuration } from '../../lib/flights';
import { describeTime, type ClockSetting, type ScheduledTime } from '../../lib/time';
import type { Segment } from '../../lib/types';
import { Icon } from '../atoms/Icon';

/** One end of a segment: the airport's local time, its code and zone. A screen reader also hears the city and the day. */
function LegEnd({ time, after, code, airports, clock }: {
  time: ScheduledTime;
  after?: ScheduledTime;
  code: string;
  airports: AirportIndex | null;
  clock?: ClockSetting;
}) {
  const shown = describeTime(time, { after, clock });
  return (
    <div className="leg-end">
      <span className={shown.known ? 'leg-time' : 'leg-time leg-unknown'}>
        {shown.text}
        {shown.dayMark && <sup aria-hidden="true">{shown.dayMark}</sup>}
      </span>
      <span className="leg-code">{code}{shown.zone && <span className="leg-zone"> {shown.zone}</span>}</span>
      <span className="sr-only">{[cityOf(code, airports), shown.dayLabel].filter(Boolean).join(', ')}</span>
    </div>
  );
}

/** The line between two segments: how long the connection is and where, or that it isn't known. */
function ConnectionLine({ landed, next, airports }: { landed: Segment; next: Segment; airports: AirportIndex | null }) {
  const gap = connectionBetween(landed, next);
  const city = cityOf(landed.to, airports);
  const words = () => {
    // Leaving from somewhere else: the traveler doesn't wait, or stay, where they landed.
    const change = landed.to === next.from ? null : `Change of airport, ${landed.to} to ${next.from}`;
    if (gap.kind === 'unknown') return `${change ?? `Connection in ${city}`} · time not known`;
    const days = Math.round(gap.minutes / 1440);
    const length = gap.kind === 'stay' ? `${days} ${days === 1 ? 'day' : 'days'}` : formatDuration(gap.minutes);
    if (change) return `${change} · ${length}${gap.kind === 'short' ? ' · short connection' : ''}`;
    if (gap.kind === 'stay') return `${length} in ${city}`;
    return gap.kind === 'short' ? `${length} in ${city} · short connection` : `${length} connection in ${city}`;
  };
  return (
    <div className={gap.kind === 'short' ? 'connection connection-short' : 'connection'}>
      <Icon.Clock aria-hidden="true" />
      <span>{words()}</span>
    </div>
  );
}

/**
 * A flight's segments in order: each with both local times, the flight number
 * and how long it takes, and the connection before the next. What is not known
 * says so. A flight with no segments shows a dashed placeholder of about the
 * same size. `airports` names the cities; until it has loaded, codes stand in.
 */
export function FlightSegments({ segments, airports, clock }: {
  segments: Segment[] | undefined;
  airports: AirportIndex | null;
  /** 12 or 24-hour; the device's setting when left out. */
  clock?: ClockSetting;
}) {
  if (!segments?.length) return <p className="no-segments">No flight details yet. Add segments to see times and who lands when.</p>;
  return (
    <ol className="flight-segments">
      {segments.map((segment, i) => {
        const minutes = flightMinutes(segment);
        const number = [segment.carrier, segment.number].filter(Boolean).join(' ');
        return (
          <li key={segment.id}>
            {i > 0 && <ConnectionLine landed={segments[i - 1]} next={segment} airports={airports} />}
            <div className="leg">
              <LegEnd time={segment.departs} code={segment.from} airports={airports} clock={clock} />
              <div className="leg-middle">
                <span>{number || 'Flight number not known'}</span>
                <span className="leg-line" aria-hidden="true" />
                <span>{minutes === null ? 'Duration not known' : formatDuration(minutes)}</span>
              </div>
              <LegEnd time={segment.arrives} after={segment.departs} code={segment.to} airports={airports} clock={clock} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
