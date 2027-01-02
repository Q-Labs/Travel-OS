import { Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../../app/AppContext';
import { FLAG_TWEAKS } from '../../lib/flags';
import { daysBetween } from '../../lib/utils';
import type { Trip } from '../../lib/types';
import { Banner, Button, DashboardLayout } from '@q-labs/cobalt';
import { AddTripModal } from '../organisms/AddTripModal';
import { IntegrationsModal } from '../organisms/IntegrationsModal';
import { notSavedMessage } from '../../app/useSubmit';
import { ErrorState } from '../molecules/ErrorState';
import { NoticeRegion } from '../molecules/NoticeRegion';
import { OfflineBar } from '../organisms/OfflineBar';
import { Sidebar } from '../organisms/Sidebar';
import { Topbar } from '../organisms/Topbar';
import { TweaksPanel } from '../organisms/TweaksPanel';

type OutletCtx = { trips: Trip[] };

/** Formats a date's local calendar day as a long date, such as `April 20, 2026`. */
export function localDateLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/** The greeting for an hour of the day: morning before noon, afternoon before 6pm, evening after. It defaults to the current hour. */
export function greeting(h = new Date().getHours()) {
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/**
 * The signed-in frame: the sidebar, a top bar whose title and subtitle depend
 * on the page, the page itself, and the new-trip dialog, the integrations
 * dialog and, when its flag is on, the tweaks panel while they are open.
 */
export function AppLayout() {
  const { trips, inbox, today, showModal, showIntegrations, tweaksOpen, loadError, saveError, reload, retrySave, notice } = useApp();
  const { pathname } = useLocation();
  const [, , segment, opened] = pathname.split('/');
  const reviewing = segment === 'inbox' && Boolean(opened);

  const soonCount = trips.filter((t) => {
    if (!t.start_date) return false;
    const d = daysBetween(today, t.start_date);
    return d >= 0 && d <= 30;
  }).length;

  const todayLabel = localDateLabel(today);

  const soonLabel = soonCount === 1 ? `${soonCount} trip within 30 days` : `${soonCount} trips within 30 days`;

  const topbarContent: Record<string, { title: string; subtitle: string }> = {
    pipeline: { title: `${greeting()}, Quincy.`, subtitle: `${todayLabel} · ${soonLabel}` },
    inbox: { title: 'Inbox.', subtitle: `Forwarded confirmations · ${inbox.length} items` },
    calendar: { title: 'Calendar.', subtitle: 'Everything in motion on one page' },
    archive: { title: 'Archive.', subtitle: "Every trip you've completed" },
    travelers: { title: 'Travelers.', subtitle: 'The people on your trips' },
  };
  const topbar = reviewing
    ? { title: 'Review before filing.', subtitle: 'Nothing is on a trip until you file it' }
    : topbarContent[segment];

  return (
    <>
      <OfflineBar />
      <DashboardLayout
        className={segment === 'trip' ? 'is-trip' : reviewing ? 'is-review' : undefined}
        sidebar={<Sidebar />}
        topbar={topbar ? <Topbar title={topbar.title} subtitle={topbar.subtitle} /> : null}
      >
        {saveError && (
          <Banner
            tone="danger"
            title={notSavedMessage(saveError)}
            action={<Button variant="ghost" size="sm" onClick={retrySave}>Try again</Button>}
          />
        )}
        {loadError ? (
          <ErrorState
            title="Could not load your trips"
            body={loadError.message}
            action={{ label: 'Try again', onClick: reload }}
          />
        ) : (
          <Outlet context={{ trips } satisfies OutletCtx} />
        )}
      </DashboardLayout>
      <NoticeRegion message={notice} />
      {showModal && <AddTripModal />}
      {showIntegrations && <IntegrationsModal />}
      {FLAG_TWEAKS && tweaksOpen && <TweaksPanel />}
    </>
  );
}
