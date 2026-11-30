---
title: Coming from MobX
description: Read when moving an app from MobX. The chat's composer as a MobX store and as a Sorus model, the Sorus call for each MobX one, and the habits that do not carry over.
---

## Example

The chat's composer in MobX: an observable class, a getter, two actions, a
reaction, and an `observer` component.

<!-- region chat/mobx.tsx#mobx -->

In Sorus the same composer is the `Chat` model: the fields that change are
boxes named with `$`, the getter is a computed value, and each action calls
`Realm.update`.

<!-- region chat/model.ts#chat -->

## Rules

- Read through `read` and write through `write`, never by property access or
  assignment: `store.hasText` becomes `read(chat.$hasText)` or
  `useValue(chat.$hasText)`, an assignment `write.modify(chat.$composer, ...)`
  in a `Realm.update`. A read is tracked only through a `read` it is handed.
- A box holds plain data and belongs to one realm: there are no deep proxies
  (a keyed list is a [collection](../state/collections.md)) and no global state,
  so two realms share no batch, tracking, or watcher.
- `Realm.watch` runs for changes only. Where MobX passes `fireImmediately: true`,
  pass `{ immediate: true }`.
- `flow` has no counterpart: `await` outside, then one `Realm.update` per step,
  checking an `AbortController` before each write ([Live data](../guides/live-data.md)).

## Answers

| MobX | Sorus |
| --- | --- |
| `observable.box` | `Box.make(realm, initial)` |
| `makeAutoObservable`, `makeObservable`, `@observable` | `class X extends Model.Class` with `$` fields; with Effect, `Model.boxField(schema)` in a `Model.Schema` |
| `observable` arrays and objects | a `Box.make` of plain data, written whole or through `write.modify` |
| `ObservableMap` | `Collection.make(realm, { keyOf })`, or a box of an array written through `Collection.reconcile`; with Effect, a `Model.collectionField` |
| `computed`, a getter | `Computed.make(realm, (read) => ...)` |
| `computedFn` (mobx-utils) | `Computed.fn` |
| `action`, `runInAction` | `Realm.update(realm, (read, write) => ...)` |
| `flow` | an `async` function that awaits outside and opens one `Realm.update` per step |
| `reaction(select, effect)` | `Realm.watch(realm, (read) => ..., effect)` |
| `autorun` | `Realm.autorun(realm, (read) => ...)` |
| `when`, a `reaction` with `delay` | a `Realm.watch`; with Effect, `Program.changes($x)` |
| `untracked` | `Realm.untracked(realm, (read) => ...)` |
| `onBecomeObserved`, `onBecomeUnobserved` | `Source.onObserved($x, start)` ([Lifecycles](../state/lifecycles.md)) |
| `computed({ keepAlive: true })` | `Source.observe($x)`, released when done |
| `createAtom` | `Atom.make(realm)` |
| `fromPromise` (mobx-utils) | `Computed.fromPromise(realm, (signal) => fetch(url, { signal }), initial)` ([Async state](../guides/async-state.md)) |
| `fromStream`, `fromResource` (mobx-utils) | `Program.fromStream` from `sorus-effect` |
| `trace`, `getDependencyTree` | `Source.inspect($x)` |
| `onReactionError` | `Realm.make({ onError })` |
| `observer(Component)` | nothing: `useValue($x)` for each value the component shows |
| `useLocalObservable` | `useState(() => Box.make(realm, ...))`, with the realm from `useRealm()` |
| `toJS` | nothing: a box holds plain data |

## With Effect

An application on Effect Schema writes the store as a `Model.Schema` with
`Model.boxField` fields, so every write is checked: see
[Classes](../effect/classes.md).

## See also

- [Start](./index.md): a realm, boxes, and a computed value.
- [Boxes and computed](../state/boxes.md): the `Chat` model and its fields.
- [Updates](../state/updates.md): atomic updates, where `action` maps.
- [Classes](../effect/classes.md): `Model.Schema`, `Model.boxField`, and `Model.decode`.
- [Live data](../guides/live-data.md): a WebSocket feed and a fetch that refetches, with and without Effect, where MobX would use `flow`.
