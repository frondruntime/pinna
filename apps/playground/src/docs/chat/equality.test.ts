/// <reference types="bun" />
// Backs the claims docs/public/effect/equality.md makes about the samples in `equality.ts`.
import { expect, test } from "bun:test";
import { Model, Source } from "@frondruntime/sorus-effect";
import { Equal, HashSet, Schema } from "effect";
import { $rooms, $unread, receiveRooms, receiveUnread } from "./equality.ts";
import { app } from "./realm.ts";
import { Room } from "./snapshotsEffect.ts";

test("two decodes of a model with a box are not equal; with plain fields only, they are, under Effect too", () => {
  const room = { id: "general", name: "General", topic: "hi" };
  const sameRoom = Schema.toEquivalence(Room);
  expect(sameRoom(Model.decode(app, Room)(room), Model.decode(app, Room)(room))).toBe(false);
  class Tag extends Model.Schema<Tag>("Tag")({ name: Schema.String }) {}
  const one = Model.decode(app, Tag)({ name: "news" });
  const two = Model.decode(app, Tag)({ name: "news" });
  expect(Schema.toEquivalence(Tag)(one, two)).toBe(true);
  expect(Equal.equals(one, two)).toBe(true);
  expect(HashSet.has(HashSet.make(one), two)).toBe(true);
});

test("a refetched Room under a held id is merged: the held room stays, its $topic takes the topic", () => {
  receiveRooms([{ id: "general", name: "General", topic: "hi" }]);
  const [held] = Source.peek($rooms);
  receiveRooms([{ id: "general", name: "General", topic: "news" }]);
  expect(Source.peek($rooms)[0]).toBe(held);
  expect(held && Source.peek(held.$topic)).toBe("news");
  receiveRooms([{ id: "general", name: "Lobby", topic: "news" }]);
  expect(Source.peek($rooms)[0]).not.toBe(held);
});

test("a class's own Equal decides the merge", () => {
  receiveUnread([{ roomId: "general", countedAt: 1, count: 1 }]);
  const [held] = Source.peek($unread);
  // A new countedAt: the default merge, by every plain field, would replace the instance.
  receiveUnread([{ roomId: "general", countedAt: 2, count: 4 }]);
  expect(Source.peek($unread)[0]).toBe(held);
  expect(held && Source.peek(held.$count)).toBe(4);
});
