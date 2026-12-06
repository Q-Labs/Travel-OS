# 0016. The calendar feed is logged like any other call

| | |
| --- | --- |
| **Status** | Proposed. The owner chose it on 6 Dec 2026 (#188, decision 6) |
| **Written** | 6 Dec 2026, with #188 |
| **Work** | #185 |

## Context

Calendar apps fetch the feed on their own schedule, often every few hours, for every subscribed person, whether or not anyone opens the app. It could become most of the event volume.

## Decision

The feed is built with the same wrapper as the other functions: one log line and one `call.ended` event per request. It is the first thing thinned if volume matters, for example by counting per hour instead of per request.

## Runner-up

Sample or count the feed from the start. Rejected: volume is not known, and one rule for every function is simpler to test.

## Consequences

- Feed requests show up in the counts and can be filtered out by name.
- Event volume grows with subscribers, not with use.

## Reopen when

Feed events use a large share of PostHog's free tier, or crowd out the counts the owner reads.
