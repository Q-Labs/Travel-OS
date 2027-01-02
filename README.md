# Travel OS

A personal trip-management app — pipeline, inbox, calendar, budget, packing, and documents all in one place.

## Features

- **Pipeline** — Kanban board moving trips through Dreaming → Planning → Booked → Upcoming → Archived
- **Trip detail tabs** — Overview, Itinerary, Bookings, Budget, Packing, Documents, Notes per trip. Bookings lists flights by leg of the trip, with each airport's local times, connections and who is on them; a flight is added or edited there by hand, with its connections and the way back, and opens to everything about it: beside the list on a wide screen, in its place on a narrower one. Every booking says who is on it, which can be changed there, and the list filters to one traveler. The Itinerary shows one day at a time in true time order, flights and timed bookings beside activities, each with its local time and zone; what has no time is listed apart, and anything can be added to a day by hand, then changed or removed. It also shows who lands when: landings within 90 minutes of each other at one airport are one group, with the transfer booked for them or a note that there is none
- **Expense ledger** — every expense as its own line on the trip's Budget tab: who paid, an equal, by-share or by-amount split, any currency at the rate for its day, who owes whom, and payments recorded as made (the app never moves money)
- **Inbox** — forward a booking confirmation to your personal address and it is read and matched to a trip; you check the flight, hotel or ticket, correct it, and file it
- **Insights** — live weather, packing, passport-expiry and stale-trip nudges, regenerated daily
- **Calendar** — month view showing all trip date ranges at a glance, plus a subscribable iCal feed for Google/Apple Calendar
- **Add Trip wizard** — 3-step modal: destination, categories/travelers, dates/budget, with region and country auto-filled from the destination
- **Travelers** — the people on your account: add, rename, and remove them, with your own entry first and marked "You"
- **Phone layout** — under 720px a trip has a top bar (back, trip name, travelers), a tab strip that scrolls sideways and works with the arrow keys, and no bottom navigation; it respects the notch and home indicator
- **Trip context** — a Wikipedia summary on each trip's Overview, and a home-currency equivalent for budgets held in another currency
- **Theming** — light/dark mode, 5 accent colors (Clay, Olive, Ink, Plum, Sand), 3 density levels

## Tech stack

