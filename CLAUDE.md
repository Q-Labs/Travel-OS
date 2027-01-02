# Travel OS — Claude Code Guide

## Project layout

```
apps/web/
  src/
    app/         — AppContext (interface state + useApp), useAccountData (loads and saves the account's
                   data: shows a change only once the server confirms it), router, routes (loaders), main
    components/  — atomic design; a level may import from its own level or below, never above
                   (enforced by components/layers.test.ts).
                   Anything Cobalt (@q-labs/cobalt) already provides is imported, not rebuilt.
                   atoms/       Icon, CatPip, SourceChip, StageDot, VendorMark
                   molecules/   AirportField, ArrivalGroup, ArrivalTimeline, Avatars, BalanceRow, BudgetConversion, CategoryPips, DayTimeline, DestinationBlurb,
                                ExpenseRow, Block, Field, FilterChips, SegmentFields, SplitEditor,
                                DocumentCard, EmptyState, ErrorState, FlightCard, FlightSegments, FlightStatus, ParsedCard, PhoneTripBar, ProgressRow,
                                NoticeRegion, TripStat, WhoButton
                   organisms/   TripCard, KanbanBoard, YearRibbon, MetricsStrip, InsightsStrip, Sidebar,
                                Topbar, InboxRow, InboxReview, ArrivalsPanel, BookingsPanel, TripDetailContent, LedgerPanel (the Budget tab: BudgetPanel,
                                ExpensesPanel, BalancesPanel and their sheets), ExpenseEditor, BookingTravelersSheet, FlightDetail, FlightEditor, ItineraryPanel, ActivitySheet, RemoveActivitySheet, DeleteExpenseSheet,
                                BookingPickerSheet, AddTripModal, IntegrationsModal, TweaksPanel
                   templates/   AuthLayout (signed-out frame); the signed-in frame is Cobalt's DashboardLayout
                   pages/       one per route: Pipeline, Inbox, InboxReview, Calendar, Archive, TripDetail,
                                Login, plus AppLayout
    storybook/   — helpers the stories share (fixture lookups, a fetch stub) and ledgerHarness.tsx, which the Budget tab's
                   tests share; not part of the app
    lib/         — types.ts (inferred from schemas.ts), schemas.ts (zod: one schema per stored row and
                   JSON document), rows.ts (rows → domain, reporting what does not parse),
                   result.ts (the Result every data call returns), dataPort.ts (the DataPort type),
                   supabasePort.ts + memoryPort.ts (its two adapters), data.ts (fixtures),
                   integrations.ts (the Integrations dialog's rows),
                   db.ts (auth, plus the data functions as the Supabase port),
                   ledger.ts (the expense ledger's maths, in whole minor units: the only place "spent", shares and
                   balances are worked out), splitDraft.ts (a split while it is edited), currency.ts,
                   trips.ts (pure trip selectors), supabase.ts (client), utils.ts,
                   flags.ts (feature flags: VITE_FLAG_*, off unless "true"),
                   flights.ts (what a flight's segments say: durations, connections, legs of the trip),
                   bookings.ts (who a booking is for), filing.ts (what a forwarded email becomes: its bookings, the travelers on the ticket, and what it repeats), arrivals.ts (who lands when and where, by arrival window), itinerary.ts (one day in true time order),
                   flightDraft.ts (a flight while it is typed: its problems, and the bookings it becomes),
                   airports.ts + airports.data.ts (bundled airport list, lookups; loaded on demand),
                   time.ts (every clock time: airport-local, zone labelled, 12 or 24-hour, +1 day mark; decision 0008),
                   ids.ts (newId: browser-made row ids, so a retried save cannot add a second row),
                   clock.ts (today: startOfDay, isoDate, DEMO_TODAY; read once into AppContext as `today`),
                   zodConfig.ts (turns zod's code generation off; main.tsx imports it first)
public/          — _redirects and _headers: what Netlify reads from the prebuilt upload (routing, the
                   calendar proxy, security headers and the Content-Security-Policy)
supabase/
  functions/     — Supabase Edge Functions (Deno): calendar-feed, inbox-ingest, insights-refresh. <name>/index.ts is only `Deno.serve(handler)`;
                   the handler and its ports live in _shared/ and run under Vitest. Modules shared
                   with the app (lib/rows, ical, schemas, …) are imported by relative path, with the
                   `.ts` extension in any module an Edge Function reaches (Deno needs it).
                   deno.json is the import map; keep its versions equal to package.json's.
                   `npm run functions:check` type-checks every index.ts on Deno.
  config.toml    — per-function settings (verify_jwt, import map)
scripts/eval/    — the email parser's evaluation: parser-cases.json (dataset) and parser.ts (run with a key); the
                   scoring and statistics are in supabase/functions/_shared/parserEval.ts, which has tests
  migrations/
docs/
  architecture.md    — the system as built; updated in the same PR as the code it describes
  architecture/      — one target document per epic that changes data, server code or hosting
  decisions/         — one short record per architecture decision
```

