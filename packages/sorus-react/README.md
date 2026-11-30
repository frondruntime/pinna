# @frondruntime/sorus-react

React hooks for Sorus. A component reads observables through `useValue`,
`useValues`, or `useSelect`, and rerenders when what it read changes. There
is no `observer` wrapper, and the hooks work with the React Compiler.

Sorus is glitch-free reactive state for applications. Its overview, principles,
and building blocks are in the [`@frondruntime/sorus` README](https://www.npmjs.com/package/@frondruntime/sorus).

Sorus is before 1.0: any version may change the API.

## Install

| Package manager | Command |
| --- | --- |
| Bun | `bun add @frondruntime/sorus @frondruntime/sorus-react` |
| npm | `npm install @frondruntime/sorus @frondruntime/sorus-react` |
| pnpm | `pnpm add @frondruntime/sorus @frondruntime/sorus-react` |
| Yarn | `yarn add @frondruntime/sorus @frondruntime/sorus-react` |

React 19 or later is a peer dependency.

## Example

```tsx
import { Box, Computed, Realm } from "@frondruntime/sorus";
import { useValue } from "@frondruntime/sorus-react";

const realm = Realm.make();
const $count = Box.make(realm, 0, { name: "count" });
const $double = Computed.make(realm, (read) => read($count) * 2, { name: "double" });

const increment = () => {
  Realm.update(realm, (read, write) => {
    write($count, read($count) + 1);
  });
};

function CounterButton() {
  const double = useValue($double);
  return (
    <button type="button" onClick={increment}>
      {double}
    </button>
  );
}
```

## Exports

| Export | Does |
| --- | --- |
| `useValue($x)` | The value of one observable. Needs no provider. |
| `useValues([$a, $b])` | The values of several, as a typed array that keeps its identity until one changes. Needs no provider. |
| `useSelect((read) => ...)` | The result of view logic over observables, in the realm of the nearest `RealmProvider`. |
| `RealmProvider`, `useRealm` | Give the components below a realm, and read it. |

## Documentation

<https://sorus.frondruntime.dev/docs/react/hooks>
