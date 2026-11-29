---
title: Hooks
description: Read when showing the chat in React. Pick a hook, rerender less under memo, read in an event handler, keep a component's own state in a box, and defer a slow render after a write.
---

## Example

The send button reads `$canSend` with `useValue`. Under `memo`, it rerenders
only when that value changes. `ChatRoot` gives the components under it the
chat's realm.

<!-- region chat/components.tsx#component -->

`useSelect` runs view logic over observables: the mark beside a message
rerenders when that message becomes, or stops being, the one replied to, and
not on a keystroke.

<!-- region chat/hooks.tsx#useSelect -->

## Rules

- There is no `observer` wrapper: the hooks read through React's
  `useSyncExternalStore`, so they work with the React Compiler as they are.
- To rerender less, read in a small component under `memo`, and pass it
  values that are the same on every render: an observable, a key, or data
  made once. An array, object, or function built in the render defeats `memo`.
- In an event handler, read inside `Realm.untracked` and write through a
  function that calls `Realm.update`, such as `send`.
- A component's own state is a box made once in the provider's realm:
  `const realm = useRealm()`, then `useState(() => Box.make(realm, ...))`.
- A slow render after a write reads `useDeferredValue(useValue($x))`. A
  `startTransition` around the write changes nothing: React renders a change
  of an outside store as a blocking update.

## Answers

| Call | Answers |
| --- | --- |
| `useValue($x)` | The value of `$x`. Needs no provider. |
| `useValues([$a, $b])` | The values as a typed array, which keeps its identity until one changes. Needs no provider; observables of two realms throw. |
| `useSelect((read) => ...)` | The function's result, rerendering when it changes under `Object.is`. Throws without a provider. An inline arrow runs it and a layout effect on every render; `useValue` of a computed value does neither. |
| `<RealmProvider realm={realm}>` | Gives the components under it a realm. |
| `useRealm()` | The nearest provider's realm. Throws without a provider. |

## With Effect

A model from `pinna-effect` is read with the same hooks
([Classes](../effect/classes.md)).

## See also

- [Start](../start/index.md): the chat's composer from box to button.
- [Collections](../state/collections.md): a list that rerenders one row.
- [Lifecycles](../state/lifecycles.md): what an observer holds, and a realm in a React effect.
- [Classes](../effect/classes.md): the models a component reads on Effect.
- [Testing](../guides/testing.md): a realm per test.