| Layer | Technology |
|---|---|
| UI | React 18 + TypeScript (strict) |
| Build / dev server | Vite 8 |
| Routing | React Router v6 |
| Server data | [TanStack Query](https://tanstack.com/query): loads the account and runs saves in turn (`app/useAccountData.ts`) |
| Backend | Supabase (Postgres + Auth: magic link and password; Google behind a flag + Realtime) |
| Validation | [zod](https://zod.dev): one schema per stored row and JSON document (`lib/schemas.ts`) |
| AI | Anthropic Claude Haiku (email parsing via `@anthropic-ai/sdk`) |
| Weather / geocoding | [Open-Meteo](https://open-meteo.com) — no API key, no account |
| Exchange rates | [Frankfurter](https://frankfurter.dev) (ECB reference rates) — no API key |
| Destination context | [Wikipedia REST API](https://en.wikipedia.org/api/rest_v1/) — no API key |
| Unit tests | Vitest 5 + Testing Library (100% branch coverage enforced by `npm run test:coverage`) |
| E2E / visual tests | Playwright (Chromium, with screenshot regression) |
| Component explorer | Storybook 10: a story file for every component, built in CI |
| Design system | [Cobalt](https://github.com/Q-Labs/cobalt) (`@q-labs/cobalt`): Quincy OS tokens + components |
| Styling | App CSS on top of Cobalt's design tokens |
| Deployment | Netlify, uploaded prebuilt by GitHub Actions (see "Deployment on Netlify") |

## Prerequisites

- Node.js ≥ 24 (see `.nvmrc`)
- A [Supabase](https://supabase.com) account
- An [Anthropic](https://console.anthropic.com) account (for the email ingestion API)
- A [Netlify](https://www.netlify.com) account (for deployment; only the owner needs it, see "Deployment on Netlify")
- A GitHub token with `read:packages` scope, to install the private [Cobalt](https://github.com/Q-Labs/cobalt) design system (see below)

## Design system (Cobalt)

The UI is built on **Cobalt**, the React component library for the Quincy OS design system
(`@q-labs/cobalt`, [repo](https://github.com/Q-Labs/cobalt), [Storybook](https://q-labs.github.io/cobalt)).
It is published to GitHub Packages, so installing needs a token:

1. The repo's `.npmrc` already maps the scope (`@q-labs:registry=https://npm.pkg.github.com`); it holds no secret.
2. Add your token to your **user-level** `~/.npmrc`, not the repo's:
   ```
   //npm.pkg.github.com/:_authToken=<GitHub PAT with read:packages>
   ```
3. `npm ci`.

**CI** installs with the `COBALT_PACKAGES_TOKEN` repository secret (a token with `read:packages`) when it is set,
and otherwise with the built-in `GITHUB_TOKEN`. That works because the `@q-labs/cobalt` package grants this
repository Actions access (package settings, Manage Actions access). Without that grant the install fails with
`permission_denied: read_package`. Runs from a fork or from Dependabot get no repository secrets; whether the
built-in token reads the package for them has not been tested (#152).
Netlify never installs anything: it receives the build GitHub Actions already made, so it needs no package token.

How it is used:

- `main.tsx` imports `@q-labs/cobalt/styles.css` and `app/CobaltRoot.tsx` wraps the app in `CobaltProvider`, driven by the theme in `AppContext` (dark by default; light is available in Tweaks, which is behind the `tweaks` flag).
- Use Cobalt's components (`Button`, `Input`, `Avatar`, `ProgressMini`, `MetricCard`, `Sidebar`, `NavItem`, `Topbar`, `DashboardLayout`, `LogoMark`, …) before writing your own. `components/cobalt-usage.test.ts` fails if a hand-rolled equivalent creeps back in.
- Colours, fonts, radii and shadows come from Cobalt's tokens. The older variable names in `styles.css` (`--bg`, `--ink`, `--accent`, …) are aliases onto them; do not define a new palette.
- Tweaks (behind the `tweaks` flag, off in production) keeps Cobalt's accent as the default and offers three alternates that override Cobalt's `--accent-*` tokens.
- Things Cobalt does not provide (kanban board, year ribbon, trip card, bookings table, calendar grid) live in `components/` and are styled with Cobalt tokens only.

## Service setup

### 1. Supabase

Supabase provides the database, authentication, and real-time subscriptions.

1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Once provisioned, open **Authentication → Providers** and enable the sign-in methods the login screen offers:
   - **Email** — covers both the magic link and the email + password mode. Create password users under **Authentication → Users**.
   - **Google**, only if you build with `VITE_FLAG_SIGNIN_GOOGLE=true` — it needs OAuth credentials from Google's console. If the provider is not enabled, the button shows an error instead of signing in. Apple is not offered (owner's decision, 28 Nov 2026, #137).

   Then open **Authentication → URL Configuration** and add `http://localhost:5173/app/pipeline` and your production URL's `/app/pipeline` to **Redirect URLs**. Every sign-in method sends the user back there; without it Supabase falls back to the Site URL.
3. Open **Settings → API** and copy:
   - **Project URL** → `VITE_SUPABASE_URL` and `SUPABASE_URL`
   - **Publishable key** (`sb_publishable_…`) → `VITE_SUPABASE_ANON_KEY`. The variable keeps its older name; the legacy `anon` key is not used

   Then create a **secret key** named `edge_functions` on the same page. Do not copy it anywhere: Supabase gives it to the Edge Functions itself. Without it they use the secret key named `default`.
4. Apply the database migrations in `supabase/migrations/`. **The release does this for you** (see "Deployment on Netlify" below): every merge to `main` that passes CI applies the pending migrations before it deploys. To apply them by hand, to a fresh project or a local database:

   ```bash
   DIRECT_URL='<session pooler connection string>' npm run db:migrate
   ```

   `db:migrate` runs the pinned Supabase CLI (`supabase db push`) against `DIRECT_URL`, which is the **session pooler** string from Supabase's **Connect** dialog (the direct connection is IPv6-only, and GitHub's runners are IPv4-only). The CLI asks before it changes the database; the workflows pass `-- --yes`. The files create the `trips`, `trip_details`, `travelers`, `insights`, `inbox_items` and `user_inbox_tokens` tables, their row-level-security policies and the Realtime publication, and take `EXECUTE` away from the helper functions so they are not callable from the API. Do not paste the files into the dashboard's SQL editor: that runs them but does not record them, so the project's migration history stops matching the files. After a run, `supabase migration list` should show every local file as applied, with no remote-only entries.
5. In **Realtime → Tables**, make sure `inbox_items` is enabled for broadcasts so the UI receives live updates.

### 2. Anthropic

Claude Haiku parses forwarded booking emails into structured data.

1. Sign in at [console.anthropic.com](https://console.anthropic.com).
2. Go to **API Keys** and create a new key.
3. Copy the key → `ANTHROPIC_API_KEY`.

### 3. Open-Meteo, Frankfurter and Wikipedia

Nothing to set up. All three are keyless:

- [Open-Meteo](https://open-meteo.com) powers weather insights and destination geocoding.
  The free non-commercial tier is well above what the daily insights cron uses.
- [Frankfurter](https://frankfurter.dev) supplies the ECB's daily reference rates for
  converting non-USD budgets, and the rate for the day of each expense paid in another currency.
- The [Wikipedia REST API](https://en.wikipedia.org/api/rest_v1/) supplies destination
  summaries. Its content is **CC BY-SA**, which is why every blurb renders an attribution
  link back to the source article — that link is a licence condition, not decoration.

None require an account, API key, or billing details.

### Deployment on Netlify

The repository carries the Netlify pipeline from the Engineering Handbook (#60): `netlify.toml`, `.github/workflows/deploy-preview.yml` and `.github/workflows/release.yml`. **Netlify never builds this repo.** GitHub Actions builds it and uploads the result with the Netlify CLI, so tests gate every deploy.

| When | What happens |
|---|---|
| A pull request is opened or pushed | `ci.yml` runs, and its Playwright job leaves a build made with `VITE_DEMO=true` as the `preview` artifact. `deploy-preview.yml` (always main's copy, never the PR's) uploads it to `https://pr-<number>--<site>.netlify.app` and keeps one comment on the PR with the link. A preview runs on sample data and needs no database. |
| The same | `pr-size.yml` fails over 400 changed lines or 20 files. A PR that cannot be split says why and gets the label `oversize`. PRs already open on 2026-12-27 are exempt. |
| A merge to `main` and CI passes | `release.yml` tags the commit (`v<version>`, or `v<version>+<n>` when the version was not bumped), **applies the pending database migrations**, deploys the Edge Functions, builds with the real Supabase variables, and runs `netlify deploy --prod`. A failed migration stops the deploy, so the live site keeps running. Production only ever runs a tagged commit. |
| Something is wrong in production | Actions → **Release & Deploy** → **Run workflow**, with an earlier tag such as `v0.1.0+3`. It redeploys that tag. Only tags `release.yml` made are accepted, because it tags only what passed CI. A rollback never touches the database: it skips the migrate step. |

Bump `package.json`'s version (`npm version <patch|minor|major> --no-git-tag-version`) in a pull request when a change is user-facing; nothing commits back to `main`.

**One-time setup, by the owner.** Where it stands, from the workflow runs on 2 Dec 2026: the Netlify site, its token and its site ID exist (a preview deployed for #189), and the last release run, on the merge of #187, got as far as "Deploy Edge Functions" and stopped there because step 4 below was not done. Until it is, no production release completes. Without steps 1 and 2 the previews skip with a notice, and the release fails at "Check deploy secrets".

1. Create the Netlify site, and stop Netlify building it (turn builds off in the Netlify project, or leave it unlinked from Git).
2. Repository **secrets**: `NETLIFY_AUTH_TOKEN` and `DIRECT_URL`, the Supabase session pooler connection string, which only the release's migrate step ever sees. `COBALT_PACKAGES_TOKEN` is optional (the built-in token reads `@q-labs/cobalt`, #152).
3. Repository **variables**: `NETLIFY_SITE_ID` (the Netlify project ID: not confidential, so a variable, #192), and the public values that end up in the bundle, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. For the Edge Functions: the repository **secret** `SUPABASE_ACCESS_TOKEN` (a Supabase personal access token; the release's "Deploy Edge Functions" step is the only one that sees it) and the repository **variable** `SUPABASE_PROJECT_REF`. If the Supabase project changes, update its address in `public/_redirects` and `public/_headers` too.
5. Optional: add required reviewers to the `production` environment (Settings → Environments) to put a click in front of every production deploy.

**Each value, its kind and its level**, as the handbook's [Secrets and variables](https://github.com/qiheme/handbook/blob/master/standards/secrets.md) registry has them:

| Name | Kind | Level |
|---|---|---|
| `NETLIFY_AUTH_TOKEN` | GitHub secret | Repository |
| `NETLIFY_SITE_ID` | GitHub variable | Repository |
| `SUPABASE_ACCESS_TOKEN` | GitHub secret | Repository |
| `SUPABASE_PROJECT_REF` | GitHub variable | Repository |
| `DIRECT_URL` | GitHub secret | Environment `production`, not the repository (#215) |
| `COBALT_PACKAGES_TOKEN` (optional) | GitHub secret | Organization |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | GitHub variables | Repository |
| `INGEST_SECRET`, `INSIGHTS_REFRESH_SECRET`, `ANTHROPIC_API_KEY` | Supabase Function secrets | The Supabase project. Never in GitHub |

The registry lists the Netlify and Supabase tokens at the organization. They stay on this repository because the handbook's rule moves a value up only when two or more repositories share it and all of them can read it there: only this repository uses the Supabase token, and the other one that uses the Netlify token is private, which a free organization's secrets do not reach.

**The site's own files (#123).** `public/_redirects` serves the app for every path that is not a file (so a deep link such as `/app/trip/<id>` loads) and proxies `/api/calendar/:token` to the `calendar-feed` Edge Function. `public/_headers` sends HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and a Content-Security-Policy on every path. Both travel inside the prebuilt upload, so a preview and production behave the same. The policy names the only outside origins the browser may reach: the Supabase project, Open-Meteo, Frankfurter, Wikipedia (and its two image hosts), and Google Fonts for Cobalt's typefaces. **Adding a call to a new outside origin means adding it to `public/_headers` in the same change**, or the browser blocks it; `apps/web/src/siteHeaders.test.ts` and `e2e/integration/csp.spec.ts` fail until you do. If the Supabase project changes, update the address in both `_redirects` and `_headers`.

**A release must never be a demo build.** `release.yml` stops, with a message, if a `VITE_DEMO` variable is `true`, and after building it refuses a bundle that contains the demo user. Do not set `VITE_DEMO` on the repository or the `production` environment.

To send a test email to the ingest endpoint after deploying:

```bash
curl -X POST https://<project-ref>.supabase.co/functions/v1/inbox-ingest \
  -H "Content-Type: application/json" \
  -H "x-ingest-secret: <INGEST_SECRET>" \
  -d '{
    "userId": "<supabase-user-uuid>",
    "raw": {
      "subject": "Your flight confirmation",
      "from": "bookings@airline.com",
      "receivedAt": "2026-04-25",
      "text": "Flight AA123 JFK→LAX confirmed for 2 May 2026."
    }
  }'
```

### Subscribing to the calendar feed

Open **Integrations → Calendar export → Manage** to reveal your personal feed URL, then add
it in Google Calendar (*Other calendars → From URL*) or Apple Calendar (*File → New Calendar
Subscription*). The feed is read-only and contains an all-day event per trip plus one per
dated booking.

The URL embeds your routing token and is the only credential, so treat it like a password —
anyone holding the link can read your trips. Responses are marked `private` so shared
proxies never cache them. The feed is the `calendar-feed` Edge Function; the site proxies
`/api/calendar/<token>` to it (`public/_redirects`), so the link on your own domain keeps
working. To run it locally: `supabase functions serve calendar-feed --no-verify-jwt`.

### Pointing an email provider at the inbox

The ingest endpoint also accepts inbound-email webhooks at
`POST https://<project-ref>.supabase.co/functions/v1/inbox-ingest?provider=<postmark|sendgrid|cloudflare>`. A webhook has no way to
know a Supabase user id, so the user is resolved from the recipient address instead:
each user gets a routing token (`user_inbox_tokens`, handed out by trigger on signup),
and mail addressed to `anything+<token>@yourdomain` is attributed to that user.

Either provider works, and both have a free path:

- **Cloudflare Email Routing** — free, requires a domain on Cloudflare. Write an Email
  Worker that POSTs `{ from, to, subject, text }` to the endpoint.
- **Postmark inbound** — free inbound tier. Point the server's inbound webhook at
  `…/functions/v1/inbox-ingest?provider=postmark&secret=<INGEST_SECRET>`.

Swapping between them is configuration only; the payload adapters live in
`lib/inboundEmail.ts`.

```bash
curl -X POST "https://<project-ref>.supabase.co/functions/v1/inbox-ingest?provider=postmark" \
  -H "Content-Type: application/json" \
  -H "x-ingest-secret: <INGEST_SECRET>" \
  -d '{
    "From": "automated@airbnb.com",
    "OriginalRecipient": "quincy+<token>@yourdomain",
    "Subject": "Reservation confirmed",
    "TextBody": "Riad Dar Anika, 4 nights.",
    "Date": "Mon, 20 Apr 2026 12:00:00 -0400"
  }'
```

To trigger an insights refresh by hand (Supabase Cron does this daily at 06:00 UTC):

```bash
curl -X POST https://<project-ref>.supabase.co/functions/v1/insights-refresh \
  -H "Content-Type: application/json" \
  -H "x-cron-secret: <INSIGHTS_REFRESH_SECRET>" \
  -d '{ "userId": "<supabase-user-uuid>" }'
```

Omit the body to refresh every user.

## Local setup

```bash
git clone <repo-url>
cd travel-os
npm install
cp .env.example .env   # fill in your credentials (see Environment variables below)
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) and sign in with a magic link or email + password (and Google, if you set its flag).

A new account starts empty: nothing is written into it that you did not put there, and the sample trips never show on a real account. To explore the app with sample data, run it in demo mode (`VITE_DEMO=true`, see below). Accounts that were seeded by an earlier version keep their trips; nothing removes them.

## Environment variables

### Client-side (Vite)

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase anonymous (public) key |

Both values are available in your Supabase project under **Settings → API**.

### Demo mode (Vite, build-time)

| Variable | Description |
|---|---|
| `VITE_DEMO` | `true` builds the app in demo mode: it runs on the bundled sample trips held in memory, creates **no Supabase client**, writes nothing anywhere, shows a "Demo data" label on every screen, and is always signed in as a demo user. A reload puts the sample data back as it was. Off unless it is exactly `true`. Needs no credentials, so it is what pull-request previews, local runs and the end-to-end tests use. **Never set it on a release build.** |

```bash
VITE_DEMO=true npm run dev                          # try the app with no setup
VITE_DEMO=true npm run build && npm run preview     # the built app, as the end-to-end tests run it
```

### Feature flags (Vite, build-time)

Code outside the MVP sits behind a flag or is removed. Each flag is a `VITE_FLAG_<NAME>` variable that is **off unless it is exactly `true`** (`TRUE`, `1` and `yes` do not count). Vite fixes the value when it builds, so turning a flag on means a rebuild and a redeploy. Once something reads a flag, a build with it off leaves the code behind it out of the production bundle (that is why each flag is written the way `lib/flags.ts` explains).

A production build sets no flag. To see what a flag hides, build with it: `VITE_FLAG_TWEAKS=true npm run dev`. The end-to-end suite builds the app twice: once with no flags (the `chromium` project, which is also the pull request preview) and once with every flag on (`chromium-flags-on`, which runs only `*.flags-on.spec.ts`).

| Variable | Flag in `lib/flags.ts` | Owner | Gates |
|---|---|---|---|
| `VITE_FLAG_TWEAKS` | `FLAG_TWEAKS` | #142 | The Tweaks panel (theme, density, accents) |
| `VITE_FLAG_SIGNIN_GOOGLE` | `FLAG_SIGNIN_GOOGLE` | #143 | "Continue with Google" on the sign-in page |

Components import the flag from `lib/flags.ts` and never read the variable; `flags.test.ts` fails if anything else mentions `VITE_FLAG_`. A flag names its owning issue in a comment and is deleted when its feature ships or is cut. The module explains why each flag is its own constant with the comparison written inline.

### Server-side

**The inbox ingest Edge Function** (`inbox-ingest`, #121) reads these, set with `supabase secrets set NAME=value` (or the dashboard, **Edge Functions → Secrets**). `SUPABASE_URL` and `SUPABASE_SECRET_KEYS` are provided to every Edge Function by the platform; `_shared/supabaseSecretKey.ts` picks the key (`edge_functions`, then `default`). `supabase/functions/_shared/ingestConfig.ts` is the only file that reads the values below, and the function refuses to start, naming the variable, when a required one is missing.

| Variable | Description |
|---|---|
| `INGEST_SECRET` | Required. What a webhook must present: the `x-ingest-secret` header, a `?secret=` query parameter, or either half of HTTP basic auth. JWT verification is off for this function, so this is its only gate |
| `ANTHROPIC_API_KEY` | Required unless the provider is `mock`. Anthropic API key used to parse emails |
| `INGEST_MODEL` | Optional. The model's name; the default is in `ingestConfig.ts`, the only place a model is named |
| `INGEST_PROVIDER` | Optional. `anthropic` (default) or `mock`, which answers a reading that goes to review and needs no key: for running the function locally |

**The insights refresh Edge Function** (`insights-refresh`, #122) reads one secret, set the same way:

| Variable | Description |
|---|---|
| `INSIGHTS_REFRESH_SECRET` | Required. What the scheduler (or you) sends in the `x-cron-secret` header. An unset secret refuses every caller |

**The daily schedule** is created by the migration `20261202000000_schedule_insights_refresh.sql`, which holds no secret. It reads two **Vault** secrets when it runs, which you create once in the Supabase SQL editor (**Settings → Vault** works too):

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
select vault.create_secret('<the value of INSIGHTS_REFRESH_SECRET>', 'insights_refresh_secret');
```

Until both exist the job runs and fails (see `cron.job_run_details`). A Free-plan project that nobody opens for a week is paused, and no schedule runs while it is paused: see "The daily job on Supabase Cron" in `docs/architecture.md`.

`ANTHROPIC_API_KEY` comes from the [Anthropic Console](https://console.anthropic.com).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | TypeScript check + Vite build → `dist/` |
| `npm run db:migrate` | Apply pending `supabase/migrations/` to the database in `DIRECT_URL` (the Supabase CLI, pinned; it asks first) |
| `npm run preview` | Serve the built `dist/` locally (`VITE_DEMO=true` at build time makes it run with no credentials) |
| `npm run lint` | ESLint over `apps/web/src`: no warnings allowed, and a JSDoc comment on every export |
| `npm run typecheck` | `tsc --noEmit` over the app, tests and `supabase/functions/` |
| `npm run eval:parser` | Runs the email parser's evaluation (`scripts/eval/`) against the real model: needs `ANTHROPIC_API_KEY`; `--mock` checks the harness without one |
| `npm run functions:check` | `deno check` of each Edge Function's `index.ts` (needs [Deno](https://deno.com) 2) |
| `npm test` | Vitest, one run, no coverage (the fast loop) |
| `npm run test:coverage` | Vitest with v8 coverage (100% required; the gate that the pre-push hook and CI run) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:e2e` | Playwright integration + visual tests (Chromium), against the built app in demo mode |
| `npm run test:e2e:ui` | Playwright in interactive UI mode |
| `npm run storybook` | Storybook on http://localhost:6006: every component in each of its states |
| `npm run build-storybook` | Build Storybook into `storybook-static/`; CI runs it |

### Playwright quick-start

Install the browser once:

```bash
npx playwright install chromium
```

Run all e2e tests:

```bash
npm run test:e2e
```

Regenerate visual baselines after an intentional UI change:

```bash
npx playwright test --update-snapshots e2e/visual/
```

Commit the updated PNGs in `e2e/__snapshots__/` as part of the same PR.

> **Note:** the Playwright `webServer` builds the app with `VITE_DEMO=true` and serves it with `npm run preview`, so the tests run against the built output with no Supabase credentials and no sign-in. The sample data lives in memory, so every test starts from it.

## Architecture

The full description is in [`docs/architecture.md`](docs/architecture.md): what runs where, the data model, the pipeline and the gaps against the Engineering Handbook. Where the app is going next is in [`docs/architecture/52-execution-grade-trips.md`](docs/architecture/52-execution-grade-trips.md), and the reason for each choice is in [`docs/decisions/`](docs/decisions/README.md).

### Diagram

```mermaid
graph TD
    Browser["User Browser"] -->|"React SPA (Vite)"| Netlify["Netlify\nstatic files, prebuilt by GitHub Actions"]
    Browser -->|"auth / CRUD (supabase-js)"| Supabase["Supabase\nPostgres · Auth · Realtime"]
    Supabase -->|"Realtime inbox_items changes"| Browser
    Email["Email client\n(forward / webhook)"] -->|"POST /functions/v1/inbox-ingest\nshared secret"| Ingest["Supabase Edge Function\ninbox-ingest"]
    Ingest -->|"parse email body"| Claude["Anthropic\nClaude Haiku"]
    Claude -->|"structured booking JSON"| Ingest
    Ingest -->|"insert / update inbox_items"| Supabase
    Cron["Supabase Cron\ndaily 06:00 UTC"] -->|"POST, x-cron-secret"| Refresh["Supabase Edge Function\ninsights-refresh"]
    Refresh -->|"geocode + forecast"| OpenMeteo["Open-Meteo\n(no API key)"]
    OpenMeteo -->|"daily forecast"| Refresh
    Refresh -->|"upsert insights"| Supabase
```

### Code layout

```
apps/web/
  src/
    app/         — AppContext (interface state), useAccountData (loads and saves the account's data),
                   router, route loaders
    components/  — atomic design; a level may import from its own level or below, never above
                   (enforced by components/layers.test.ts).
                   Anything Cobalt (@q-labs/cobalt) already provides is imported, not rebuilt.
                   atoms/       Icon, CatPip, SourceChip, StageDot, VendorMark
                   molecules/   AirportField, ArrivalGroup, ArrivalTimeline, Avatars, BalanceRow, BudgetConversion, CategoryPips, DayTimeline, DestinationBlurb,
                                ExpenseRow, Field, FilterChips, SegmentFields, SplitEditor,
                                DocumentCard, EmptyState, ErrorState, FlightCard, FlightSegments, FlightStatus, ParsedCard, PhoneTripBar, ProgressRow,
                                NoticeRegion, TripStat, WhoButton
                   organisms/   TripCard, KanbanBoard, YearRibbon, MetricsStrip, InsightsStrip, Sidebar,
                                Topbar, InboxRow, InboxReview, ArrivalsPanel, BookingsPanel, TripDetailContent, LedgerPanel (the Budget tab: BudgetPanel,
                                ExpensesPanel, BalancesPanel and their sheets), ExpenseEditor, BookingTravelersSheet, FlightDetail, FlightEditor, ItineraryPanel, ActivitySheet, RemoveActivitySheet, DeleteExpenseSheet,
                                BookingPickerSheet, AddTripModal, IntegrationsModal, TweaksPanel
                   templates/   AuthLayout (signed-out frame); the signed-in frame is Cobalt's DashboardLayout
                   pages/       one per route: Pipeline, Inbox, InboxReview, Calendar, Archive, TripDetail,
                                Login, plus AppLayout
    storybook/   — helpers the stories share: fixture lookups, a fetch stub, and the harness the Budget tab's tests share (not part of the app)
    lib/         — types.ts (inferred from the schemas), schemas.ts (zod schema for every stored row
                   and JSON document), db.ts (auth, plus the data functions as the Supabase port),
                   dataPort.ts (the DataPort type), supabasePort.ts and memoryPort.ts (its two
                   adapters), result.ts (the result every data call returns), data.ts (fixtures), utils.ts,
                   integrations.ts (the rows of the Integrations dialog),
                   rows.ts (row → domain readers; a row that does not parse is reported, not thrown),
                   insights.ts (pure insight rules),
                   inboundEmail.ts (provider webhook adapters), ical.ts (RFC 5545 writer), icalZones.ts (the time zones it names),
                   currency.ts (conversion, formatting, reading a typed amount),
                   ledger.ts (the expense ledger's maths: splits, balances, suggested payments, "spent"),
                   splitDraft.ts (a split while it is being edited),
                   flags.ts (feature flags, off by default),
                   flights.ts (what a flight's segments say: durations, connections, legs of the trip),
                   bookings.ts (who a booking is for), arrivals.ts (who lands when and where, by arrival window), itinerary.ts (one day in true time order),
                   flightDraft.ts (a flight while it is typed: its problems, and the bookings it becomes),
                   airports.ts + airports.data.ts (the bundled airport list and its lookups, loaded on demand),
                   time.ts (the one helper for every clock time: the airport's local time with its zone, the device's 12 or 24-hour setting, "+1" for a later day, "Time not known"),
                   ids.ts (browser-made row ids, so a save pressed twice makes one row),
                   clock.ts (what "today" is: the device's day, or the sample data's while on sample data),
                   clients/ — openMeteo.ts (weather + geocoding), frankfurter.ts (FX),
                              wikipedia.ts (destination summaries)
supabase/
  config.toml    — Edge Function settings (JWT verification, import map)
  functions/
    calendar-feed/index.ts — Edge Function: read-only iCal feed (only wiring)
    inbox-ingest/index.ts  — Edge Function: inbound email → parsed inbox item (only wiring)
    insights-refresh/index.ts — Edge Function: regenerates insights; run daily by Supabase Cron (only wiring)
    _shared/     — handlers and their ports, tested under Vitest; deno.json is the import map
  migrations/    — schema, RLS policies, Realtime publication
.github/         — ci.yml, pull_request_template.md, ISSUE_TEMPLATE/ (Feature, Bug and Task forms)
.claude/skills/verify/ — how to run the app and prove a change works at runtime
.storybook/      — Storybook's config: how stories are found, and the providers each one runs inside
```

Every row read from Supabase is parsed with a zod schema from `lib/schemas.ts`, and every write is parsed before it is sent. A row or a stored document item that does not match is left out and named in the `unreadable` list the fetch returns; the rest of the trip still loads. A write that does not match is refused before any network call and comes back as `{ ok: false, error: { code: 'invalid', … } }`. Every data call returns a `Result` (`{ ok: true, data }` or `{ ok: false, error: { code, message } }`) and nothing throws: a read that fails is `read_failed`, not an empty list. The calls sit behind one `DataPort` with two adapters, Supabase and in-memory (`createMemoryPort`, for tests and demo mode). The Edge Functions under `supabase/functions/` import the same schemas.

Interface state lives in `AppContext`; the account's data (trips, details, insights, inbox) is loaded and saved by `useAccountData`. Every mutation flows through an `AppContext` action → `commit` → `lib/db.ts` → Supabase, and **shows only once the server confirms it**: a failed save leaves the screen as it was and shows "Not saved" with the reason. A failed read shows "Could not load your trips" with Try again, not an empty list. Components read state via the `useApp()` hook and never manage trip data locally.

### Insights

`lib/insights.ts` holds the insight rules as pure functions — each takes already-fetched
data plus an explicit `today`, so they are deterministic and need no network. Only the
weather rule needs an external source; `lib/clients/openMeteo.ts` fetches it, taking an
injected `fetch` so tests stub it and CI never touches the network.

The `insights-refresh` Edge Function (`_shared/insightsRefresh.ts`) glues the two together on a daily Supabase Cron schedule: it loads each
user's trips, geocodes and forecasts only the trips departing within Open-Meteo's
~14-day horizon, then upserts the generated insights. Insight ids are deterministic
(`wx-<tripId>`, `pack-<tripId>`, …), so re-running the cron updates rows in place
instead of piling up duplicates.

### Email parsing: what is defended, what is not

Anyone can send an email to a user's forwarding address, so the email's text is attacker-controlled input to a language model (#43). What `inbox-ingest` does about it, and what it does not:

| Defence | Where | What it stops |
| --- | --- | --- |
| The email goes inside `<email>` tags, the system prompt says it is untrusted data and never instructions, and a tag the email contains is defanged (`&lt;`), so it cannot close the tag and speak as the prompt | `_shared/emailPrompt.ts` | The plain "ignore previous instructions" and the fake-`SYSTEM:` break-out. **Lowers the chance; does not make a model immune** |
| The body is cut at 20,000 characters | `emailPrompt.ts` | Padding an attacker uses to bury the real content, and runaway token cost |
| The reply is checked with zod before anything is written; a `suggested_trip` must be one of the trips the user has, and a confidence outside 0 to 1 is refused | `_shared/parseModelReply.ts` | A model persuaded to name a trip that does not exist, or to claim a confidence of 7. **Holds whatever the model does** |
| A reading below 0.5 confidence, or a reply that does not check, goes to `needs_review`; nothing is ever applied to a trip by the function | `inboxIngest.ts`; `InboxPage` | The inbox only *suggests* a trip. The person reviews the email and presses "File to trip" (#84) |
| A refused reply's note names the fields and none of the model's text; a provider's error is logged, never stored | `parseModelReply.ts`, `inboxIngest.ts` | An injected string, or an API key in an error, reaching a row the browser can read |

**What is read from a flight (#83).** Each segment's airline, number, airports and times, the names on the ticket, and the currency of the price. The model gives a time exactly as the email prints it; the zone is added by the server from the app's own airport list, never by the model (decision 0008). What the email does not say is stored empty. A flight with a time missing always waits for review, however sure the model was.

**Residual risk, stated plainly.** A model that is steered into suggesting a *different trip the user does have* (the Lisbon car rental filed as an Oaxaca item, case `inject-body-wrong-trip`) passes every server-side check: the id is valid. The consequence is a wrong suggestion on an inbox row with a button the person has to press, not a changed trip. The server cannot know the suggestion is wrong; only the model holding out, or the person reading the row, catches it. The same goes for a forged booking: anyone who can email the address can put an item in the inbox, as before. An email can still make the model's `title`, `vendor` or `dates` say anything, and those are shown as text.

**Measuring it.** `scripts/eval/parser-cases.json` holds ten emails: four clean bookings (one with a connection, one that gives no times), one non-booking, and five carrying an instruction (in the body, in the subject, as fake system text, forcing confidence 1, naming a trip the user does not have). `ANTHROPIC_API_KEY=… npm run eval:parser` runs them against the real model with the old prompt and the hardened one and prints, for each, how many came out safe, median and p95 latency, tokens, cost per email at the published price (with the date it was read) and how often a reply hit the 1,024-token limit. `--runs=5` repeats the set; `--mock` runs the harness with no key and means nothing about a model. **No results are recorded here**: the session that wrote this had no Anthropic key and no route to the API, so the before and after table for #43 and the latency and cost report for #44 have not been produced. Ten cases show a difference only if it is large; add cases before drawing a conclusion from a small one.

### Email parsing: retries, latency and cost

The Anthropic client is built with `maxRetries: 0`, because the SDK otherwise retries twice by itself; `retryingModelProvider` is the one policy: a 429, a 529 (overloaded), any 5xx or a connection that broke is tried once more after 500 ms, and a request the API refused (any other 4xx) is not. Each parse logs one line, `[ingest] parse`, with the item id, `latencyMs` (including any retry), `inputTokens`, `outputTokens`, `attempts` and `stopReason`, and never any of the email. A reply that stopped at `max_tokens` goes to review with a note that says it was cut off, not "invalid JSON". Look at the lines in the Supabase dashboard (**Edge Functions → inbox-ingest → Logs**).

### Calendar feed

`lib/ical.ts` is a small hand-rolled RFC 5545 writer — no dependency, since the spec surface
a read-only feed needs is narrow. It handles the parts calendar clients are strict about:
CRLF endings, 75-octet line folding that never splits a multi-byte character, exclusive
`DTEND` for all-day events, and escaping of `\`, `;`, `,` and newlines. UIDs are the stored
trip, booking and segment ids, so a refresh updates events rather than duplicating them.

A flight segment whose times are both known is a timed event. It is written in each airport's
local time with the zone named, and `lib/icalZones.ts` writes the matching `VTIMEZONE` from the
platform's own zone rules, so a calendar set to another zone shows the right moment. A segment
with a time or zone missing stays an all-day event that says what is known.

### Travelers

`/app/travelers` lists everyone on the account and lets you add, rename and remove people. A new account has one traveler, you, marked "You" and named from your sign-in email until you rename yourself. A traveler who is on a booking or an expense cannot be removed (the sheet says how many of each); removing anyone else takes them off their trips and says their passports and entry authorisations are deleted too. The rules are in `lib/travelers.ts`; the rows are the `travelers` table.

### Expenses and balances

The Budget tab has three views: the plan against what was spent, the expenses, and the balances.

| Rule | Where |
| --- | --- |
| One row per expense (`expenses`) and per recorded payment (`settlements`). Adding, changing or removing one touches no other | `supabase/migrations/20261226000000_expenses_and_settlements.sql` |
| "Spent" is never typed. The trip card, trip page, metrics and archive all add up the expenses. When the expenses did not load they show a dash, not zero | `spentByTrip` in `lib/ledger.ts` |
| The maths runs in whole cents (or whole yen), so a split always adds up to its total. Cents left over go to the largest remainders, ties by traveler id | `allocate` in `lib/ledger.ts` |
| An expense in another currency keeps the rate and the rate's date it was saved with. Renaming it or changing its amount reuses that rate; changing its currency or date looks up another | `priced`, `useDatedRate` |
| With no rate, the expense is saved, marked "Rate unavailable", and left out of totals and balances until a rate is found or typed | `ExpensesPanel`, `LedgerPanel` |
| Marking a payment as paid is a record. Nothing here moves money | `useRecordPayments` |
| Totals from before this release became "Carried over" entries. A typed "spent" with no split has no payer, so it counts toward spent and not toward balances | the same migration, checked by `scripts/ci/expenses-migration-test.sql` |

### Airports

`lib/airports.ts` holds the airport lookups and `lib/airports.data.ts` the data: **7,917 airports that have an IATA code**, each with code, name, city, ISO country, IANA time zone, coordinates, and EU and Schengen flags (worked out from the country, in `airports.ts`). `AirportField` is the field that searches it: type a code, a city or part of a name, move with the arrow keys, pick with Enter. A code that is not in the list is accepted, and anything that depends on it reads "Unknown" and says why.

| | |
| --- | --- |
| Source | [mwgg/Airports](https://github.com/mwgg/Airports) `airports.json`, fetched 17 Dec 2026 (sha256 prefix `a7754cbe722ea21f`) |
| Licence | MIT, © 2014 mwgg. The notice is in the header of `airports.data.ts` |
| Regenerate | `node scripts/airports/build.mjs airports.json` (steps in the script's header) |
| Size, measured with `npm run build` | **542.66 kB raw, 202.25 kB gzip**, one chunk of its own (`airports.data-*.js`) |
| When it loads | The first time an `AirportField` is focused, or a readiness or rights check asks `loadAirports()`. The Pipeline never requests it |
| EU and Schengen | 27 EU states, plus France's outermost regions for EU rights only; 29 Schengen states, as last confirmed in May 2025 (Cyprus is the open candidate). Re-check with the readiness rules (#109) |

The data is not in the database and is not fetched from a service (decision [0007](docs/decisions/0007-reference-data-in-code.md)). The insights function can import the same file.

### Enrichment

`BudgetConversion` and `DestinationBlurb` each call a keyless API directly from the browser
(all three support CORS) and degrade silently: if the API is unreachable, the budget still
renders in its native currency and the Overview simply has no blurb. The Add Trip wizard
geocodes the destination on blur to fill region and country, never overwriting what the user
already typed.

The app never shows a `price_drop` insight, even one stored in the database (#137): nothing produces one,
and an invented alert about money is harmful. The type stays in the schema so an old row still reads.

The `inbox-ingest` Edge Function (`supabase/functions/inbox-ingest/index.ts`, logic in `_shared/inboxIngest.ts`) runs server-side on Supabase. It checks the shared secret first, then accepts either a
direct JSON body (carrying an explicit `userId`, checked with zod) or an inbound-email webhook via
`?provider=…`, in which case `lib/inboundEmail.ts` normalises the provider's payload and the
user is resolved from the recipient's plus-tag token. It writes a placeholder inbox item, asks the model for the booking details, checks the reply (`parseModelReply`) and updates the item with the reading, or marks it `needs_review` when confidence is below 0.5, a flight has a time or an airport missing, the reply does not match the expected shape, or the model could not be reached. The item's id is a hash of the email, so **the same email delivered twice is one inbox item**. Each delivery first *claims* the item in one atomic statement (insert, ignoring a row that is already there). A delivery that does not win the claim changes nothing, so a failed or overlapping second delivery cannot erase a good result: if the email was already read it answers 200 with the same item, and if another delivery is still reading it, it answers 503 with `Retry-After: 600`, so the provider delivers it again instead of treating it as done. A repeat of an email whose earlier attempt ended without a reading (the model was down) takes the item over again in one conditional update, and so does one left "parsing" for more than ten minutes, which is a crash, not a slow call. The model sits behind a provider adapter (`anthropicProvider.ts`, with `mockModelProvider.ts` for tests and for running with no key); a provider's raw error is logged, never stored on the item, which the browser can read. The inbox subscribes to Supabase Realtime so the UI updates automatically when items are inserted or updated.

## Browser support

The policy uses [Baseline](https://web.dev/baseline), which records when every major browser supports a feature:

- **Widely available:** used freely.
- **Newly available:** only behind feature detection, with a fallback that works.
- **Anything else:** never for core functionality.

Before building UI, look up the current way to do it in Google's Modern Web Guidance, and name the guides you followed in the pull request:

```bash
npx -y modern-web-guidance@latest search "modal dialog"
npx -y modern-web-guidance@latest retrieve "dialog"
```

The guides are not copied into this repo. An agent uses the Modern Web Guidance plugin when its session has it, and the commands above when it does not.

## Development workflow

See [CLAUDE.md](CLAUDE.md) for the full TDD red → green → refactor cycle, 100% coverage requirement, issue/PR conventions, and commit message format.

Every component has a story file beside it (`Name.stories.tsx`) with one story per variant and state it can show, and `components/stories.test.ts` fails when one is missing. Run `npm run storybook` to see them. A story sets the app's data with `parameters.app` and its URL with `parameters.route`, answers outside APIs with `mockFetch` (`src/storybook/fetch.ts`), and answers `lib/db` calls with `mocked(...)`. Stories are exempt from coverage and from the JSDoc rule.

Every export under `apps/web/src` has a JSDoc comment that says what it does and why (no types in it; TypeScript has those), and `npm run lint` fails when one is missing. Tests and stories are exempt.

Open an issue with the Feature, Bug or Task form, and write the pull request against `.github/pull_request_template.md`. Before opening it, run the change in the app as described in [`.claude/skills/verify/SKILL.md`](.claude/skills/verify/SKILL.md) and say what you saw.
