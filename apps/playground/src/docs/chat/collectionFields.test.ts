/// <reference types="bun" />
// Backs the claims docs/public/effect/collections.md makes about the samples in `collectionFields.ts`.
import { expect, test } from "bun:test";
import { held, record } from "@frondruntime/pinna/testing";
import { Collection, Model, Realm, Source } from "@frondruntime/pinna-effect";
import { Schema } from "effect";
import { Message } from "./classes.ts";
import { $typing, mentions, receiveTyping, Thread, thread, typistOf } from "./collectionFields.ts";
import { app } from "./realm.ts";

const refetchThread = (json: unknown) => {
  const messages = Model.decode(app, Schema.Array(Message))(json);
  Realm.update(app, (_read, write) => {
    write.replaceAll(thread.$messages, messages);
  });
};

const t1 = { id: "t1", roomId: "general", author: "ada", text: "hi @me", sentAt: 1 };
const t2 = { id: "t2", roomId: "general", author: "grace", text: "hello", sentAt: 2 };

test("decode reads a plain array into rows by key; a computed reads each row's box", () => {
  expect(mentions).toBe(1);
  expect(Source.peek(thread.$messages.keys)).toEqual(["t1", "t2"]);
});

test("a refetch keeps each held message and sets its box; only a changed text's readers rerun", () => {
  const first = Source.peek(thread.$messages.row("t1"));
  using rowChanges = record(app, (read) => read.row(thread.$messages, "t1"));
  using mentionChanges = record(app, (read) => read(thread.$mentionsMe));
  refetchThread([t1, { ...t2, text: "hello @me" }]);
  expect(Source.peek(thread.$messages.row("t1"))).toBe(first);
  expect(rowChanges.values).toEqual([]);
  expect(mentionChanges.values).toEqual([2]);
  refetchThread([t1, t2]);
});

test("a row the schema rejects rolls back the update; a repeated key fails the decode and replaceAll", () => {
  expect(() =>
    Realm.update(app, (_read, write) =>
      write.upsert(thread.$messages, { ...t1, id: "t3", text: 5 } as never),
    ),
  ).toThrow();
  expect(Source.peek(thread.$messages.keys)).toEqual(["t1", "t2"]);
  expect(() => Model.decode(app, Thread)({ roomId: "random", messages: [t1, t1] })).toThrow(
    "pinna: the collection key t1 appears twice",
  );
  expect(() => refetchThread([t1, t1])).toThrow("pinna: the collection key t1 appears twice");
  expect(Source.peek(thread.$messages.keys)).toEqual(["t1", "t2"]);
});

test("reconcile with the item equivalence keeps the unchanged items' objects", () => {
  receiveTyping([
    { userId: "ada", since: 1 },
    { userId: "grace", since: 2 },
  ]);
  const $ada = typistOf("ada");
  using _ = held(Source.observe($ada));
  const ada = Source.peek($ada);
  receiveTyping([
    { userId: "ada", since: 1 },
    { userId: "grace", since: 3 },
  ]);
  expect(Source.peek($ada)).toBe(ada);
  expect(() =>
    Collection.reconcile(
      Source.peek($typing),
      [
        { userId: "ada", since: 1 },
        { userId: "ada", since: 4 },
      ],
      { keyOf: (typist) => typist.userId },
    ),
  ).toThrow("pinna: reconcile: the key ada appears twice");
});
