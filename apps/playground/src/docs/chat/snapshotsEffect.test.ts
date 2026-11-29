/// <reference types="bun" />
// Backs the claims docs/public/state/snapshots.md, "With Effect", makes about `snapshotsEffect.ts`.
import { expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/pinna-effect";
import { app } from "./realm.ts";
import { directory, hydrate } from "./snapshotsEffect.ts";

const general = { id: "general", name: "General", topic: "anything" };

test("a model's snapshot is its wire keys", () => {
  const data = Realm.untracked(app, (read) => read.snapshot({ directory }));
  expect(data).toEqual({ directory: { server: "main", rooms: [] } });
});

test("hydrate keeps a held room the same instance and writes its box", () => {
  hydrate({ server: "main", rooms: [general] });
  const room = Source.peek(directory.$rooms.row("general"));
  hydrate({ server: "main", rooms: [{ ...general, topic: "news" }] });
  expect(Source.peek(directory.$rooms.row("general"))).toBe(room);
  expect(room === undefined ? undefined : Source.peek(room.$topic)).toBe("news");
});

test("a changed plain field throws, and refused input writes nothing", () => {
  expect(() => hydrate({ server: "other", rooms: [] })).toThrow(
    expect.objectContaining({ code: "pinna/restore-plain-field" }),
  );
  expect(() => hydrate({ server: "main", rooms: [{ id: 1 }] })).toThrow();
  expect(Source.peek(directory.$rooms.keys)).toEqual(["general"]);
});
