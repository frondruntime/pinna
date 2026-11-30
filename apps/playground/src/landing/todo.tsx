// The site's landing page prints the region of this file (apps/site/src/pages/index.astro), so
// `bun run typecheck` compiles what the page shows. The hero draws the same todos as a frond
// (apps/site/src/components/FrondGraph.astro): keep their titles and the toggled ones in step.
// It uses boxes and functions, without Effect and without a model class, as the graph does; the
// Effect section prints models on Effect Schema (`effect.ts`).
import { Box, Computed, Realm } from "@frondruntime/sorus";
import { useValue } from "@frondruntime/sorus-react";
import { memo } from "react";
import { ListItem } from "./ui.tsx";

// #region todo
const realm = Realm.make(); // the stem: every value below lives in it

function makeTodo(id: string, title: string) {
  const $done = Box.make(realm, false); // a box: the square
  // A computed value, the diamond: `read` subscribes, so it recomputes only after $done changes.
  const $label = Computed.make(realm, (read) => (read($done) ? `✓ ${title}` : title));
  return { id, $done, $label };
}
type Todo = ReturnType<typeof makeTodo>;

// A box changes only inside Realm.update; a write anywhere else throws.
const toggle = (todo: Todo) =>
  Realm.update(realm, (read, write) => write(todo.$done, !read(todo.$done)));

// A row reads its own $label, so a toggle re-renders one <Row> of six.
const Row = memo(({ todo }: { readonly todo: Todo }) => (
  <ListItem onPress={() => toggle(todo)}>{useValue(todo.$label)}</ListItem>
));
// #endregion

const titles = [
  "Write the docs",
  "Ship the site",
  "Measure Hermes",
  "Run conformance",
  "Check the tarballs",
  "Bench on Node",
];
const todos = titles.map((title, index) => makeTodo(String(index + 1), title));
// The lit branches of the graph: every second todo is done.
for (const todo of todos.filter((_, index) => index % 2 === 1)) {
  toggle(todo);
}

export { makeTodo, Row, realm, type Todo, todos, toggle };
