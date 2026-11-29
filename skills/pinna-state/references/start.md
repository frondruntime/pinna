# Start

<!-- Generated in the Pinna repository (github.com/frondruntime/pinna) by scripts/skills/build.ts; a change goes there, not in this file. -->
From docs/public/start/index.md.

Sections: Install, Example, Rules, Answers, See also.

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

```ts
import { Box } from "@frondruntime/pinna";
import { app } from "./realm.ts";

interface Composer {
  readonly text: string;
  readonly replyTo: string | null;
}

const $roomId = Box.make(app, "general", { name: "roomId" });
const $composer = Box.make<Composer>(app, { text: "", replyTo: null }, { name: "composer" });
const $connection = Box.make<"connecting" | "open" | "closed">(app, "connecting", {
  name: "connection",
});
```

An update writes the boxes; the throw undoes the first write.

```ts
import { Realm } from "@frondruntime/pinna";
import { app } from "./realm.ts";

const typeText = (text: string) => {
  Realm.update(app, (read, write) => {
    write($composer, { ...read($composer), text });
  });
};

const openRoom = (roomId: string) => {
  Realm.update(app, (_read, write) => {
    write($composer, { text: "", replyTo: null });
    // Throwing undoes the write above: the composer keeps its text.
    if (roomId === "") throw new Error("a room id is not blank");
    write($roomId, roomId);
  });
};
```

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
| `Realm.make()` | The realm that holds every observable it makes: [Realms](realms.md). |
| `Box.make(realm, initial)` | One value, written only in an update: [Boxes and computed](boxes.md). |
| `Computed.make(realm, (read) => ...)` | A cached value derived from what the function reads: [Boxes and computed](boxes.md). |
| `Realm.update(realm, (read, write) => ...)` | Runs the recipe atomically: [Updates](updates.md). |
| `useValue($x)` | The value of `$x`, rerendering when it changes: [Hooks](https://pinna.frondruntime.dev/docs/react/hooks.md). |

## See also

- [Why Pinna](https://pinna.frondruntime.dev/docs/start/why.md): the principles, their costs, and the packages.
- [Coming from MobX](https://pinna.frondruntime.dev/docs/start/mobx.md): the Pinna call for each MobX one.
- [Realms](realms.md): where state lives and when it ends.
- [Boxes and computed](boxes.md): boxes, computed values, atoms, models.
- [Schema-checked boxes](https://pinna.frondruntime.dev/docs/effect/boxes.md): the same calls on Effect Schema.