Interface state lives in `AppContext`; the account's data goes through `useAccountData`. Mutations flow `useApp()` action → `commit` → `lib/db.ts` → Supabase, and show only once the server confirms.
Components read via `useApp()` and never hold trip data locally. Only organisms and pages
call `useApp()`; atoms, molecules and templates take everything as props. New UI goes in the
lowest level that fits. Root `vite.config.ts`
configures both the build and the Vitest runner. Requires Node ≥ 24 (see `package.json`).

## Commands

```bash
npm test                       # vitest run: the fast loop, no coverage
npm run test:coverage          # vitest run --coverage: the gate, must stay at 100% (see Coverage)
npm run typecheck              # tsc --noEmit over tsconfig.app.json
npm run test:watch             # vitest in watch mode
npm test -- trips              # run a single file/suite by name filter
npm test -- -t "non-archived"  # run tests matching a title
npm run test:e2e               # Playwright (Chromium) integration + visual specs
npm run test:e2e:ui            # Playwright interactive UI mode
npm run storybook              # Storybook on http://localhost:6006
npm run build-storybook        # build Storybook into storybook-static/ (CI runs it)
npm run dev                    # vite dev server (http://localhost:5173)
npm run build                  # tsc -b + vite build
npm run db:migrate             # apply supabase/migrations to DIRECT_URL (pinned Supabase CLI; asks first)
npm run lint                   # eslint apps/web/src: zero warnings, JSDoc on every export
```

Two husky hooks gate the work. **`.husky/pre-commit` runs `lint-staged`**, which lints and fixes
the staged files under `apps/web/src`. **`.husky/pre-push` runs `npm run typecheck && npm run test:coverage`**
— the push is rejected if either fails. Push-time gates (not commit-time) let the red commit of a
red → green → refactor cycle be committed locally. CI also runs lint and build on every push.

Netlify never builds this repo: GitHub Actions does, then `deploy-preview.yml` (a demo build per pull request) and `release.yml` (a tagged build of `main`) upload it. They share names with `ci.yml` (the workflow called `CI`, the `preview` artifact), which `pipeline.test.ts` pins. See the README's "Deployment on Netlify".

### End-to-end tests

Playwright lives in `e2e/` (integration + visual snapshots). Install the browser once with
`npx playwright install chromium`. The Playwright `webServer` builds the app with `VITE_DEMO=true`
and serves it with `npm run preview`: demo mode runs on the sample data in memory, with no Supabase
client and no sign-in, so specs reach every route without credentials. After an intentional UI change, regenerate
baselines with `npx playwright test --update-snapshots e2e/visual/` and commit the PNGs.

## TDD — red → green → refactor

**Every feature or bug fix must follow this cycle, no exceptions.**

1. **Red** — write a failing test that describes the new behaviour. Run `npm test` and confirm it fails for the right reason before writing any implementation code.
2. **Green** — write the minimal code that makes the test pass. Do not add anything beyond what the test requires.
3. **Refactor** — clean up duplication, naming, and structure while keeping all tests green.

Never ship implementation code that isn't covered by a test written in the red phase first.

## Coverage

The project enforces **100% of all four metrics** (statements, branches, functions, lines) via Vitest v8. A push that drops any metric below 100% will fail CI. If a branch is genuinely untestable (defensive guard, environment-specific path), annotate it with `/* v8 ignore next */` and add a comment explaining why.

Vitest 5 counts more than Vitest 2 did: the implicit `else` of an `if` with no `else`, and a callback nobody calls, are each uncovered. Test them (an unchanged value, an empty result, a callback the test invokes) before reaching for a hint. When a hint is right, put it on its own line before the statement (`/* v8 ignore next */`, `/* v8 ignore if */` or `/* v8 ignore else */`); a hint placed inside an expression, such as in the middle of a ternary, is ignored.

