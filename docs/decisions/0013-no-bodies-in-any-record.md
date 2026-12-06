# 0013. No request or response body is ever kept, in an event or a log

| | |
| --- | --- |
| **Status** | Proposed. The owner chose it on 6 Dec 2026 (#188, decision 3) |
| **Written** | 6 Dec 2026, with #188 |
| **Work** | #184, #185 |

## Context

A body is what a person typed, a booking's details, or a forwarded email. The handbook's never-list includes bodies, and says keeping one is a decision of its own, with a date after which it is deleted.

## Decision

No body, of a request or a response, is kept in any event or log line. A record keeps the size in bytes and the status instead. This covers the model's prompt and reply in `inbox-ingest`: the model name, token counts and duration only.

## Runner-up

Keep bodies of failed calls only, for a few days, to debug them. Rejected: a failed save still carries what the person typed, and a log has weaker protection than the table it came from.

## Consequences

- A fault that needs a body is reproduced, not read from a log.
- The parser's evaluation (`scripts/eval/`) stays the way to study model output.

## Reopen when

A fault cannot be understood without a body. That starts a new record with a deletion date.
