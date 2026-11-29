/// <reference types="bun" />
// Backs the claims docs/public/state/collections.md makes about the samples in
// `collections.tsx`. It renders, so this file runs under a DOM.
import { afterEach, expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/pinna";
import { act, Profiler } from "react";
import { createRoot, type Root } from "react-dom/client";
import { $sentByMe, MessageList, receiveHistory, receiveMessage } from "./collections.tsx";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";

let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
});

const message = (id: string, author: string, text = "hi"): Message => ({
  id,
  roomId: "general",
  author,
  text,
  sentAt: 1,
});

test("the count of my messages follows each write and rolls back with it", () => {
  const before = Source.peek($sentByMe);
  receiveMessage(message("mine-1", "me"));
  expect(Source.peek($sentByMe)).toBe(before + 1);
  expect(() =>
    Realm.update(app, (_read, write) => {
      write.upsert($messages, message("mine-2", "me"));
      throw new Error("undone");
    }),
  ).toThrow("undone");
  expect(Source.peek($sentByMe)).toBe(before + 1);
  Realm.update(app, (_read, write) => write.remove($messages, "mine-1"));
  expect(Source.peek($sentByMe)).toBe(before);
});

test("the list reruns for a key change; a refetch keeps a row that equals finds unchanged", () => {
  receiveHistory([message("a", "ana"), message("b", "bo")]);
  let renders = 0;
  container = document.createElement("div");
  document.body.append(container);
  const created = createRoot(container);
  root = created;
  act(() =>
    created.render(
      <Profiler id="list" onRender={() => renders++}>
        <MessageList />
      </Profiler>,
    ),
  );
  renders = 0;
  const held = Source.peek($messages.row("a"));
  // New objects, same text: no row reruns, and the held row is kept.
  act(() => receiveHistory([message("a", "ana"), message("b", "bo")]));
  expect(Source.peek($messages.row("a"))).toBe(held);
  expect(renders).toBe(0);
  act(() => receiveHistory([message("a", "ana"), message("b", "bo"), message("c", "cy")]));
  expect(container.querySelectorAll("li").length).toBe(3);
  expect(Source.peek($messages.keys)).toEqual(["a", "b", "c"]);
  act(() => receiveHistory([]));
});
