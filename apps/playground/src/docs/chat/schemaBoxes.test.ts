/// <reference types="bun" />
// Backs the claims docs/public/effect/boxes.md makes about the samples in `schemaBoxes.ts`.
import { expect, test } from "bun:test";
import { held, record } from "@frondruntime/pinna/testing";
import { Box, Computed, Realm, Source } from "@frondruntime/pinna-effect";
import { Schema } from "effect";
import { app } from "./realm.ts";
import { $composer, $mentions, $messages, receive } from "./schemaBoxes.ts";

const reset = () =>
  Realm.update(app, (_read, write) => {
    write($composer, { text: "", replyTo: null });
    write($mentions, []);
  });

test("a write equal under the schema's equivalence notifies nobody", () => {
  reset();
  using changes = record(app, (read) => read($mentions));
  for (let i = 0; i < 2; i++) {
    Realm.update(app, (_read, write) => write($mentions, ["ada"]));
  }
  expect(changes.values).toEqual([["ada"]]);
  reset();
});

test("a text over the limit throws ValueRejectedError and undoes the update's other writes", () => {
  reset();
  expect(() =>
    Realm.update(app, (read, write) => {
      write($mentions, ["ada"]);
      write($composer, { ...read($composer), text: "x".repeat(2001) });
    }),
  ).toThrow(expect.objectContaining({ _tag: "ValueRejectedError" }));
  expect(Source.peek($mentions)).toEqual([]);
  expect(Source.peek($composer).text).toBe("");
});

test("a Collection.schema row the schema rejects throws and lands nothing", () => {
  const message = { id: "s1", roomId: "general", author: "ada", text: "hi", sentAt: 1 };
  receive(message);
  expect(Source.peek($messages.keys)).toContain("s1");
  expect(() =>
    Realm.update(app, (_read, write) =>
      write.upsert($messages, { ...message, id: "s2", text: "x".repeat(2001) }),
    ),
  ).toThrow(expect.objectContaining({ _tag: "ValueRejectedError" }));
  expect(Source.peek($messages.keys)).not.toContain("s2");
  expect(() => receive({ ...message, id: "s3", sentAt: "now" })).toThrow(
    expect.objectContaining({ _tag: "DecodeError" }),
  );
  Realm.update(app, (_read, write) => write.remove($messages, "s1"));
});

test("a check runs on each write of a new value, never on a read or a recompute", () => {
  let checks = 0;
  const counted = Schema.Number.check(
    Schema.makeFilter(() => {
      checks += 1;
      return true;
    }),
  );
  const own = Realm.make();
  const $count = Box.schema(own, counted, 0);
  const $double = Computed.make(own, (read) => read($count) * 2);
  using _ = held(Source.observe($double));
  const afterInitial = checks;
  Realm.untracked(own, (read) => [read($count), read($double)]);
  expect(checks).toBe(afterInitial);
  Realm.update(own, (_read, write) => write($count, 1));
  expect(checks).toBe(afterInitial + 1);
  Realm.update(own, (_read, write) => write($count, 1));
  expect(checks).toBe(afterInitial + 1);
});

test("a box of a plain Schema.Array checks only the elements a write put there", () => {
  let checks = 0;
  const counted = Schema.String.check(
    Schema.makeFilter(() => {
      checks += 1;
      return true;
    }),
  );
  const own = Realm.make();
  const $names = Box.schema(own, Schema.Array(counted), ["a", "b", "c"]);
  const before = checks;
  Realm.update(own, (_read, write) =>
    write.modify($names, (names) => {
      names.push("d");
    }),
  );
  expect(checks).toBe(before + 1);
});

test("Box.make checks nothing; Box.schema checks initial", () => {
  const $any = Box.make(app, "ten" as unknown as number);
  expect(Source.peek($any) as unknown).toBe("ten");
  expect(() => Box.schema(app, Schema.Number, "ten" as unknown as number)).toThrow(
    expect.objectContaining({ _tag: "ValueRejectedError" }),
  );
});

test("one schema value of both times checks them together", () => {
  const Mute = Schema.Struct({ from: Schema.Number, until: Schema.Number }).check(
    Schema.makeFilter((mute) => mute.from < mute.until || "A mute ends after it starts"),
  );
  const $mute = Box.schema(app, Mute, { from: 1, until: 2 });
  expect(() => Realm.update(app, (_read, write) => write($mute, { from: 3, until: 2 }))).toThrow(
    expect.objectContaining({ _tag: "ValueRejectedError" }),
  );
  expect(Source.peek($mute)).toEqual({ from: 1, until: 2 });
});
