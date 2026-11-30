# @frondruntime/sorus-core

Sorus's reactive graph, with no runtime dependencies: cells, derived values,
atoms, watchers, and reactions.
`@frondruntime/sorus` builds its boxes on it, and `@frondruntime/sorus-react`
its hooks. An application imports `@frondruntime/sorus`; this package is for
code that builds on the graph itself.

Sorus is glitch-free reactive state for applications. Its overview, principles,
and building blocks are in the [`@frondruntime/sorus` README](https://www.npmjs.com/package/@frondruntime/sorus).

Sorus is before 1.0: any version may change the API.

## Install

| Package manager | Command |
| --- | --- |
| Bun | `bun add @frondruntime/sorus-core` |
| npm | `npm install @frondruntime/sorus-core` |
| pnpm | `pnpm add @frondruntime/sorus-core` |
| Yarn | `yarn add @frondruntime/sorus-core` |

## Example

```ts
import { Graph, readCell, readDerived, writeCell } from "@frondruntime/sorus-core";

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

<https://sorus.frondruntime.dev/docs/start>
