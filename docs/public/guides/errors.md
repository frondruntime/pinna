---
title: Errors and debugging
description: Read when something throws or reruns unexpectedly. Know which errors reach the caller and which go to onError, find why a value recomputed with inspect, and tell errors apart.
---

## Example

`Source.inspect` reports what a value read and why it last recomputed.

<!-- region chat/errors.ts#inspect -->

Every error Pinna throws is a `PinnaError`, told apart by its `_tag`.

<!-- region chat/errors.ts#tag -->

## Rules

- An error with a caller throws to it, and an update that throws is undone:
  every check runs in every build, since Pinna has no development mode.
- An error with no caller goes to `onError` ([Realms](../state/realms.md)): a
  watch effect's, an autorun's after its first run, a hook's, a `Realm.onUpdate`
  listener's. The write has landed; the first run of a watch or autorun throws
  to the caller.
- Name what gets debugged with `{ name }` on a box or a computed value: a
  named computed value keeps why it last recomputed, and its errors name it.
- Match an error by `isPinnaError`, never by `instanceof`, which fails across
  two copies of Pinna, or by message text, which changes with the API.

## Answers

| Call | Answers |
| --- | --- |
| `Source.inspect($x)` | `{ name, realm, dependencies, observers, lastReason, stages }`, one level deep. `lastReason` is `undefined` unless the value is a named computed value that has run. |
| `isPinnaError(error, tag?)` | Whether `error` is a `PinnaError`; with `tag`, whether it is that error, narrowed to its class. |

## With Effect

A schema adds `ValueRejectedError` and `DecodeError`, each with the
`Schema.SchemaError` as `cause`: see [Schema-checked boxes](../effect/boxes.md).
A program's defect is logged, not thrown: see [Programs](../effect/programs.md).

## See also

- [Error messages](../reference/errors.md): every message, its cause, and the fix.
- [Updates](../state/updates.md): what an update undoes when it throws.
- [Reacting](../state/reacting.md): watch and autorun, and their first run.
- [Testing](./testing.md): asserting on a rejected write.
