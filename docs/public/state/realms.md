---
title: Realms
description: Read when deciding where state lives and when it ends. Make a realm, keep each observable to the realm that made it, see where errors with no caller go, and dispose a realm.
---

## Example

A realm holds the observables it makes, with their updates and
watchers. The chat makes one, `app`, in module code.

<!-- region chat/realm.ts#app -->

A screen disposes its realm when it closes.

<!-- region chat/realms.ts#dispose -->

## Rules

- There is no default realm: every call that makes an observable or opens an
  update takes the realm first, so a request or a test with its own realm
  shares no update, watcher, or error.
- A realm's `read` and `write` take only what that realm made: another
  realm's observable throws `pinna/foreign-realm`.
- `onError` receives the errors no caller can catch, from a watch's effect,
  an autorun, or a hook, because the write that caused them has landed. It
  defaults to the host's `reportError`.
- Dispose a realm when its screen, request, or program ends, from an event
  handler or a teardown: inside an update or a watcher, `Realm.dispose`
  throws `pinna/dispose-not-at-rest`.

## Answers

| Call | Answers |
| --- | --- |
| `Realm.make({ onError?, name? })` | A realm. `name` labels it in `Source.inspect` and in errors, and is never compared. |
| `Realm.status(realm)` | `"open"`, `"disposing"` while `Realm.dispose` runs, or `"disposed"`. |
| `Realm.dispose(realm)` | `void`; also `realm[Symbol.dispose]()`, and a second call does nothing. Ends every autorun, row listener, open stage, and hook; after it, reads give the last values and an update or a new observer throws `pinna/realm-disposed`. |

## With Effect

`Realm.scoped(options?)` makes a realm and disposes it when its scope closes:
see [Programs](../effect/programs.md).

## See also

- [Start](../start/index.md): the app's realm, boxes, and a computed value.
- [Reacting](./reacting.md): where reads are tracked, and `Realm.untracked`.
- [Lifecycles](./lifecycles.md): what disposal ends, and a realm in React.
- [Testing](../guides/testing.md): `testRealm`, one realm per test.
- [Error messages](../reference/errors.md): every error named here.
