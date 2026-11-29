# Core concepts

<!-- Generated in the Pinna repository (github.com/frondruntime/pinna) by scripts/skills/build.ts; a change goes there, not in this file. -->
From docs/public/start/concepts.md.

Sections: Built for agents, Principles, Building blocks, Writes, A counter, When to pick it, Maturity, Packages, See also.

Pinna is glitch-free reactive state for applications: granular reads,
granular updates, cached derived values, and lifecycles driven by
observation. It draws hard edges around them: one way to declare a model,
one way to write, and errors instead of silent misuse. Pinna is not Pinia,
Vue's store; it shares no API with it.

`@frondruntime/pinna` and `@frondruntime/pinna-react` import nothing from
Effect. Effect Schema support is a separate, opt-in package,
`@frondruntime/pinna-effect`, for an application already on Effect; an
application without Effect never installs it.

## Built for agents

Pinna is built for code an agent writes and a person reviews, not for the
fewest keystrokes. Every read is a `read($x)` call, every write sits inside
`Realm.update`, and nothing is tracked implicitly, so Pinna code is longer
than the MobX code for the same state. That is the trade: a mistake becomes
a type error or an error that names the call and where it belongs, which an
agent reads and fixes, instead of a value that silently stops updating.
`node_modules/@frondruntime/pinna/AGENTS.md` ships the rules with the
package, and the [agent skills](https://pinna.frondruntime.dev/docs/start#agent-skills) carry them one task
at a time.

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

[Design principles](https://pinna.frondruntime.dev/docs/start/principles.md) gives the mechanism behind each, and
what each costs.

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

A box is written only inside `Realm.update`, which runs its recipe
atomically and hands out `read` and `write`.

```tsx
import { Realm } from "@frondruntime/pinna";

const increment = () => {
  Realm.update(realm, (read, write) => {
    write($count, read($count) + 1);
  });
};
```

- The recipe runs atomically: watchers see its end state once, after it ends.
- A recipe that throws is undone: every box it wrote gets its old value back.
  A `write.changed` on an atom is the exception; its watchers still run.
- A `Box.schema` or `Model.boxField` checks the value against its schema, and
  a value the schema rejects throws and undoes the update the same way.

## A counter

A realm, a box, and a computed value, made in module code:

```tsx
import { Realm } from "@frondruntime/pinna";

const realm = Realm.make();
```

```tsx
import { Box, Computed } from "@frondruntime/pinna";

const $count = Box.make(realm, 0, { name: "count" });
const $double = Computed.make(realm, (read) => read($count) * 2, { name: "double" });
```

A component reads with `useValue` and rerenders when the value changes. It
needs no provider: the value carries its realm.

```tsx
import { useValue } from "@frondruntime/pinna-react";

function CounterButton() {
  const double = useValue($double);
  return (
    <button type="button" onClick={increment}>
      {double}
    </button>
  );
}
```

## When to pick it

Pinna fits state an application models and derives: domain models, forms,
lists loaded from a server, prices streamed into rows, sorted and totaled
views over them, and the charts drawn from them. `apps/desk`, a trading desk
on Pinna, streams quotes into a blotter seeded with 1,000 trades, and
`apps/rn-bench` keeps 10,000 rows on Hermes and ticks 50 of them at a time.

- **Large tables fit.** A write to one row reruns the readers of that row,
  and a view moves that row's key instead of sorting or summing every row.
- **Per-frame work fits.** A chart or canvas draws from its own
  `requestAnimationFrame` loop: a watch sets a flag, and the loop reads
  through `Realm.untracked` when the flag is set, so it draws at most once a
  frame. Trusted data written that often takes a plain `Box.make` or
  `Model`, which checks nothing.
- **A simulation fits with its per-entity state in plain arrays.** The step
  function mutates the positions of particles or physics bodies in place,
  and one `Realm.update` a frame writes what the UI shows: boxes hold what is
  shown, not each body.

What it costs, measured:

- **Adding or removing rows in a large collection.** Each added or removed
  key copies the collection's key order: about 15 µs at 1,000 rows and
  120 µs at 10,000 on Hermes. In `apps/rn-bench` at 10,000 rows, 100 inserts
  took 14 ms against MobX's 2.7 (2026-11-16, before the 0.2 core, not
  re-measured since). Many new rows go in through one `write.replaceAll`,
  which copies once. A workload of single-row inserts and removes into tens
  of thousands of rows pays this until appending without copying lands
  ([performance.md](https://github.com/frondruntime/pinna/blob/main/docs/performance.md), "Plan, in order", item 5).
- **The schema path.** A `Box.schema` or `Model.boxField` checks every write.
  Over seven runs the schema path took 3.3 to 7.5× the plain path's time to
  build 10,000 rows, 7.2 to 12.4× to decode, and 2.5 to 3.8× on toggleAll.
  Data that needs no check goes in a plain box.
- **Explicit reads.** More code per read and write, by design: see
  [Built for agents](concepts.md#built-for-agents).

## Maturity

Pinna is before 1.0. Any release before 1.0 may change the API, and none
promises compatibility with the one before; a migration ships as a codemod.
One application builds on it so far. Its performance budget, the public layer
within 2× of alien-signals' time on Hermes and the graph core within 1.6×,
is set for 1.0, and make and dispose sits just over it today (2.1×).

## Packages

| Package | For |
| --- | --- |
| `@frondruntime/pinna` | Boxes, computed values, atoms, keyed collections, models, updates, and watchers. A box checks nothing. No Effect. |
| `@frondruntime/pinna-effect` | Every name of `pinna`, plus boxes and collections that check each write against an Effect schema (`Box.schema`, `Model.Schema`), models decoded from the wire (`Model.decode`), and Effect programs that react to state. `effect` is a peer dependency. |
| `@frondruntime/pinna-react` | `useValue`, `useValues`, `useSelect`, `useRealm`, and `RealmProvider`: hooks that rerender a component when what it read changes. |
| `@frondruntime/pinna-core` | The graph the other packages build on, with no runtime dependencies. For code that builds on the graph itself. |

The install command for each package manager is on [Start](https://pinna.frondruntime.dev/docs/start#install).

## See also

- [Start](https://pinna.frondruntime.dev/docs/start/index.md): install, the example step by step, and plain or schema boxes.
- [Design principles](https://pinna.frondruntime.dev/docs/start/principles.md): the mechanism and the cost of each principle.
- [Coming from MobX](https://pinna.frondruntime.dev/docs/start/mobx.md): the Pinna call for each MobX one.
