# @frondruntime/pinna

Pinna is glitch-free reactive state for applications: granular reads,
granular updates, cached derived values, and lifecycles driven by
observation. It draws hard edges around them: one way to declare a model,
one way to write, and errors instead of silent misuse. Pinna is not Pinia,
Vue's store; it shares no API with it.

This package holds boxes, computed values, atoms, keyed collections, models,
atomic updates, and watchers. A box checks nothing, and the package imports
nothing from Effect. For boxes that check an Effect Schema, use
`@frondruntime/pinna-effect`; for React, `@frondruntime/pinna-react`.

Pinna is before 1.0: any version may change the API. One application builds
on it so far.

## Install

| Package manager | Command |
| --- | --- |
| Bun | `bun add @frondruntime/pinna` |
| npm | `npm install @frondruntime/pinna` |
| pnpm | `pnpm add @frondruntime/pinna` |
| Yarn | `yarn add @frondruntime/pinna` |

## Example

```ts
import { Box, Computed, Realm } from "@frondruntime/pinna";

const realm = Realm.make();
const $count = Box.make(realm, 0, { name: "count" });
const $double = Computed.make(realm, (read) => read($count) * 2, { name: "double" });

Realm.update(realm, (read, write) => {
  write($count, read($count) + 1);
});

const double = Realm.untracked(realm, (read) => read($double)); // 2
```

## Built for agents

Pinna is built for code an agent writes and a person reviews, not for the
fewest keystrokes. Every read is a `read($x)` call, every write sits inside
`Realm.update`, and nothing is tracked implicitly, so Pinna code is longer
than the MobX code for the same state. That is the trade: a mistake becomes
a type error or an error that names the call and where it belongs, which an
agent reads and fixes, instead of a value that silently stops updating.
`packages/pinna/AGENTS.md` ships the rules with the package, and the agent
skills carry them one task at a time.

## Principles

1. **Glitch-free by construction.** A write pushes marks; a read pulls and
   validates. A derived value checks its sources' versions, in read order,
   before it recomputes, and watchers run after the write settles, so no
   reader sees a half-applied update.
2. **Reads are explicit.** What can change is an observable: a box, a
   computed value, an atom, or a collection, named with a leading `$`.
   Everything else is plain data. Every place that reads (a computed value, a
   watch's select, an autorun, `useSelect`, an update, `Realm.untracked`)
   hands its function a `read`, and `read($x)` returns the value and
   subscribes that place. There is no `read` outside a place.
3. **Writes are bounded.** A box changes only inside `Realm.update`, through
   the `write` it hands out. A `write` kept past its update throws.
4. **Misuse is loud.** A write outside `Realm.update`, or an update started
   in a computed value, a watch's select, or a selector, throws and says
   where to write instead.
5. **Observation is a lifecycle.** A source is live while something observes
   it. `Source.onObserved` is the one hook for starting and stopping work.
6. **The graph imports nothing.** `@frondruntime/pinna-core` has no runtime
   dependencies.

## Building blocks

| Concept | Made with | What it is |
| --- | --- | --- |
| Realm | `Realm.make()` | Holds every observable it makes, with its updates, tracking, watchers, and errors. There is no default realm. |
| Box | `Box.make(realm, initial)` | One value, written only inside `Realm.update`. A write equal to the current value under `Object.is` notifies nobody. |
| Computed value | `Computed.make(realm, (read) => ...)` | A cached value derived from what its function reads; it recomputes only after a source it read changes. |
| Atom | `Atom.make(realm)` | A change signal for state kept outside Pinna. It holds no value: `read($atom)` returns `undefined` and subscribes, and `write.changed($atom)` reruns what observed it. |
| Collection | `Collection.make(realm, { keyOf })` | Rows by key. `$items.keys` and `$items.rows` are computed values of the keys, and of every row, in order. |
| Model | `class Counter extends Model.Class` | A class whose fields are made against `this.realm` and whose methods write through `Realm.update`; `new Counter(realm)` makes one. |
| View | `View.ordered($items, { compare })`, `View.grouped`, `View.totals` | A sorted and filtered order, the keys of each group, or a count and total per group over a collection, kept a row at a time: a write to one row moves that row's key. |
| Stage | `Stage.make(realm)` | Holds the writes of asynchronous work: `Stage.apply` lands them in one update, `Stage.drop` discards them. A stage made with `{ visible: true }` shows its writes at once, for an optimistic write. |
| Schema model | `Model.Schema`, from `@frondruntime/pinna-effect` | An Effect `Schema.Class` whose `$` fields are boxes that check every write (`Model.boxField`) or collections that check each row (`Model.collectionField`). `Model.decode(realm, schema)(input)` makes one from wire data. |

A call that makes an observable, opens an update, or starts a watcher takes
the realm first; a call about one observable, such as `useValue` or
`Source.inspect`, takes the observable.

## Writes

- The recipe runs atomically: watchers see its end state once, after it ends.
- A recipe that throws is undone: every box it wrote gets its old value back.
  A `write.changed` on an atom is the exception; its watchers still run.
- A `Box.schema` or `Model.boxField` checks the value against its schema, and
  a value the schema rejects throws and undoes the update the same way.

## Exports

| Entry | Exports |
| --- | --- |
| `@frondruntime/pinna` | `Realm.make`, `Box.make`, `Computed.make`, `Computed.fn`, `Atom.make`, `Collection.make`, `Realm.update`, `Realm.untracked`, `Realm.watch`, `Realm.autorun`, `Source.observe`, `Source.onObserved`, `Collection.onRowChange`, `Realm.isTracking`, `Source.inspect`, `Collection.reconcile`, `Model`; the types `Atom`, `Box`, `Collection`, `CollectionOptions`, `Computed`, `Draft`, `Equals`, `Inspection`, `ValueOptions`, `Read`, `Realm`, `RealmOptions`, `ReconcileOptions`, `RowChange`, `RowListener`, `UpsertOptions`, `Write` |
| `@frondruntime/pinna/testing` | `testRealm`, `record`, `held`, `retainedKeys` |
| `@frondruntime/pinna/internal` | What `pinna-effect` and `pinna-react` build on; not for applications |

`AGENTS.md`, shipped in this package, holds the rules for agents that write
applications on Pinna.

## Documentation

<https://pinna.frondruntime.dev/docs/start>
