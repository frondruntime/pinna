---
title: Saving state
description: Read when state outlives a reload. Save a computed projection of what to keep, restore before the watch starts, write one save per burst, and save state a visible stage shows from the records of Realm.onUpdate.
---

## Example

The chat keeps `$settings` ([Snapshots](../state/snapshots.md)) in
`localStorage` across reloads. The storage is passed in, so a test hands the
saver one that keeps saves in memory or refuses them. Disposing the saver stops
its watch and writes a save still queued.

<!-- region chat/saving.ts#model -->

`$saved` reads `$settings` alone, so a write to the hovered room neither
recomputes it nor runs the watch.

## Rules

- Save a `Computed.make` that builds the stored text, not the boxes one by
  one: the watch runs only when it changes.
- Restore before starting the watch, taking each field only when valid and keeping the
  default for the rest; otherwise the restore queues a save of what it loaded.
  Set the last saved text from it.
- Queue the save with `queueMicrotask`, read the text when it runs, and skip it
  when it equals the last text written. A watch runs once per outermost update,
  so a burst saves once; one ending where it began saves nothing.
- Catch a storage error in `flush` and write it to a box: a microtask has no
  caller to receive a throw. The last saved text stays, so the next change saves again.
- Save state a visible stage writes from the records of `Realm.onUpdate`, never
  from a watch: a tracked read returns the shown guess, a record the confirmed
  value. Run the storage write after the update, not in its recipe
  ([Updates](../state/updates.md)).

## With Effect

`readSaved` decodes stored text through a schema, and each field recovers from a
refusal with `Schema.catchDecoding`, so one bad field keeps its default and the
others restore. `$settings` stays a plain box: only the restore needs the check.

<!-- region chat/savingEffect.ts#restore -->

## See also

- [Snapshots](../state/snapshots.md): `$settings`, and a shape read as plain data.
- [Stages](../state/stages.md): a visible stage, shown and confirmed values.
- [Change stream](../state/changes.md): `Realm.onUpdate` and its records.
- [Reacting](../state/reacting.md): `Realm.watch` and `Realm.untracked`.
- [Testing](./testing.md): `testRealm`, and the dispose that checks for a running watch.