Coverage is measured only over `app/`, `components/`, `lib/`, and `supabase/functions/` (not each function's `index.ts`, which only Deno can run), but `vite.config.ts` **excludes** several files from the requirement: `lib/types.ts`, `lib/data.ts`, `lib/utils.ts`, `lib/supabase.ts`, and `app/AppContext.tsx`. New behaviour added to those files is not counted — but everything else (including `lib/trips.ts`, `lib/db.ts`, and the handlers under `supabase/functions/_shared/`) must be fully covered. Before adding to the exclude list, prefer testing the code.

## Issues and PRs

Every piece of work must be tracked:

1. **Open an issue first** — if no issue exists for the task, create one before writing any code. The issue is the canonical description of the work. Use the Feature, Bug or Task form in `.github/ISSUE_TEMPLATE/`.
2. **Reference the issue in every commit** — use `type(#N): description` format (e.g. `feat(#7): add AddTripModal wizard`).
3. **Close the issue on merge** — add `Closes #N` to the PR description body so GitHub automatically closes the issue when the PR merges. Never leave an implemented issue open. The PR description follows `.github/pull_request_template.md`.
4. **Verify at runtime** — before opening the PR, run the change as `.claude/skills/verify/SKILL.md` describes and say what you saw under Verification.
5. **Keep the PR reviewable: at most 400 changed lines, added plus deleted, in at most 20 files.** Tests count. Lockfiles, generated files, whole-file deletions, plain moves and unchanged handbook kit files do not. Formatting goes in its own PR. Plan the split in the issue, and branch each PR from `main` when you can. CI fails a larger PR (`pr-size.yml`; PRs already open on 2026-12-27 are exempt). If it cannot be split, say why under Size in the PR and add the label `oversize`; past 1,000 counted lines, ask the owner first. How to measure, split and merge a stack: [Workflow](https://qiheme.github.io/handbook/#/standards/workflow).

## Responding to PR review comments

When addressing feedback on a pull request:

1. **Reply to the comment** — briefly explain what was changed and why.
2. **React with an emoji** — 👍 if the feedback was correct/helpful, 👎 if it was incorrect or not applicable (with a short explanation).
3. **Resolve the conversation** — mark the thread as resolved once the fix is pushed.

## Conventions

- TypeScript strict mode — no `any`, no non-null assertions without a comment
- Validate at the boundary with the zod schemas in `lib/schemas.ts`: parse rows on read (`lib/rows.ts`) and values before a write (`lib/db.ts`). Add a field to a schema, not a cast; a new field on a stored document is optional so old documents still parse. Types come from the schemas (`z.infer`), so change the schema and the type follows
- React functional components only; all state via `useApp()` from `AppContext`. A change to server data goes through `commit`, never straight into state: it must not show as saved before the server says so
- UI is built on the **Cobalt design system** (`@q-labs/cobalt`): use its components before writing your own (`components/cobalt-usage.test.ts` guards this) and its tokens for colour, type, radius and shadow. `styles.css` holds only app-specific layout; its legacy names (`--accent`, `--ink`, `--surface`, …) alias Cobalt tokens, so never add a new palette
- **Browser support:** Baseline Widely available with no fallback. Newly available only behind feature detection with a working fallback. Nothing outside Baseline in core functionality. Before building UI, look the task up in Google's Modern Web Guidance: use the `modern-web-guidance` skill if your session has it, otherwise run `npx -y modern-web-guidance@latest search "<task>"`. Retrieve the guide and follow it. Name the guide ids in the PR. This repo's own rules win where they differ: if Cobalt has the component, use it. Do not copy the skill into this repo.
- Code outside the MVP is behind a feature flag or removed. A flag is an exported `FLAG_*` constant in `lib/flags.ts`, read from `VITE_FLAG_<NAME>` and off unless it is exactly `true`; components import it and never read `VITE_FLAG_*` themselves. Keep each flag's comparison inline in its own constant (no helper, no object), or the bundler cannot drop the code behind an off flag. Name the owning issue in a comment, and delete the flag when its feature ships or is cut
- Every component ships with its story: a `Name.stories.tsx` beside it, one story per variant and state it can really show (default, empty, loading, error, as the component has them), built by `npm run build-storybook` in CI. `components/stories.test.ts` fails and names a component that has none. In a story, set the app's data with `parameters.app`, the URL with `parameters.route`, answer an outside API with `mockFetch` from `src/storybook/fetch.ts`, and make a `lib/db` call answer with `mocked(fn).mockResolvedValue(...)`. Stories are exempt from coverage and from the JSDoc rule
- Every export under `apps/web/src` has a JSDoc comment saying what it does and, when it is not obvious, why. No types in it: TypeScript owns them. `npm run lint` fails on a missing one (`eslint-plugin-jsdoc`, handbook D27). Tests and stories are exempt. `@param` and `@returns` tags are not required, because for a component with destructured props they only repeat the type, but a tag you do write needs a description
- The Content-Security-Policy in `public/_headers` lists every outside origin the browser may reach, and forbids inline script and `eval`. A change that calls a new origin, loads a font or image from one, or adds inline script updates that file in the same change (`siteHeaders.test.ts` and `e2e/integration/csp.spec.ts` fail otherwise). Do not add `'unsafe-eval'` or `'unsafe-inline'` to `script-src`: find what needs it
- No new dependencies without discussion (`@q-labs/cobalt` is the agreed design-system dependency; installing it needs a `read:packages` token, see README)
- Commit messages: `type(#issue): short description` (e.g. `feat(#7): add AddTripModal wizard`)

## README

Keep `README.md` current. When a plan includes any of the following, update the README as part of the same PR:

- New user-facing features or removed features
- Changes to setup steps, environment variables, or scripts
- Changes to the architecture or project layout
- New dependencies added after discussion
