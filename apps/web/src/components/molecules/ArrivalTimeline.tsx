import type { ArrivalWindow } from '../../lib/arrivals';
import { describeTime, toInstant } from '../../lib/time';
import type { Traveler } from '../../lib/types';
import { Avatars } from './Avatars';

const MARGIN_MS = 30 * 60_000;

/**
 * A bar for each flight, from departure to landing on one time axis, with the
 * windows people share marked across it (#81). It shows from 720px; the groups
 * under it say the same in words. A flight with no known departure has no bar.
 */
export function ArrivalTimeline({ windows, travelers }: { windows: readonly ArrivalWindow[]; travelers: readonly Traveler[] }) {
  const bars = windows.flatMap((w) => w.landings).flatMap((landing) => {
    const start = toInstant(landing.departs.departs);
    return start === null ? [] : [{ ...landing, start }];
  });
  if (!bars.length) return null;
  const from = Math.min(...bars.map((b) => b.start)) - MARGIN_MS;
  const length = Math.max(...windows.flatMap((w) => w.landings).map((l) => l.at)) + MARGIN_MS - from;
  const place = (start: number, end: number) => ({ left: `${((start - from) / length) * 100}%`, width: `${((end - start) / length) * 100}%` });
  const shared = windows.filter((w) => w.landings.length > 1);
  return (
    <div className="arrival-timeline" role="img" aria-label="Timeline of each flight from departure to landing. The list below gives the same times.">
      {bars.map(({ start, at, from: origin, via, arrives, travelers: on }) => (
        <div key={arrives.id} className="arrival-row">
          <Avatars ids={[...on]} travelers={travelers} max={2} />
          <div className="arrival-track">
            {shared.map(({ landings }) => (
              <span key={landings[0].at} className="arrival-band" style={place(landings[0].at, landings[landings.length - 1].at)} />
            ))}
            <span className="arrival-bar" style={place(start, at)}>{[origin, ...via, arrives.to].join(' › ')} {describeTime(arrives.arrives).text}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
