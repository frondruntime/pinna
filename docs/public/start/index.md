---
title: Start
description: Read when starting with Pinna. Install it, make a realm, boxes, and a computed value for a chat's composer, write in an update, show the value in React, and install the agent skills.
---

## Install

Each package has the same name under every package manager.

```bash
bun add @frondruntime/pinna
# or npm install, pnpm add, yarn add
```

`@frondruntime/pinna-react` adds React hooks, with React 19 or later as a peer
dependency. `@frondruntime/pinna-effect` adds Effect Schema, with `effect` 4.1
or a later 4.x as a peer dependency; `pinna` and `pinna-react` never import
it, so an application without Effect never installs it.

```bash
bun add @frondruntime/pinna @frondruntime/pinna-react
bun add @frondruntime/pinna @frondruntime/pinna-effect effect
```

The `skills` command line (<https://skills.sh>) installs the agent skills
into a project. `pinna-overview` loads first and names the skill for each
task. `node_modules/@frondruntime/pinna/AGENTS.md` holds the same rules at the
installed version and wins where the two differ.

```bash
npx skills add frondruntime/pinna
```

## Example

The samples on these pages build one chat: rooms, messages that stream in
over a socket, a composer, and a message that shows as pending until the
server takes it. Its boxes hold the open room, the composer's fields, and the
socket's state.

<!-- region chat/state.ts#boxes -->

An update writes the boxes; the throw undoes the first write.

<!-- region chat/state.ts#update -->

## Rules

- Name an observable with a leading `$`. Everything else is plain data, so a
  read of an observable is visible in the code.
- Read and write through the place that hands them out: `read` and `write`
  are not methods of an observable, so a misplaced one throws where it is made.
- Pass the realm to a call that makes something or opens an update, and the
  observable to a call about one: there is no default realm to fall back on.
- Import from `@frondruntime/pinna` and `@frondruntime/pinna-react` for
  Effect-free code, and from `@frondruntime/pinna-effect`, which re-exports
  every call of `pinna`, where a schema checks writes.

## Answers

| Call | Answers |
| --- | --- |
| `Realm.make()` | The realm that holds every observable it makes: [Realms](../state/realms.md). |
| `Box.make(realm, initial)` | One value, written only in an update: [Boxes and computed](../state/boxes.md). |
| `Computed.make(realm, (read) => ...)` | A cached value derived from what the function reads: [Boxes and computed](../state/boxes.md). |
| `Realm.update(realm, (read, write) => ...)` | Runs the recipe atomically: [Updates](../state/updates.md). |
| `useValue($x)` | The value of `$x`, rerendering when it changes: [Hooks](../react/hooks.md). |

## See also

- [Why Pinna](./why.md): the principles, their costs, and the packages.
- [Coming from MobX](./mobx.md): the Pinna call for each MobX one.
- [Realms](../state/realms.md): where state lives and when it ends.
- [Boxes and computed](../state/boxes.md): boxes, computed values, atoms, models.
- [Schema-checked boxes](../effect/boxes.md): the same calls on Effect Schema.
