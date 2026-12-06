# 0014. The first release logs screens, answers and calls

| | |
| --- | --- |
| **Status** | Proposed. The owner chose it on 6 Dec 2026 (#188, decision 4) |
| **Written** | 6 Dec 2026, with #188 |
| **Work** | #184 |

## Context

The design's Screen Flows page lists 149 actions and 70 outcomes across 20 screens (1 Dec 2026). #184 was written to log every action. Most actions that matter end in a save, which `commit` already sees, and every screen passes through the router.

## Decision

The first release writes events from four places: the router (a screen is shown), `commit` (the app answers a change), the data port, and the Edge Function wrapper (a call ends). Taps that save nothing, such as opening a menu, come later. #184 is narrowed to match.

## Runner-up

Every action from the start, as #184 was written. Rejected for now: 149 hand-placed events, each needing a test, before anyone uses the app.

## Consequences

- Four hooks, each tested once, cover every screen and every save.
- Questions about taps that save nothing (did anyone open the filter?) cannot be answered until the later work.

## Reopen when

The owner needs to count a tap that saves nothing.
