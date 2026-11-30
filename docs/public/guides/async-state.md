---
title: Async state
description: Read when a value comes from a request. Load a promise into a value while it is observed, map its failure into the value, and keep the status and retry policy in the request library.
---

## Example

Sorus ships no loading flag, refetch, cache, or Suspense hook; a request
library, such as TanStack Query, owns those, and Sorus holds the answer. The
chat's profile request is loaded into `$profile`, with a status union the
application writes once.

<!-- region chat/asyncState.ts#promise -->

## Rules

- `load` starts the request and passes it `signal`, never returns a started
  promise: the last observer leaving aborts it, and each new observation
  requests again.
- Map a failure the screen shows into the value, inside `load`. A rejection
  left unmapped goes to the realm's `onError`, and the value keeps what it
  held.
- Hold a value that must keep its answer across screens with
  `Source.observe` ([Lifecycles](../state/lifecycles.md)). Unobserved, it
  resets to `initial`, and the next observer requests again.
- Keep the status, retry, and refetch policy in the request library or in
  plain code. Sorus holds the answer; the library decides when to ask.

## Answers

| Call | Answers |
| --- | --- |
| `Computed.fromPromise(realm, load, initial, { equals?, name? })` | A read-only computed value. `load(signal)` runs from the first observer and is aborted by the last; the value is `initial` until it resolves and again once unobserved. |

## With Effect

`Program.fromEffect` answers the same kind of value over an Effect, interrupted
when the last observer leaves: see [Programs](../effect/programs.md).

## See also

- [Lifecycles](../state/lifecycles.md): `Source.observe` and `Source.onObserved`.
- [Live data](./live-data.md): a request whose answer replaces rows.
- [Saving state](./saving.md): a result that must be saved or restored.
- [Programs](../effect/programs.md): `Program.fromEffect`.
