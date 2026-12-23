import { Link } from 'react-router-dom';
import type { Traveler } from '../../lib/types';
import { Icon } from '../atoms/Icon';
import { Avatars } from './Avatars';

/**
 * The top bar of a trip on a phone (under 720px): back to the pipeline, the
 * trip's name and who is on it. There is no bottom navigation. It is always
 * rendered and the stylesheet hides it from 720px up, where the sidebar and the
 * hero take over, so widening the window changes nothing that was on screen. It
 * stays at the top as the page scrolls and clears the notch (#72).
 */
export function PhoneTripBar({ name, travelers, backTo = '/app/pipeline' }: {
  name: string;
  travelers: readonly Traveler[];
  backTo?: string;
}) {
  return (
    <header className="phone-bar">
      <Link className="phone-bar-back" to={backTo} aria-label="Back to all trips">
        <Icon.ChevronLeft />
      </Link>
      <h2 className="phone-bar-title">{name}</h2>
      <Avatars ids={travelers.map((t) => t.id)} travelers={travelers} max={3} />
    </header>
  );
}
