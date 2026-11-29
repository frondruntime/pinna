/// <reference types="bun" />
// Backs the claims docs/public/state/boxes.md makes about the samples in `boxes.ts`.
import { expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/pinna";
import { held } from "@frondruntime/pinna/testing";
import { $replyTo, lastMessageIn } from "./boxes.ts";
import { $messages } from "./messages.ts";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

test("a computed value that throws keeps the error until a source changes", () => {
  Realm.update(app, (read, write) => write($composer, { ...read($composer), replyTo: "m1" }));
  expect(() => Source.peek($replyTo)).toThrow("no message m1 to reply to");
  expect(() => Source.peek($replyTo)).toThrow("no message m1 to reply to");
  Realm.update(app, (_read, write) =>
    write.upsert($messages, { id: "m1", roomId: "general", author: "ana", text: "hi", sentAt: 1 }),
  );
  expect(Source.peek($replyTo)).toBe("m1");
  Realm.update(app, (read, write) => {
    write($composer, { ...read($composer), replyTo: null });
    write.remove($messages, "m1");
  });
});

test("Computed.fn shares one computed value per argument while observed", () => {
  const $general = lastMessageIn("general");
  using _ = held(Source.observe($general));
  expect(lastMessageIn("general")).toBe($general);
  expect(lastMessageIn("random")).not.toBe($general);
});
