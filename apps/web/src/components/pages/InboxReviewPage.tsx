import { Link, useNavigate, useParams } from 'react-router-dom';
import { Skeleton } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { Icon } from '../atoms/Icon';
import { EmptyState } from '../molecules/EmptyState';
import { InboxReview } from '../organisms/InboxReview';

/**
 * The page for one forwarded email, found by the id in the URL (#84). Filing it
 * opens the trip it is now on; discarding it goes back to the inbox. An email
 * that is not in the inbox says so, because a second device may have filed it.
 */
export function InboxReviewPage() {
  const { inbox, loading, trips, notify } = useApp();
  const { itemId } = useParams();
  const navigate = useNavigate();
  const item = inbox.find((i) => i.id === itemId);

  return (
    <div className="inbox-review-page">
      <Link className="flight-back" to="/app/inbox"><Icon.ChevronLeft /> Inbox</Link>
      {item && (
        <InboxReview
          // Starts over when the email has been read, with the trip that was suggested.
          key={`${item.id} ${item.status}`}
          item={item}
          onFiled={(tripId) => {
            navigate(`/app/trip/${tripId}`);
            notify(`Filed to ${trips.find((t) => t.id === tripId)?.destination}.`);
          }}
          onDiscarded={() => {
            navigate('/app/inbox');
            notify('Discarded.');
          }}
        />
      )}
      {!item && loading && (
        <>
          <p className="sr-only" role="status">Loading the email</p>
          <Skeleton variant="block" height={240} />
        </>
      )}
      {!item && !loading && <EmptyState title="Not in the inbox." body="This email was filed or discarded." />}
    </div>
  );
}
