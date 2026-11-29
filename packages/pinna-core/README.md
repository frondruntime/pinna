# @frondruntime/pinna-core

Pinna's reactive graph, with no runtime dependencies: cells, derived values,
atoms, watchers, and reactions.
`@frondruntime/pinna` builds its boxes on it, and `@frondruntime/pinna-react`
its hooks. An application imports `@frondruntime/pinna`; this package is for
code that builds on the graph itself.

Pinna is glitch-free reactive state for applications. Its overview, principles,
and building blocks are in the [`@frondruntime/pinna` README](https://www.npmjs.com/package/@frondruntime/pinna).

Pinna is before 1.0: any version may change the API.

## Install

| Package manager | Command |
| --- | --- |
| Bun | `bun add @frondruntime/pinna-core` |
| npm | `npm install @frondruntime/pinna-core` |
| pnpm | `pnpm add @frondruntime/pinna-core` |
| Yarn | `yarn add @frondruntime/pinna-core` |

## Example

```ts
import { Graph, readCell, readDerived, writeCell } from "@frondruntime/pinna-core";

const graph = new Graph();
const $count = graph.cell(1);
const $double = graph.derived(() => readCell($count) * 2);
const seen: Array<number> = [];
const stop = graph.watch(
  () => readDerived($double),
  (value) => {
    seen.push(value);
  },
);

writeCell($count, 2); // seen is [4]
stop();
```

## Exports

| Kind | Exports |
| --- | --- |
| Classes | `Graph`, `Reaction` |
| Reads and writes | `readCell`, `readDerived`, `readAtom`, `peekCell`, `peekDerived`, `writeCell`, `restoreCell`, `touchSource` |
| Memory | `forgetValue` |
| Inspection | `dependenciesOf`, `observerCount`, `lastReason`, `hasRun`, `isAtom`, `isDerived` |
| Errors | `reportUncaught` |
| Types | `AtomNode`, `CellNode`, `DerivedNode`, `Source`, `Equals` |

## Documentation

<https://pinna.frondruntime.dev/docs/start>
