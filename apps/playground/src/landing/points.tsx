// The site's landing page prints the region of this file (apps/site/src/pages/index.astro), so
// `bun run typecheck` compiles what the page shows. The React part of the building blocks prints it.
import { Box } from "@frondruntime/sorus";
import { RealmProvider, useValue } from "@frondruntime/sorus-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { realm, type Todo, todos, toggle } from "./todo.tsx";

// The todos and their realm come from the hero's sample (todo.tsx).
const $todos = Box.make<ReadonlyArray<Todo>>(realm, todos);

// #region react
// Plain components, no wrapper: a hook reads, and React Compiler memoizes the rest.
function TodoRow({ todo }: { readonly todo: Todo }) {
  const label = useValue(todo.$label);
  // A write is a function, called from a handler like any other.
  return (
    <li>
      <button type="button" onClick={() => toggle(todo)}>
        {label}
      </button>
    </li>
  );
}

function TodoList({ $todos }: { readonly $todos: Box<ReadonlyArray<Todo>> }) {
  const todos = useValue($todos);
  return (
    <ul>
      {todos.map((todo) => (
        <TodoRow key={todo.id} todo={todo} />
      ))}
    </ul>
  );
}

// The provider hands down a realm: a server request or a test creates its own.
function mount(container: HTMLElement) {
  createRoot(container).render(
    <StrictMode>
      <RealmProvider realm={realm}>
        <TodoList $todos={$todos} />
      </RealmProvider>
    </StrictMode>,
  );
}

// #endregion

export { $todos, mount, TodoList };
