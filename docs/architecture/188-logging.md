# Target architecture: logging (#188)

What the app will record while it runs, where each record goes, and what is never in one. The starting point is [`../architecture.md`](../architecture.md), section "What it records". Each choice has a record in [`../decisions/`](../decisions/README.md). The standard is the Engineering Handbook's [Logging](https://github.com/qiheme/handbook/blob/master/standards/logging.md) page (D29); where this app differs, [Differences from the handbook](#differences-from-the-handbook) says so.

**Status: proposed.** The owner answered decisions 1 to 6 on 6 Dec 2026. The pull request that adds this page makes it accepted. Decisions 7 and 8 stay open (below). Nothing here is built yet.

## The plan on one page

| # | Change | Why | Where the work is |
| --- | --- | --- | --- |
| 1 | Events from the app go to **PostHog** (US cloud), sent with plain `fetch`, no SDK. Netlify's own analytics counts visits to the marketing page | The owner wants a hosted analytics service. Netlify's analytics counts pages it serves and has no custom events, so it cannot see inside a single-page app | #184, #185, #181 · [0011](../decisions/0011-events-go-to-posthog.md) |
| 2 | One event per call, written when the call ends | Enough to count failures and time calls. A start event is a planned follow-up | #185 · [0012](../decisions/0012-one-event-per-call-at-the-end.md) |
| 3 | No request or response body is ever kept, in an event or a log | A body is what a person typed or what a booking says | #184, #185 · [0013](../decisions/0013-no-bodies-in-any-record.md) |
| 4 | The first release logs screens, answers and calls, from four places in the code. Taps that save nothing come later | Four hooks cover every screen and every save; 149 hand-placed actions do not need to be written first | #184 · [0014](../decisions/0014-first-release-logs-screens-answers-calls.md) |
| 5 | An event made while the network is down is dropped | No offline queue in this release ([0010](../decisions/0010-no-offline-no-storage-in-this-release.md)) | #184 · [0015](../decisions/0015-events-made-offline-are-dropped.md) |
| 6 | The calendar feed is logged like any other call, and is the first to thin out | Simple first; volume is unknown until it is measured | #185 · [0016](../decisions/0016-calendar-feed-logged-like-any-call.md) |
| 7 | How long events are kept | **Open.** Waits for the lawyer who reviews the Privacy page (#177) | — |
| 8 | Whether a person can turn logging off | **Open.** Waits for the same lawyer, and for a screen if the answer is yes | — |
| 9 | One logger module per runtime; `console` only inside it | Handbook D29: the never-list is enforced in one place | #184, #185 |

## Target picture

```mermaid
flowchart LR
    subgraph browser["Browser"]
        router["Router<br/>screen shown"]
        commit["commit<br/>the app answers"]
        port["Data port<br/>a call ends"]
        log["lib/log.ts<br/>names, allowed fields"]
        router & commit & port --> log
    end

    subgraph supa["Supabase"]
        fn["Edge Functions<br/>wrapper: one line per run,<br/>one event per outside call"]
        flog["_shared/log.ts"]
        stdout[("Function logs")]
        fn --> flog --> stdout
    end

    ph[("PostHog, US cloud<br/>events")]
    nla[("Netlify Analytics<br/>marketing page visits")]
    devtools["Browser console<br/>warn and error only"]

    log -->|"fetch, keepalive"| ph
    log --> devtools
    flog -->|"fetch"| ph
    visitor(["Signed-out visitor"]) -->|"page served"| nla
```

Error reports (uncaught errors) have no home yet: #164 chooses one. Until then the handbook's interim rule holds.

## What changes, layer by layer

| Layer | Today | Target | Story |
| --- | --- | --- | --- |
| Browser log lines | Four tagged `console.warn` calls in three files | Only `apps/web/src/lib/log.ts` calls `console`; `warn` and `error` only; ESLint `no-console` everywhere else | #184 |
| Function log lines | Six tagged `console` calls in four files | Only `supabase/functions/_shared/log.ts` calls `console`; one JSON object per line; one line when a run ends, one per outside call; every line carries the request id | #185 |
| Events | None | PostHog, from both runtimes, through the two logger modules | #184, #185 |
| Request ids | None | Every function takes a UUID `x-request-id` or makes one, puts it on every line and event, and returns it | #185 |
| Marketing page visits | None | Netlify Analytics, switched on in the Netlify project. No code | #181 |
| Content-Security-Policy | No analytics origin | `connect-src` adds `https://us.i.posthog.com`, and nothing else | #184 |
| Demo mode and tests | — | The sender is a port. Demo mode and tests hand it a list; no event leaves a preview | #184 |

## Data

### Kinds of event

| Kind | Written when | From | Story |
| --- | --- | --- | --- |
| `screen.shown` | The router settles on a screen and its state | Browser: the router | #184 |
| `app.answered` | `commit` settles a change: saved, refused, or no connection | Browser: `commit` | #184 |
| `call.ended` (browser) | A data-port function, an auth call, or a call to Open-Meteo, Frankfurter or Wikipedia ends | Browser: the data port and the three clients | #185 |
| `call.ended` (server) | A function run ends, and each outside call it makes ends | Edge Functions: the wrapper each is built with | #185 |
| A person's tap that saves nothing | — | Later, by decision 4 | — |

### Fields of an event

| Field | Value | Never |
| --- | --- | --- |
| `event` | A name from the typed list in the logger | Built from data |
| `distinct_id` | The account's internal id; in a function run with no account, the request id | An email address |
| `timestamp` | When it ended | — |
| `properties.session` | A random UUID made when the page loads, kept in memory | Stored on the device |
| `properties.screen`, `properties.state` | From the fixed list of screens and states | A URL or query string |
| `properties.trip` | The trip's internal id, when there is one | Its destination or dates |
| `properties.outcome` | `ok`, `refused`, `offline`, `failed` | Another service's error text |
| `properties.release` | The package version and commit | — |
| `properties.device` | `phone`, `tablet` or `desktop` | Anything more specific |
| A call adds: `where`, `name`, `ms`, `status`, `reason`, `cause`, `request_id` | `reason` from a fixed list of codes | Headers, bodies, addresses |
| `properties.$process_person_profile` | `false`: PostHog keeps no person profile | — |

The never-list is the handbook's, plus this app's: anything a person typed, names and email addresses, destinations, travel dates, flight numbers and confirmation codes, passport details, amounts and who owes whom, any part of a forwarded email, request and response bodies, headers and addresses, another service's error text, and location.

### PostHog project settings, set by the owner once

| Setting | Value | Why |
| --- | --- | --- |
| Region | US cloud | The default, and where the owner is. Reopen if anyone invited lives in the EU |
| Discard client IP data | On | PostHog records the sender's address and looks up a location by default. Both are on the never-list |
| GeoIP enrichment | Off | The same |
| Autocapture, session replay, heatmaps, surveys | Off | They are SDK features. With no SDK they cannot run, but off is the record of intent |
| Data retention | Waits for decision 7 | — |

The project token is a public, write-only value (it can send events, not read them). It goes in a Vite variable for the browser and a function secret for the server, both named in the README.

## Server functions

| Function | Change in this epic |
| --- | --- |
| `calendar-feed` | Built with the logging wrapper: one line and one `call.ended` event per request (decision 6) |
| `inbox-ingest` | The wrapper, plus one event for the model call: model name, tokens, duration, outcome. Never the email or the reply |
| `insights-refresh` | The wrapper, plus one event per Open-Meteo call, and one line per run with counts |

## Environments

| Environment | Events go to | Logs go to |
| --- | --- | --- |
| Production | PostHog | Supabase function logs; the browser console for `warn` and `error` |
| Preview (demo mode) | A list in memory. Nothing is sent | The browser console |
| Unit and end-to-end tests | A list the test reads back | A list the test reads back |

## Story map

| Story | What it changes underneath | Needs first |
| --- | --- | --- |
| #184 | `lib/log.ts`, the event sender, the four hooks, the CSP origin, `no-console` in `apps/web/src` | This page; #73 (the `offline` outcome); #177 for the words that tell people what is logged |
| #185 | `_shared/log.ts`, the function wrapper, request ids, the server's PostHog sender | #184 (event fields and names); #120, #121, #122 (done) |
| #181 | Netlify Analytics switched on for the marketing page | #172 |
| #164 | Where error reports go | The owner's choice of service |

## Order

| Wave | Stories | Must land before |
| --- | --- | --- |
| 1 | This page and records 0011 to 0016 | #184 |
| 2 | #184 | #185, and the first invited person (milestone 10a) |
| 3 | #185 | The first invited person |
| Later | Start-and-end events for calls (reopens 0012); taps that save nothing (reopens 0014); retention and opt-out once the lawyer answers | — |

## Running cost

| Change | Effect on cost |
| --- | --- |
| PostHog | The first 1,000,000 events a month are free, with no card required ([PostHog, read 6 Dec 2026](https://posthog.com/docs/product-analytics/pricing)). An invitation-only release is far below that. Not measured |
| Netlify Analytics | Listed under every Netlify plan, with history kept 1 day on Free, 7 on Personal, 30 on Pro ([Netlify pricing, read 6 Dec 2026](https://www.netlify.com/pricing/)). Whether it adds a charge on this account's plan is **not verified**: the page says to check the dashboard |
| Function logs | Supabase's own; no change |

## Differences from the handbook

| Handbook (D29) | Here | Recorded in |
| --- | --- | --- |
| "Events go to a table in the project's own database." A hosted service is a new vendor, starting with an issue and a decision record | Events go to PostHog | [0011](../decisions/0011-events-go-to-posthog.md). The handbook allows it through a record |
| "One event per thing that happened, written when it ends" | The same for now. The owner wants a start event plus a success-or-fail event later, which will differ | [0012](../decisions/0012-one-event-per-call-at-the-end.md) |
| "Row-level security is on, and no policy lets a signed-in user read events" | No events table. Only the owner's PostHog login reads events | 0011 |

## Risks and what is not verified

| Risk or gap | Effect | Settled by |
| --- | --- | --- |
| Ad blockers drop requests to `posthog.com` | Some events from some people are missing; counts read low | Accepted for an invitation-only release. A reverse proxy needs a custom domain (PostHog's Netlify guide says `.netlify.app` breaks it), so it waits for the domain (#161) |
| PostHog keeps an address or location if the project settings are left at default | A never-list item is stored by the vendor | The owner's one-time settings above, checked in #184's verification |
| The Privacy page must name PostHog as a processor | A person is not told who holds their events | #177 and its lawyer |
| Netlify Analytics cost on this plan | Unknown | The owner's Netlify dashboard |
| Volume from the calendar feed | Unknown | Measured after #185; decision 6 says it is the first to thin |
