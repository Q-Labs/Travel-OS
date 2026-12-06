# 0011. Events from the app go to PostHog; Netlify Analytics counts marketing-page visits

| | |
| --- | --- |
| **Status** | Proposed. The owner chose it on 6 Dec 2026 (#188, decision 1) |
| **Written** | 6 Dec 2026, with #188 |
| **Work** | #184, #185, #181 |

## Context

The owner wants to learn from a small number of real trips: which screens are used, which saves fail, which calls are slow. Saved data cannot say that. The handbook (D29) sends events to a table in the project's own database, and says a hosted analytics service is a new vendor that starts with an issue and a decision record. This is that record.

The owner asked for an analytics service, and for one native to Netlify if possible. Netlify's analytics counts pages its servers send. It has no custom events, and Netlify staff have said client-side tracking is not planned ([Netlify answers, Aug 2024](https://answers.netlify.com/t/tracking-custom-events/123508)). This app is a single-page app, so Netlify sees the first page load and nothing after it.

## Decision

1. Events from the browser and from the Edge Functions go to **PostHog**, US cloud.
2. They are sent with plain `fetch` to PostHog's capture endpoint, from the two logger modules. **No PostHog SDK**: no new dependency, no script from another company on the page, no autocapture, no cookies, no session replay. The app decides every field it sends.
3. Every event sets `$process_person_profile: false`, and its `distinct_id` is the account's internal id. PostHog's project is set to discard client IP data, with GeoIP off.
4. `connect-src` in `public/_headers` adds `https://us.i.posthog.com` and nothing else.
5. Demo mode, previews and tests send nothing: the sender is a port, and they hand it a list.
6. **Netlify Analytics** is switched on for the marketing page (#181). It needs no code.

## Runner-up

A table in the app's own Supabase database, as the handbook drafts it. No new vendor, and row-level security keeps it owner-only. It lost because the owner would have to read events with SQL or a dashboard we build, and PostHog gives counts, funnels and trends with nothing built.

## Consequences

- One new vendor, on its free tier (1,000,000 events a month, no card, read 6 Dec 2026). It goes in the README's list of services and in the Privacy page (#177).
- Events are not in the app's database, so they cannot be joined with trips by SQL. The trip id on an event is enough to count by trip.
- Ad blockers will drop some events. Counts read low; acceptable for an invitation-only release.
- The never-list is still enforced in one module per runtime, because nothing is captured automatically.
- Deleting an account (#163) must also delete its events in PostHog, by `distinct_id`.

## Reopen when

Events pass PostHog's free tier, anyone invited lives in the EU, the Privacy lawyer objects to an outside processor, or ad blockers drop enough events that counts mislead. A reverse proxy, once the app has its own domain (#161), is the first answer to the last one.
