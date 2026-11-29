/// <reference types="bun" />
// Backs the claims docs/public/effect/programs.md makes about the samples in `programs.ts`.
import { expect, test } from "bun:test";
import { Program, Realm, Source } from "@frondruntime/pinna-effect";
import { Effect, Stream } from "effect";
import { TestClock } from "effect/testing";
import { $query, $results, onlineLabel, searchAsTyped } from "./programs.ts";
import { app } from "./realm.ts";

test("a watch runs for each change; a newer query interrupts the running effect", async () => {
  await Effect.gen(function* () {
    yield* searchAsTyped;
    Realm.update(app, (_read, write) => write($query, "hel"));
    yield* TestClock.adjust("100 millis");
    Realm.update(app, (_read, write) => write($query, "again"));
    yield* TestClock.adjust("200 millis");
  }).pipe(Effect.scoped, Effect.provide(TestClock.layer()), Effect.runPromise);
  expect(Source.peek($results)).toEqual(["m2 hello again"]);
});

test("fromStream: initial before the first element, the latest while observed, initial again after", async () => {
  await Effect.gen(function* () {
    const $label = yield* onlineLabel;
    expect(Source.peek($label)).toBe("");
    const release = Source.observe($label);
    yield* Program.changes($label).pipe(
      Stream.filter((label) => label !== ""),
      Stream.runHead,
    );
    expect(Source.peek($label)).toBe("12 online");
    release();
    expect(Source.peek($label)).toBe("");
  }).pipe(Effect.scoped, Effect.runPromise);
});
