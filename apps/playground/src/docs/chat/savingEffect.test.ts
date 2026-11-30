/// <reference types="bun" />
// Backs the claims docs/public/guides/saving.md, "With Effect", makes about `savingEffect.ts`.
import { expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/sorus";
import { app } from "./realm.ts";
import { readSaved, restoreSaved } from "./savingEffect.ts";
import { $settings } from "./snapshots.ts";

test("a valid save restores every field", () => {
  expect(readSaved(JSON.stringify({ theme: "dark", notifications: false }))).toEqual({
    theme: "dark",
    notifications: false,
  });
});

test("a field the schema refuses is left out, and the rest restore", () => {
  expect(readSaved(JSON.stringify({ theme: "dark", notifications: "yes" }))).toEqual({
    theme: "dark",
  });
  expect(readSaved(JSON.stringify({ theme: "blue", notifications: true }))).toEqual({
    notifications: true,
  });
});

test("a missing field is left out", () => {
  expect(readSaved(JSON.stringify({ theme: "light" }))).toEqual({ theme: "light" });
});

test("text that does not parse restores no field", () => {
  expect(readSaved("{not json")).toEqual({});
  expect(readSaved(JSON.stringify(["dark"]))).toEqual({});
});

test("restoreSaved writes the fields the save holds and keeps the rest", () => {
  restoreSaved(JSON.stringify({ theme: "dark", notifications: "yes" }));
  expect(Source.peek($settings)).toEqual({ notifications: true, theme: "dark" });
  Realm.update(app, (_read, write) => write($settings, { notifications: true, theme: "light" }));
});
