/// <reference types="bun" />
// Backs the claims docs/public/effect/classes.md makes about the samples in `classes.ts`.
import { expect, test } from "bun:test";
import { held } from "@frondruntime/pinna/testing";
import { Computed, Model, Realm, Source } from "@frondruntime/pinna-effect";
import { Schema } from "effect";
import {
  applyEdit,
  draft,
  hello,
  loaded,
  Message,
  Notice,
  notice,
  preview,
  wire,
} from "./classes.ts";
import { app } from "./realm.ts";

const wireOf = (text: string) => ({ id: "m1", roomId: "general", author: "ada", text, sentAt: 1 });

test("decode makes an instance in the realm; a method writes its box; the computed follows", () => {
  expect(hello.realm).toBe(app);
  expect(preview).toBe("ada: hello");
  expect(() => Model.decode(app, Message)({ ...wireOf("hi"), sentAt: "now" })).toThrow(
    expect.objectContaining({ _tag: "DecodeError" }),
  );
});

test("encoding gives the wire fields alone, each $ field's current value under its wire key", () => {
  expect(wire).toEqual(wireOf("hello"));
  expect(Object.keys(Schema.encodeSync(Notice)(notice))).toEqual(["text", "sentAt"]);
});

test("encoding reads each $ field as read does: a computed that encodes recomputes", () => {
  const copy = Message.make({ ...wireOf("on my way"), id: "m4", realm: app });
  const $wire = Computed.make(app, () => Schema.encodeSync(Message)(copy));
  using _ = held(Source.observe($wire));
  Realm.update(app, (_read, write) => write(copy.$text, "almost there"));
  expect(Source.peek($wire).text).toBe("almost there");
});

test("make takes each $ field's value under its wire key and checks it, also under disableChecks", () => {
  expect(Source.peek(draft.$text)).toBe("on my way");
  const values = { id: "m3", roomId: "general", author: "me", sentAt: 3, realm: app };
  expect(() =>
    // @ts-expect-error make takes "text", never a box under "$text".
    Message.make({ ...values, text: "x", $text: draft.$text }),
  ).toThrow('pinna: Message.make takes the value of $text under "text", never a box under "$text"');
  expect(() =>
    Message.make({ ...values, text: "x".repeat(2001) }, { disableChecks: true }),
  ).toThrow();
});

test("restore writes the $ field in place, and a plain field that differs throws", () => {
  applyEdit(wireOf("hello again"));
  expect(Source.peek(hello.$text)).toBe("hello again");
  expect(() => applyEdit({ ...wireOf("x"), author: "grace" })).toThrow(
    expect.objectContaining({ code: "pinna/restore-plain-field" }),
  );
  applyEdit(wireOf("hello"));
});

test("a context field holds the caller's value, in a decode and in an Effect program", () => {
  expect(Source.peek(notice.$line)).toBe("00:00 Maintenance at noon");
  expect(Source.peek(loaded.$line)).toBe("00:00 Maintenance at noon");
});

test("the sealed statics throw and name what to call instead", () => {
  // @ts-expect-error extend does not compile on a Model.Schema.
  expect(() => Message.extend({})).toThrow(
    "pinna: Message.extend is not supported; declare another Model.Schema with every field it needs",
  );
});
