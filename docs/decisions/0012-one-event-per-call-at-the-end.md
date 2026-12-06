# 0012. A call is one event, written when it ends

| | |
| --- | --- |
| **Status** | Proposed. The owner chose it on 6 Dec 2026 (#188, decision 2), for the first release |
| **Written** | 6 Dec 2026, with #188 |
| **Work** | #185 |

## Context

#185 records every call the app and its functions make. An event can be written once when the call ends, or at the start and again at the end. The handbook (D29) says one, at the end: a row at the start and a row at the end say the same thing twice.

## Decision

One `call.ended` event per call, written when it ends, with its name, where it ran, duration, status, a reason code if it failed, and what caused it.

## Runner-up

A `call.started` event plus a `call.succeeded` or `call.failed` event. It shows calls that never end (a tab closed mid-save, a function that times out), which an end-only event misses. Deferred, not rejected: **the owner wants this later.**

## Consequences

- Half the events per call, and one shape for every call.
- A call that never ends leaves no event. A function's timeout still leaves a log line from the host.
- Moving to start-and-end later changes the event names and doubles call volume. It differs from the handbook, so it needs its own record.

## Reopen when

The owner schedules start-and-end events. That record replaces this one.
