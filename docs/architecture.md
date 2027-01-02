# Architecture: as built

What Travel OS is made of today, where each part runs, and why. This page describes `main` and production as they are. It changes in the same pull request as the code it describes (docs parity).

- **Where the app is going:** [`architecture/52-execution-grade-trips.md`](architecture/52-execution-grade-trips.md), and for logging [`architecture/188-logging.md`](architecture/188-logging.md).
- **Why each choice was made:** [`decisions/`](decisions/README.md).
- **The standard this is measured against:** the [Engineering Handbook](https://github.com/qiheme/handbook), [Web app](https://github.com/qiheme/handbook/blob/master/blueprints/web-app.md) blueprint.

**Checked on 27 Nov 2026** against `main` at `e9e9c23`, the old host's deployment record and the Supabase project. The handbook comparison uses its default branch as of the same day, after the Storybook and JSDoc rules (D26, D27) were added. Anything that could not be checked is listed under [Not verified](#not-verified).

## The system in one picture

```mermaid
flowchart LR
    user(["Traveler<br/>browser"])
    mail(["Email provider<br/>inbound webhook"])
    cal(["Calendar app<br/>polls a feed"])

    subgraph host["Netlify"]
        spa["Single-page app<br/>React + Vite, static files"]
    end

    subgraph supa["Supabase"]
        feed["Edge Function<br/>calendar-feed"]
        ingest["Edge Function<br/>inbox-ingest"]
        refresh["Edge Function<br/>insights-refresh"]
        cron["Supabase Cron<br/>daily 06:00 UTC"]
        auth["Auth"]
        api["Data API<br/>row-level security"]
        rt["Realtime"]
        db[("Postgres")]
    end

    claude["Anthropic<br/>Claude Haiku"]
    meteo["Open-Meteo"]
    fx["Frankfurter"]
    wiki["Wikipedia"]

    user --> spa
    user -->|"sign in"| auth
    user -->|"supabase-js<br/>publishable key + session"| api --> db
    rt -->|"inbox changes"| user
    user -->|"keyless, from the browser"| meteo & fx & wiki

    mail --> ingest -->|"parse"| claude
    ingest -->|"service role"| db
    cron --> refresh -->|"forecast"| meteo
    refresh -->|"service role"| db
    cal --> feed -->|"service role"| db
    db --> rt
```

## Where each part runs

| Part | Runs on | Talks to the database as | Source |
| --- | --- | --- | --- |
| The app | The browser, served as static files | The signed-in user, through row-level security | `apps/web/src/` |
| Sign-in | Supabase Auth: magic link and password; Google behind `FLAG_SIGNIN_GOOGLE` (off) | — | `lib/db.ts` |
| Inbox ingest | A Supabase Edge Function (#121) | The service role | `supabase/functions/inbox-ingest/index.ts`, logic in `supabase/functions/_shared/inboxIngest.ts` |
| Insights refresh | A Supabase Edge Function, started by Supabase Cron (#122) | The service role | `supabase/functions/insights-refresh/index.ts`, logic in `supabase/functions/_shared/insightsRefresh.ts`; the schedule is `supabase/migrations/20261202000000_schedule_insights_refresh.sql` |
| Calendar feed | A Supabase Edge Function, reached through the site's own domain (#120) | The service role | `supabase/functions/calendar-feed/index.ts`, logic in `supabase/functions/_shared/calendarFeed.ts` |
| Schema | SQL files, tested in CI and applied by the release (`npm run db:migrate`) | — | `supabase/migrations/` |

This is the handbook's **browser-direct** pattern: the browser reads and writes its own rows, and database policies decide what it may see. See [decision 0001](decisions/0001-blueprint-web-app-browser-direct.md).

## Code layout and layers

```mermaid
flowchart TB
    pages["components/pages<br/><i>one per route</i>"] --> organisms["components/organisms<br/><i>may call useApp()</i>"]
    organisms --> molecules["components/molecules<br/><i>props only</i>"] --> atoms["components/atoms<br/><i>props only</i>"]
    pages & organisms --> ctx["app/AppContext<br/><i>all state, every action</i>"]
    ctx --> dbts["lib/db.ts<br/><i>every Supabase call</i>"]
    dbts --> client["lib/supabase.ts"]
    dbts --> rows["lib/rows.ts<br/><i>row to domain mappers</i>"]
    fns["supabase/functions/*<br/><i>server functions</i>"] --> rows
    fns --> pure["lib/insights.ts · lib/ical.ts · lib/inboundEmail.ts<br/>lib/clients/*<br/><i>pure, dependencies injected</i>"]
    molecules -. "two molecules fetch keyless APIs" .-> pure
```

| Rule | Enforced by |
| --- | --- |
| A component level imports from its own level or below, never above | `components/layers.test.ts` |
| Anything Cobalt provides is imported, not rebuilt | `components/cobalt-usage.test.ts` |
| Only organisms and pages call `useApp()` | Convention in `CLAUDE.md` |
| One clock for the screens: `AppProvider` reads today's date once (`lib/clock.ts`) and every screen takes it from `useApp().today`; nothing imports a date from `lib/data.ts`. On the sample data (a demo build, no database, the tests) it is pinned to 20 April 2026 so the fixtures and visual baselines stay stable (#134) | `AppLayout.test.tsx`, `dashboards.test.tsx` pin other days and check the figures move |
| An action that calls the server shows its failure where it was taken and shows nothing as saved until the server confirms (decisions 0004, 0005, 0010, #73): a form uses `useSubmit` and keeps its sheet open with everything typed, showing "Not saved. <reason>" inside it (a lost connection is the `offline` code, "There's no connection."), and the same button saves again with the same browser-made id (`lib/ids.ts`); a one-tap action fails into the page banner with "Try again" (`retrySave`); `OfflineBar` appears once when the browser goes offline; a confirmed save shows "Saved." through `notify`. Every sheet and dialog is Cobalt's `Modal`, a native `<dialog>` (a sheet from the bottom under 720px): the browser keeps the page behind it out of reach and Tab inside, and Esc, or the back gesture in Chrome on Android, closes the one on top and focus goes back to the button that opened it. `Banner` and `Toast` are Cobalt's too (`NoticeRegion` holds the toast in one lasting status region) | `useSubmit.test.tsx`, `AddTripModal.save.test.tsx`, `useAccountData.test.tsx`, `AppLayout.test.tsx`, `e2e/integration/sheets.spec.ts` |
| Under 720px a trip has a phone shell (#72): `PhoneTripBar` (back, trip name, travelers) sticks to the top, the Cobalt sidebar is hidden on trip routes (`is-trip` on the layout, `app-sidebar` on the sidebar), the tab strip is one row that scrolls sideways, and there is no bottom navigation. The tab strip is a roving-tabindex `tablist`: Left/Right wrap, Home/End jump, and the selection follows focus. `viewport-fit=cover` plus `env(safe-area-inset-*)` keep the bar and the content clear of a notch and the home indicator. Nothing is added or removed at 720px: the bar is always rendered and hidden by CSS above it | `PhoneTripBar.test.tsx`, `TripDetailContent.test.tsx` |
| The people on trips are the account's own (`travelers` table, `useApp().travelers`): a new account lists one traveler, the holder, marked "You" and named from their sign-in email until they rename themselves (`lib/travelers.ts`); a traveler on a booking or an expense cannot be removed, and removing one takes them off their trips (rule O-26, #135). Nothing outside sample-data code imports `TRAVELERS` | `lib/travelers.test.ts`, `TravelersPage.test.tsx`, `TravelerSheets.save.test.tsx` |
| The airport list is a static file (`lib/airports.data.ts`, generated, MIT source) loaded on demand by `loadAirports()` from `AirportField` focus or a readiness or rights check, so it is a chunk of its own and not in the first download; an unknown code is accepted and resolves to "Unknown" with a reason (decision 0007, #74) | `lib/airports.test.ts`, `AirportField.test.tsx` |
| Every clock time shown goes through `lib/time.ts`: the airport's wall time with its zone label (never converted to the traveler's zone), the device's 12 or 24-hour setting, a `+1` mark with "next day" for a screen reader, and "Time not known" for an empty time. `toInstant` is the one wall-time-to-moment conversion, exact across a daylight-saving change (decision 0008, #71) | `lib/time.test.ts` |
| "Spent", shares and balances come only from the expenses, through `lib/ledger.ts`, in whole minor units (decision 0009, #94, #98). Every total uses the home amount recorded on the expense, never a rate looked up now. An expense with no rate is in no total and is counted in words. If the expenses did not load, a figure is a dash, never zero | `lib/ledger.test.ts`, `components/pages/spent.test.tsx` |
| The Budget tab is `LedgerPanel` (#95, #96, #97): it holds the view switch, the loading and error states, the warnings and the sheets, and hands the ledger down as props. A rate is fetched once per currency and day from the browser (`useDatedRate`), a save waits for it at most 8 seconds, and a rate that was recorded is reused until the currency or date changes | `components/pages/ledger.test.tsx`, `ledger.editor.test.tsx`, `ledger.balances.test.tsx`, `app/useDatedRate.test.tsx`, `e2e/integration/ledger.spec.ts` |
| A flight is typed in `FlightEditor` (#80) and saved by `saveBookings`, which replaces a trip's bookings by id or adds them, and writes the bookings alone. What the form holds, what stops a save and what it becomes are pure functions in `lib/flightDraft.ts`. A return is a booking of its own, and the cost goes on the first flight only. Saving waits for the airport list, because each time is stored with its airport's zone; a code not in the list saves with no zone. A trip whose stored detail could not be read in full refuses the save and says so | `FlightEditor.test.tsx`, `flightDraft.test.ts`, `AppContext.locked.test.tsx` |
| A flight has its own address, `/app/trip/<trip>/flight/<booking>` (#79), so the back button and gesture close it. The trip's page renders it: `FlightDetail` sits beside the bookings from 1100px and replaces them and the hero below that. Opening it moves focus to its title; closing it moves focus back to its card | `TripDetailPage.test.tsx`, `FlightDetail.test.tsx` |
| A booking that names no travelers is for everyone on the trip (`travelersOn`), so someone added to the trip later is on it too; ticking everyone stores it that way (`travelersToStore`, #78). `BookingTravelersSheet` changes them for every kind of booking | `bookings.test.ts`, `BookingTravelersSheet.test.tsx`, `BookingsPanel.test.tsx` |
| Pure logic takes its clock and its `fetch` as arguments | Convention; every `lib/clients/*` and `supabase/functions/_shared/*` handler does |
| The server functions import pure modules from `apps/web/src/lib/` by relative path; a module an Edge Function reaches imports its neighbours with the `.ts` extension | `npm run functions:check` (Deno resolves every import) |
| Every component has a story file beside it, one story per variant and state, and Storybook builds in CI (D26) | `components/stories.test.ts`, and the `build-storybook` step in CI (#128) |
| Every export under `apps/web/src` has a JSDoc comment (what it does and why, no types), with no lint warnings allowed. The kit's `@param` and `@returns` rules are off: for a component with destructured props they only repeat the type | `eslint-plugin-jsdoc` in `eslint.config.js` (D27, #129) |
| Code outside the MVP is behind a build-time flag from `lib/flags.ts` (`VITE_FLAG_<NAME>`, off unless `true`), and only that module reads `VITE_FLAG_*` | `lib/flags.test.ts` |

Flags are fixed at build time, so turning one on is a rebuild and a redeploy, not a runtime switch. Each flag is its own exported constant with the comparison written inline. When `lib/flags.ts` was written, a throwaway probe string was put behind a flag and the bundle searched: with the flag off, the string was gone only for that shape, and stayed in the bundle when the flags were gathered into an object, compared inline inside an object, or read through a shared helper. The probe was not a real screen. Since #137, `FLAG_TWEAKS` gates the Tweaks entry and panel and `FLAG_SIGNIN_GOOGLE` gates the Google button; a build with both off was searched and contains neither ("tweaks-panel", "Continue with Google"), and a build with both on contains both. The end-to-end suite runs a second, flags-on build so the code behind a flag is still driven in a browser.

## State and the write path

`AppContext` holds interface state (theme, density, search, open panels) and hands the account's data (trips, trip details, insights, inbox, routing token) to the hook `useAccountData` (`app/useAccountData.ts`), which is covered by tests. TanStack Query loads the account and runs the saves one after another.

```mermaid
sequenceDiagram
    participant UI as Organism
    participant Ctx as AppContext
    participant Hook as useAccountData
    participant DB as lib/db.ts (data port)
    participant S as Supabase
    UI->>Ctx: action, e.g. togglePacked()
    Ctx->>Hook: commit(change)
    Note over Hook: the screen still shows the old data
    Hook->>DB: save, in turn
    DB->>S: write the whole row
    S--)DB: ok, or an error
    DB--)Hook: Result
    alt ok
        Hook->>Hook: apply the change; the screen updates
    else not ok
        Hook->>Hook: account unchanged; saveError says why
    end
```

| Property | Where | Consequence |
| --- | --- | --- |
| A signed-in change shows only after the server confirms it | `useAccountData.commit` | A failed save leaves the screen as it was and sets `saveError`, which `AppLayout` shows with a Dismiss button. The retry button on the form belongs to #73 |
| Saves run one at a time, each working from the account the last one left | the mutation's `scope` | Two quick taps on different items both reach the server; neither is built from stale data |
| A read that fails is `read_failed`, not an empty list | `lib/supabasePort.ts`; `useAccountData` | The whole load fails, `AppLayout` shows "Could not load your trips" with Try again. The account is empty, never a mix of old and new |
| With nobody signed in, a change applies at once and nothing is sent | `useAccountData.commit` | This is how the app runs on sample data until demo mode (#119) replaces it |
| A trip's details are one row of JSON documents, each written on its own | `upsertTripDetail` sends only the documents that changed, such as the bookings (decision 0004). Expenses and payments are not in it: each is a row of its own | Two devices on the same account can still overwrite each other's changes to the same document. A detail that lost an item when read is locked and cannot be edited |
| The ledger loads with the account but fails on its own | `loadLedger` in `useAccountData` | The trips still show. The Budget tab says the expenses did not load, with Try again |

The account is held in React state, seeded by the query, rather than read straight from the query cache. That keeps the no-sign-in mode synchronous. #119 can move it into the cache when that mode goes. `AppContext.tsx` is still excluded from the coverage requirement; what moved out of it is covered.

## Demo mode

A build made with `VITE_DEMO=true` (`lib/demo.ts`) runs the whole app on the bundled sample data with no credentials. `lib/db.ts` is the one place that switches: it answers `getSession` with a fixed demo user, tells a listener it is signed in, turns every sign-in call into "Sign-in is turned off in the demo", and serves data from the in-memory port instead of Supabase. The app above it runs its normal signed-in path, so the screens, the saves and the error states behave as they do for a real account. `lib/supabase.ts` creates no client, so nothing can reach Supabase. `CobaltRoot` puts a "Demo data" label on every screen.

| Property | Where |
| --- | --- |
| Nothing is written anywhere; a reload puts the sample data back | the memory port lives in the page |
| A demo build makes no request to Supabase | `e2e/integration/demo.spec.ts` |
| The end-to-end suite runs on the built demo app, with no dev-only bypass | `playwright.config.ts` |
| A release build must not set `VITE_DEMO` | `release.yml` stops with a clear message when the variable is `true`, and again if the built bundle holds the demo user (#60) |

## The data port

Every read and write goes through one `DataPort` (`lib/dataPort.ts`), and every call returns a `Result`: `{ ok: true, data }` or `{ ok: false, error: { code, message } }`, with codes `invalid` (refused before any network call), `write_failed` and `read_failed`. Nothing throws. There are two adapters:

| Adapter | File | Used by |
| --- | --- | --- |
| Supabase | `lib/supabasePort.ts` | The app, through `lib/db.ts` |
| In memory | `lib/memoryPort.ts` | Tests now; demo mode and previews (#119). It checks writes against the same schemas, and can be told to fail so an error state can be shown |

`lib/db.ts` keeps the auth calls and re-exports the Supabase port's functions under their old names, so callers did not change.

## Boundaries and their schemas

Every place data enters or leaves the app's own code is guarded by a schema in `lib/schemas.ts`. The browser and the Edge Functions under `supabase/functions/` import that one file. Unknown keys are dropped, not refused, and a field added later is optional, so a document saved before the change still parses.

| Boundary | Direction | Guarded by | When it does not parse |
| --- | --- | --- | --- |
| `trips` row | read, `readTrips` | `tripRowSchema` (folds `cover_hue` and `cover_label` into `cover`) | The row is left out and named in `unreadable`; the other trips load |
| `trip_details` row | read, `readTripDetails` | `itineraryDaySchema`, `bookingSchema`, `budgetLineSchema`, `packingItemSchema`, `tripDocumentSchema`, applied item by item | The item is left out and named by its position, such as `bookings[1].cost`; the trip and its other items load. A column that is not a list reads as empty and is named |
| `insights` row | read, `readInsights` | `insightRowSchema` | The row is left out and named |
| `inbox_items` row | read, `readInboxItems`, and the Realtime payload | `inboxItemRowSchema` (renames `from_address`; a null vendor reads as empty) and `parsedInboxSchema` for the `parsed` document | The item is left out and named. A Realtime change that does not read is skipped and logged |
| `travelers` row | read, `readTravelers` | `travelerRowSchema` | The row is left out and named |
| `expenses` and `settlements` rows | read, `readExpenses` and `readSettlements` | `expenseSchema`, `settlementSchema` | The row is left out and counted, and the Budget tab says its figures may be too low |
| Expense, recorded payment | write, `upsertExpense` and `upsertSettlement` | the same schemas. An expense's exact amounts must add up to it, and a home amount comes with its rate and date or not at all | Refused before any network call |
| Trip | write, `upsertTrip` | `tripSchema` | Refused before any network call: `{ ok: false, error: { code: 'invalid' } }` |
| Trip detail | write, `upsertTripDetail` | `tripDetailSchema` | Refused the same way |
| Inbox item | write, `insertInboxItem` | `inboxItemSchema` | Refused the same way |
| Model reply in the inbox parser | read | Hand-written guards today | #41 |

Because a trip's detail is saved whole, a detail that read with something left out cannot be saved back: that would overwrite the stored original with the partial copy. `AppContext` keeps those trips in a locked set (`unreadableDetailIds`) and refuses edits to them, with a warning, until the stored data is repaired.

Not guarded: the ids passed to `deleteInsight` and `deleteInboxItem`, which are `string`s the type system already holds.

The server functions cannot show a half-read picture as a whole one. The calendar feed leaves an unreadable row out of the calendar and logs it. The insights refresh stops for that user and reports the failure, because its prune step would otherwise delete the stored insights of whatever it could not read.

## Data model

```mermaid
erDiagram
    AUTH_USERS ||--o{ TRAVELERS : owns
    AUTH_USERS ||--o{ TRIPS : owns
    AUTH_USERS ||--|| USER_INBOX_TOKENS : has
    AUTH_USERS ||--o{ INBOX_ITEMS : owns
    AUTH_USERS ||--o{ INSIGHTS : owns
    TRIPS ||--o| TRIP_DETAILS : has
    TRIPS ||--o{ EXPENSES : has
    TRIPS ||--o{ SETTLEMENTS : has

    TRAVELERS { text id PK "with user_id" text name text relationship text initials }
    TRIPS { text id PK "with user_id" text destination text stage date start_date date end_date numeric budget_total numeric budget_spent "no longer read or written" text_array travelers timestamptz stage_changed_at }
    TRIP_DETAILS { text trip_id PK "with user_id" jsonb itinerary jsonb bookings jsonb budget_breakdown jsonb packing jsonb documents jsonb splits "no longer read or written" }
    EXPENSES { uuid id PK "with user_id" text trip_id FK text kind "expense or opening" text description numeric amount text currency date spent_on text category text payer_id "empty only for an opening entry" jsonb split numeric home_amount text home_currency numeric rate date rate_date boolean from_booking }
    SETTLEMENTS { uuid id PK "with user_id" text trip_id FK text from_traveler text to_traveler numeric amount text currency date paid_on }
    INSIGHTS { text id PK "with user_id" text trip_id text type "check: 5 values" text severity boolean generated timestamptz dismissed_at }
    INBOX_ITEMS { text id PK "with user_id" text status jsonb parsed text suggested_trip numeric suggested_confidence }
    USER_INBOX_TOKENS { text token PK uuid user_id UK }
```

| Fact | Detail |
| --- | --- |
| Keys | Every table is keyed on `(id, user_id)`. Ids are text, because the first rows come from shared fixtures. Expenses and settlements use UUIDs made in the browser |
| Row-level security | On for all eight tables. One policy each: the owner may do everything, `to authenticated`, keyed on `auth.uid()` |
| Realtime | `inbox_items` is in the Realtime publication, so a parsed email appears without a reload |
| JSON documents | `trip_details` holds six. Every booking has an `id`, and the app addresses it by that (#76). A database trigger gives one to any booking written without, which a tab still open on an older release does. A flight's `segments` are inside its booking, each with its own `id`; their times are the ticket's local time and the airport's zone (decision 0008), and a day with no time is stored as the day alone. A booking that names no `travelers` is for everyone on the trip. A packing item and a document have **no id**: the app addresses them by position in the array |
| `trips.travelers` | An array of traveler ids with no foreign key |
| First sign-in | A new account is empty. Nothing is written into an account that the user did not put there, and with a Supabase project configured the app starts empty, so no sample trip shows while the account loads (#136). The sample data exists only in demo mode and, with no Supabase project configured, as the app's starting data. Accounts seeded by an earlier version keep their trips; nothing removes them |
| Types | `lib/types.ts` is inferred from the zod schemas in `lib/schemas.ts`. One definition is both the type and the check (decision 0006) |

## Server functions

| Function | Started by | Caller proves itself with | Reads | Writes | Outside call |
| --- | --- | --- | --- | --- | --- |
| `inbox-ingest` (Edge Function) | An email provider's webhook (Postmark, SendGrid or Cloudflare shapes), or a direct post | A shared secret, checked before the body is read (JWT verification is off) | The user's active trips; the inbox token | `inbox_items`: one row per email, keyed by a hash of it; each delivery claims its row atomically (`insert … on conflict do nothing`, then a conditional update for a row that was left for review or has sat "parsing" for ten minutes), so a redelivery or an overlapping one never overwrites a reading. A delivery that loses the claim to a finished row gets 200; to one still being read, 503 with `Retry-After: 600`, so the provider's retry is not lost if the first delivery fails | The model, through a provider adapter, to parse the email |
| `insights-refresh` (Edge Function) | Supabase Cron daily at 06:00 UTC, or by hand | The `x-cron-secret` header, checked against `INSIGHTS_REFRESH_SECRET` (JWT verification is off) | Trips and trip details for every user | `insights`: upsert generated rows, prune stale ones | Open-Meteo: geocode and forecast |
| `calendar-feed` (Edge Function) | A calendar app, on its own schedule, at `/api/calendar/<token>` on the site | The user's token in the address | Trips and trip details for one user | Nothing | None |

Each is written as a factory that takes its ports (the database, the clock, `fetch`), with the production wiring beside it. That is why they are fully tested without a network, and why the calendar feed moved to Deno without a rewrite. All three have moved (#120, #121, #122); `api/` and the old host's configuration are gone (#124), and the host serves only the static site.

### The daily job on Supabase Cron

`20261202000000_schedule_insights_refresh.sql` calls `cron.schedule('insights-refresh', '0 6 * * *', …)`. A schedule with an existing name is replaced, so the migration can run twice and leave one job; CI checks that after both runs (`scripts/ci/supabase-cron-stub.sql` stands in for pg_cron, pg_net and Vault on the plain Postgres the job uses). The job's command has `pg_net` POST to `<project_url>/functions/v1/insights-refresh` with the header `x-cron-secret`; both values come from Supabase Vault at run time (`project_url` and `insights_refresh_secret`), so the migration, which is public, holds no credential. A missing Vault secret makes the job fail and say so in `cron.job_run_details`; it does not stop anything else.

**What a hibernating free-tier project does with the schedule.** Supabase pauses a Free-plan project that has had too little activity for a week, and never pauses a paid one ([Supabase FAQ](https://supabase.com/kb/faqs/platform/free-project-pausing)). A paused project has no running database, and `pg_cron` runs inside the database, so **no scheduled run happens while the project is paused**. That is the reasoning, not a Supabase statement: Supabase does not document what a scheduled job does in a paused project, nor whether a job's own queries count as activity, so this page does not rely on the job keeping the project awake. What does count is real requests from the app and visits to the dashboard, and the calendar feed and the signed-in app both make them. Consequences, checked against the docs on 2 Dec 2026: a project nobody opens for a week will pause and the daily job will stop with it; restoring the project from the dashboard resumes the schedule, and the next 06:00 run refreshes everything (the job rewrites all insights, so a missed run costs staleness, not data). An inbound email or a calendar poll to a paused project is a request to a database that is not running; this page has not verified what the gateway answers. The fixes, if it matters, are a paid plan or an external daily request; neither is in this change.

**Edge Function limits that apply to the refresh** ([Supabase limits](https://supabase.com/docs/guides/functions/limits)): 150 seconds of wall-clock time on the Free plan and 2 seconds of CPU per worker, not counting waiting on the network. The refresh is almost all waiting (database and Open-Meteo calls), but it does one forecast and one geocode per near-term trip per user in turn, so it will reach the wall-clock limit at some number of users. Not measured; at today's volume (one account) it is far from it. The job reports `failed` per user rather than stopping, and a partial run is safe to repeat.

### Edge Functions: shared code and deployment

The pattern settled by the calendar feed, the first function to move (#120). Decision [0002](decisions/0002-server-code-on-supabase-edge-functions.md) is the why.

| Part | Where | Notes |
| --- | --- | --- |
| Function entry | `supabase/functions/<name>/index.ts` | Only `Deno.serve(handler)` and reading the environment. The one file type Vitest does not cover (`vite.config.ts` excludes `supabase/functions/*/index.ts`); `npm run functions:check` type-checks it on Deno in CI |
| Handler and its ports | `supabase/functions/_shared/` | A factory taking a store (the database port), a clock and anything else outside. Tested under Vitest in Node at 100%, with a fake store; the Supabase adapter of the store is tested with a fake client |
| Pure modules shared with the app | `apps/web/src/lib/` (`rows`, `ical`, `schemas`, `result`, `inboundEmail`, `insights`, `types`, `utils`, `clients/openMeteo`) | Imported by relative path from `_shared/`, so there is one copy |
| Database key | `supabase/functions/_shared/supabaseSecretKey.ts` | Read from `SUPABASE_SECRET_KEYS`, which Supabase provides: the key named `edge_functions`, or `default`. It acts as the `service_role` database role. The legacy `SUPABASE_SERVICE_ROLE_KEY` is not read (#232) |
| Imports in both runtimes | Relative imports in a module a function reaches carry the **`.ts` extension**; `tsconfig.app.json` sets `allowImportingTsExtensions`. Deno needs the extension and Vite and Vitest accept it. Bare imports (`zod`, `@supabase/supabase-js`) resolve through `supabase/functions/deno.json` on Deno and through `node_modules` in Node; the versions in the two must match `package.json` | A module outside that set may still import without an extension |
| Settings | `supabase/config.toml` | `verify_jwt = false` for `calendar-feed` and `inbox-ingest`: a calendar app and an email provider cannot send a Supabase token. The calendar feed's credential is the token in its address; ingest checks its shared secret itself, first |
| Deployment | `release.yml`, step "Deploy Edge Functions", after the migrations | `supabase functions deploy --use-api --yes` for every function, using the repository secret `SUPABASE_ACCESS_TOKEN` and the variable `SUPABASE_PROJECT_REF`. This is handbook open decision O3 |
| Address on the site | `public/_redirects`: `/api/calendar/:token` is proxied (status 200) to `https://<project>.supabase.co/functions/v1/calendar-feed?token=:token` | A subscribed calendar keeps its link. The function answers `Cache-Control: private, max-age=3600`; Netlify does not cache a private response at its edge. `supabase/functions/_shared/proxyRule.test.ts` pins the rule and its order |

**What was and was not run when this was written.** Run: the handler under Vitest and under Deno 2.9 (its output for a fixture is byte-for-byte the old handler's, and unknown and missing tokens give the same `404 {"error":"Not found"}`); `deno check` of `index.ts` with every import resolved. **Not run**, because the session had no Docker, no Supabase access token and no Netlify site: `supabase functions serve`, a deploy, and a request through the Netlify proxy on a preview. The first release (or `supabase functions serve` on the owner's machine) is what settles them; if the proxy cannot keep the response private, the reopen condition in decision 0002 applies.

The model's reply is checked before anything is written (`supabase/functions/_shared/parseModelReply.ts`, #41): a code fence is stripped, then zod checks every field. A reply that fails, whether for a `type` outside the six categories, a `cost` that is not a finite number or null, a `suggested_trip` that is not one of the trips the model was shown, or a `suggested_confidence` outside 0 to 1 (refused, not clamped), sends the item to `needs_review` with a note that names the fields and none of the model's text. A missing cost is stored as 0, because the stored shape has no unknown cost.

The email is untrusted input to the model, so the prompt puts it inside `<email>` tags the system prompt names as data and defangs any tag the email contains (#43); the check above is what holds if the model is persuaded anyway. Each parse logs its latency, tokens, attempts and stop reason (#44), and a transient API error is retried once, with the SDK's own retries turned off. What is and is not defended, with the residual risk, is in the README under "Email parsing". The evaluation harness and its dataset are `scripts/eval/`; **its results have not been produced** (no API key where this was written).

## Site files: headers and routing

Netlify reads two files from the prebuilt upload (`dist/_redirects`, `dist/_headers`, copied from `public/` by the build), so a preview and production send the same thing (#123).

| File | Does |
| --- | --- |
| `public/_redirects` | Proxies `/api/calendar/:token` (status 200) to the `calendar-feed` Edge Function, then serves `/index.html` for every other path, so a deep link such as `/app/trip/<id>` loads the app |
| `public/_headers` | On every path: `Strict-Transport-Security` (one year), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` that turns off camera, microphone, location, payment and USB, and the Content-Security-Policy below |

| Directive | Allows | Because |
| --- | --- | --- |
| `default-src`, `base-uri`, `form-action` | the site | Everything not named is denied |
| `script-src` | the site only: no inline script, no `eval` | The app is one bundle. `lib/zodConfig.ts` stops zod probing for `eval`, which the policy would report |
| `style-src` | the site, inline styles, `fonts.googleapis.com` | React and Cobalt set inline style attributes; Cobalt's stylesheet imports its fonts |
| `font-src` | the site, `data:`, `fonts.gstatic.com` | The font files |
| `img-src` | the site, `data:`, `thumb.wikimedia.org`, `upload.wikimedia.org` | Wikipedia's thumbnails and full images. The first version listed only `upload.`; the CI run, with real network, showed the summary API serves thumbnails from `thumb.` |
| `connect-src` | the site, the Supabase project (https and wss, for Realtime), `api.open-meteo.com`, `geocoding-api.open-meteo.com`, `api.frankfurter.dev`, `en.wikipedia.org` | The only origins the browser calls with `fetch` or a websocket |
| `object-src`, `frame-ancestors` | nothing | No plugins; the app cannot be framed |

Sign-in with Google (when its flag is on) leaves the site by navigation, which `connect-src` does not govern. **What was run:** the unit tests read both files (`siteHeaders.test.ts`); the Playwright suite fetches the built `/_headers`, applies it to every response, opens every screen in demo mode with no violation reported, and confirms an unlisted origin and an inline script are blocked (`e2e/integration/csp.spec.ts`). **Not run:** the headers as Netlify serves them (no site yet), and the signed-in path against the real Supabase project and the three keyless APIs, because demo mode has no Supabase client and the session had no outside network; a unit test pins each origin the browser clients name against the policy instead.

## What it records

Checked on 6 Dec 2026 against `main` at `08e6589`. **No events, no error reports, no request ids.** The only records are tagged `console` lines:

| Where | File | Level | Says |
| --- | --- | --- | --- |
| Browser | `app/AppContext.tsx` | warn | A trip is not edited because part of its stored detail could not be read |
| Browser | `app/useAccountData.ts` | warn | Rows that would not parse, with the rows |
| Browser | `lib/supabasePort.ts` (2) | warn | A data call failed, with Supabase's message; an inbox change that would not parse |
| Function | `_shared/inboxIngest.ts` (3) | error, info | The model call failed, with the error; one line per parse with latency, tokens, attempts and stop reason |
| Function | `_shared/supabaseInboxStore.ts` | error | A database call failed, with Supabase's message |
| Function | `_shared/calendarFeed.ts` | warn | Rows that would not parse, with the rows |
| Function | `_shared/insightsRefresh.ts` | error | A refresh failed for a user, with the user id and the error |

Several of these write another service's error text or a whole row, which the handbook's never-list forbids. How long Supabase keeps function logs on this plan is not verified. The target, with PostHog for events and one logger per runtime, is [`architecture/188-logging.md`](architecture/188-logging.md) (#188); #184 and #185 build it.

## Outside services and what they cost

| Service | Used for | Called from | Key | Cost today | What would make it cost money |
| --- | --- | --- | --- | --- | --- |
| Supabase | Database, sign-in, Realtime | Browser and functions | Publishable key in the bundle; a secret key in the functions | Free plan | Leaving the free plan's limits; a second project; file storage (not used, by decision) |
| Netlify | Static hosting of the prebuilt app, and a preview per pull request. GitHub Actions uploads the build with the Netlify CLI; Netlify builds nothing | CI, with a token held as a repository secret | Plan not recorded in the repository | Not known from the repository: check the plan's limits before launch |
| Anthropic | Parsing one forwarded email per call | `inbox-ingest` | Server only | Per email parsed: Claude Haiku 4.5 is $1 in / $5 out per million tokens ([Anthropic, read 2 Dec 2026](https://www.anthropic.com/news/claude-haiku-4-5)), about $0.001 for an email of 800 tokens and a 100-token reply by that arithmetic. Not measured on real mail yet (#44's `npm run eval:parser` does it, with a key) | Volume. Note that Haiku 4.5 is now a legacy model; the model is one setting (`INGEST_MODEL`, default in `ingestConfig.ts`) |
| Open-Meteo | Weather insights, destination geocoding | Browser and `insights-refresh` | None | Free | **Its free tier is for non-commercial use.** A product that charges, or carries ads, needs their paid plan. Check the terms before launch |
| Frankfurter | Exchange rates (European Central Bank reference rates): the latest for a budget, and the one for its day for an expense | Browser | None | Free | An expense is saved without a rate and says so |
| Wikipedia | Destination summaries | Browser | None | Free | Nothing. The text is CC BY-SA: the attribution link on each blurb is a licence condition |
| Google Fonts | Cobalt's three typefaces (Space Grotesk, DM Sans, JetBrains Mono), imported by Cobalt's stylesheet | Browser | None | Free | Nothing. Each page view tells Google the visitor's address; self-hosting the fonts would stop that, and is not done |
| GitHub Actions and Pages | CI; the Playwright report | — | — | Free for a public repository | The repository going private |
| An inbound-email provider | Receiving forwarded confirmations | Calls `inbox-ingest` | — | Not set up, as far as the repository shows | Depends on the provider chosen |

## Build, checks and delivery

```mermaid
flowchart LR
    commit["git commit<br/><i>husky: lint-staged</i>"] --> push["git push<br/><i>husky: typecheck, test with coverage</i>"] --> ci["ci.yml on every branch<br/>lint → typecheck → test with coverage → build → Storybook build<br/>then Playwright"]
    ci -->|"main only"| pages["Playwright report<br/>to GitHub Pages"]
    ci -. "pull request: demo build as the preview artifact" .-> prev["deploy-preview.yml<br/>Netlify preview"]
    ci -. "main, CI green" .-> rel["release.yml<br/>tag, migrate, deploy Edge Functions, then Netlify deploy"]
    sql["supabase/migrations/*.sql"] -. "CI: throwaway Postgres, twice" .-> ci
    sql -. "release.yml, before the deploy (not switched on)" .-> db[("Live database")]
```

| Gate | Runs | What it checks |
| --- | --- | --- |
| pre-commit hook | Locally | `lint-staged`: ESLint with `--fix` on the staged files under `apps/web/src` |
| pre-push hook | Locally | `npm run typecheck && npm run test:coverage` |
| CI `check` | Every push and pull request, on the Node in `.nvmrc` | Lint, typecheck, unit tests with 100% coverage on all four measures, build, Storybook build |
| CI `playwright` | After `check` | Integration specs and nine visual snapshots, Chromium, 1280 × 800, against the built app in demo mode (`VITE_DEMO=true`, served by `npm run preview`) |
| Deploy | `deploy-preview.yml` after CI on a pull request; `release.yml` after CI on `main` | Uploads the build CI made: a demo build per pull request, a tagged production build from `main`. Tests gate every deploy, so a rollback is a re-run with an older tag |
| Migrations | CI `Migrations` job; `release.yml` | CI applies every file to a throwaway Postgres, twice. The release applies the pending files to the live database before it deploys, and a failed migration stops the deploy |

Coverage is measured over `app/`, `components/`, `lib/` and `supabase/functions/` (not each function's `index.ts`). Five files are excluded: `lib/types.ts`, `lib/data.ts`, `lib/utils.ts`, `lib/supabase.ts` and `app/AppContext.tsx`.

| Tool | Version here | Handbook baseline |
| --- | --- | --- |
| Node | 24 | 24 |
| React | 18 | 19 |
| Vite | 8 | 8 |
| Vitest | 5 | 5 |
| ESLint | 10, flat config | 10 |
| React Router | 6 | Stays; TanStack Router is for new apps |
| Cobalt | 0.3 | 0.3 (0.4 is published) |

## Production today

| Fact | Evidence |
| --- | --- |
| The last build the old host deployed is from **25 Apr 2026**, commit `c4148a6` | The old host's deployment record, read 27 Nov 2026 |
| Four merges on `main` have not been deployed: Node 24 (#28), the `CLAUDE.md` expansion (#30), the keyless integrations with the migration files, calendar feed and daily insights job (#32), and the Cobalt and sign-in work (#47) | `git log` against that commit |
| The old host had no custom domain, and its deployment protection covered every address it had. The Netlify site is `https://travel-os-r8sg.netlify.app`; whether it has a custom domain or protection is not recorded | The old host's project record; the Netlify deploy record for #189 (2 Dec 2026) |
| No Edge Functions exist in the Supabase project | Supabase project record |
| The database reported itself as hibernated and did not answer schema queries | Supabase, 27 Nov 2026 |
| On 28 Nov 2026 the project (`travel-os`, Postgres 17) was `ACTIVE_HEALTHY` and **empty**: no tables in `public`, no users in `auth`, no migration history (no `supabase_migrations` schema). None of the migration files has ever run on it. Its API logs begin on 28 Nov at wake-up and show no application traffic | Supabase connector: `list_tables`, `list_migrations`, a read-only catalogue query and `query_logs` (#115). The owner confirmed this is the live project |
| One function exists in `public`: `rls_auto_enable()`, `SECURITY DEFINER`, which Supabase provisions to switch on row-level security for new tables. It was executable by `anon` and `authenticated` over `/rest/v1/rpc`, and the two helper functions in our own migrations would have been too once applied | Supabase security advisor (lints 0028, 0029) and `pg_proc`. Fixed by `20261128000000_revoke_function_execute.sql`, which has not been applied to the live project |

In short: the app on `main` has not been in front of a user since April. That removes one constraint from the target: there is no live traffic, subscribed calendar or webhook to keep working during a move.

## Gaps against the handbook

Stack-level gaps only. Each has an issue.

| Standard | Here | Issue |
| --- | --- | --- |
| Netlify, built on GitHub Actions; previews per pull request; release from a tag | Done in the repository (#60, #123, #124). The Netlify site exists and previews deploy (the one for #189, 2 Dec 2026). **No production release has completed:** the last run, on the merge of #187, stopped at "Deploy Edge Functions" because `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF` are not set (README, "Deployment on Netlify", step 4). That is an owner step | #124 |
| Server code in Supabase Edge Functions; scheduled jobs on Supabase Cron | All three functions are Edge Functions (#120, #121, #122) and the daily job is a Supabase Cron entry created by a migration. The schedule's address and secret are read from Supabase Vault when it runs, so the owner creates two Vault secrets once (README, "Insights") | — |
| Migrations tested in CI and applied on release | Tested in CI (#116). The release applies them before a deploy, but the release is not switched on yet: it needs `DIRECT_URL` and the Netlify secrets | #115, #124 |
| zod at every boundary | Rows, stored documents and writes are parsed (#117), and so is the model's reply (#41). Nothing at a boundary is cast | — |
| Model calls behind a provider adapter with a mock; model name from configuration | Done (#121): `ModelProvider`, `anthropicProvider.ts`, `mockModelProvider.ts`, and `ingestConfig.ts`, the one file that names a model or reads a secret | — |
| Security headers and a Content-Security-Policy | Done (#123): `public/_headers`, checked by `siteHeaders.test.ts` and `e2e/integration/csp.spec.ts`. Netlify accepted the file on the #189 preview ("1 header rule processed"). The headers as served have not yet been read by a person | #123 (one check open) |
| End-to-end tests against the built output | Built app in demo mode, desktop only. A phone project is still to come | #106 |
| `docs/architecture.md` | This page | #114 |

## Not verified

| What | Why not | What would settle it |
| --- | --- | --- |
| That the production build is configured with this Supabase project | No production release has completed from the pipeline | The first release, with `VITE_SUPABASE_URL` set as a repository variable |
| That the live project's migration history matches the files | Not run: the first release run, with `DIRECT_URL` set, applies all the files with the pinned CLI, which records each file's own version. CI proves the same on a throwaway database. After that run, `supabase migration list` should show every file applied and nothing remote-only | #115, the first release |
| Whether any email provider is pointed at an ingest address | Not recorded in the repository | The owner |
| GitHub Actions secrets, variables and environments | Not readable from the session that wrote this page | Repository settings |
| How a hibernating Supabase project treats a scheduled job or an inbound call | Supabase documents the pausing rule and does not document either case. The schedule not running while the database is paused is inference. What the gateway answers an inbound email or a calendar poll while paused was not tested | Pausing a throwaway Free project and watching `cron.job_run_details` and a function call |
| The injection evaluation (#43) and the latency, token and cost report (#44) | `npm run eval:parser` needs an Anthropic key and a route to the API, which the session that wrote it had neither of. The harness is tested and runs against a mock | Running it with a key, with `--runs=5`, and pasting the output into the pull request or here |
| Whether the Cron migration, the Vault lookups and `pg_net` work on the live project | The CI stand-ins prove the migration is repeatable and the command is valid SQL, not that Supabase's pg_cron, pg_net and Vault accept it. The session had no write access to the live project | The first release applying the migration, then creating the two Vault secrets and reading `cron.job_run_details` |
