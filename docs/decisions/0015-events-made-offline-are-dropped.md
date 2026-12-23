# 0015. An event made while the network is down is dropped

| | |
| --- | --- |
| **Status** | Proposed. The owner chose it on 6 Dec 2026 (#188, decision 5) |
| **Written** | 6 Dec 2026, with #188 |
| **Work** | #184 |

## Context

An event is sent with `fetch`. With no connection, the send fails. Keeping it to send later needs storage on the device and a queue, which [0010](0010-no-offline-no-storage-in-this-release.md) rules out for this release.

## Decision

An event that cannot be sent is dropped. The send never throws and never delays the caller, and nothing is retried or stored. A save refused for another reason while the network is up still sends its `app.answered` event, with the outcome it got.

## Runner-up

Keep events in local storage and send them later. Rejected by 0010: no stored data on a shared phone, and no queue.

## Consequences

- Failures caused by having no connection are mostly not counted. Disruption mode, used on weak signal, is where this matters most.
- No event data is kept on a device.

## Reopen when

0010 is reopened for #108 (offline capture). Events can use the same queue.
