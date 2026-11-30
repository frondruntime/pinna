---
title: Change stream
description: Read when tools need every write as data. Listen to each landed update's record with Realm.onUpdate, and build undo and replay with write.revert and write.replay.
---

## Example

`Realm.onUpdate` hands a listener one record per landed update: each box,
collection, and atom the update changed, with values before and after. The
chat's activity log reads the rows of `$messages` each record holds.

<!-- region chat/changes.ts#listen -->

The composer's undo reverts the last named edit with `write.revert`, and its
redo replays it.

<!-- region chat/changes.ts#undo -->

## Rules

- A record is net, one per outermost update: a box written three times
  is one entry, a nested update joins its outer record, and an update that
  throws or changes nothing makes none. Undo and persistence need the net change.
- A record holds confirmed values only. A visible stage makes none until
  `Stage.apply` lands it, and the record's `stages` names the stage.
- A listener runs after the update's watchers, outside any update. A listener
  that updates on every record loops; a listener's error goes to `onError`.
- `write.revert` and `write.replay` take only a record `Realm.onUpdate` handed
  out, and only while the state is as the record left it; anything else throws
  `sorus/record-not-applicable` before a write. Revert newest first, replay oldest first.
- A record names boxes and collections by identity, so it lives for one
  session; a consumer that persists maps them to paths itself. A view and a
  collection's own boxes are in no record.

## Answers

| Call | Answers |
| --- | --- |
| `Realm.onUpdate(realm, (record) => ...)` | Adds a listener and returns its stop, which does nothing the second time. Throws in a computed value, a watch's select, a stage recipe, and once the realm is disposing. |
| `UpdateRecord` | `{ name, stages, boxes, collections, atoms }`. `collections` holds each collection's `rows` (`key`, `before`, `after`) and, when it moved, `keys`. |
| `write.revert(record)` | Writes each `before` back, as a write inside `Realm.update` or a stage recipe. A throw puts back every write it made. |
| `write.replay(record)` | The same, writing each `after`. |

## See also

- [Updates](./updates.md): `Realm.update`, its `name`, and nested updates.
- [Stages](./stages.md): what a visible stage shows before it lands.
- [Collections](./collections.md): `Collection.onRowChange`, the row change.
- [Programs](../effect/programs.md): `Program.updates`, the stream of records.
- [Error messages](../reference/errors.md#change-stream): what a restore throws.
