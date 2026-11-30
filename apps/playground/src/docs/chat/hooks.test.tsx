/// <reference types="bun" />
// Backs the claims docs/public/react/hooks.md makes about the samples in `hooks.tsx`.
// It renders, so this file runs under a DOM.
import { afterEach, expect, test } from "bun:test";
import { Realm } from "@frondruntime/sorus";
import { act, Profiler, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ChatRoot } from "./components.tsx";
import { ReplyMark } from "./hooks.tsx";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

let root: Root | undefined;
let container: HTMLElement | undefined;

const mount = (element: ReactNode) => {
  container = document.createElement("div");
  document.body.append(container);
  const created = createRoot(container);
  root = created;
  act(() => created.render(element));
  return container;
};

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
});

// Counts the commits of what it wraps.
const counted = (id: string, children: ReactNode, onCommit: () => void) => (
  <Profiler id={id} onRender={onCommit}>
    {children}
  </Profiler>
);

test("useSelect rerenders when its result changes, not when the composer's text does", () => {
  let renders = 0;
  // The realm is shared by every test file in the run: start from an empty composer.
  Realm.update(app, (_read, write) => write($composer, { text: "", replyTo: null }));
  const shown = mount(
    <ChatRoot>
      {counted("mark", <ReplyMark id="m1" />, () => {
        renders += 1;
      })}
    </ChatRoot>,
  );
  expect(renders).toBe(1);
  act(() =>
    Realm.update(app, (_read, write) => write($composer, { text: "typed", replyTo: null })),
  );
  expect(renders).toBe(1);
  act(() =>
    Realm.update(app, (_read, write) => write($composer, { text: "typed", replyTo: "m1" })),
  );
  expect(shown.textContent).toBe("↩");
  expect(renders).toBe(2);
  act(() => Realm.update(app, (_read, write) => write($composer, { text: "", replyTo: null })));
  expect(shown.textContent).toBe("");
  expect(renders).toBe(3);
});
