/// <reference types="bun" />
// Backs the claims docs/public/state/updates.md makes about the samples in `updates.ts`.
import { expect, test } from "bun:test";
import { Computed, Realm, Source } from "@frondruntime/sorus";
import { $messages } from "./messages.ts";
import { app } from "./realm.ts";
import { $composer, $roomId, openRoom } from "./state.ts";
import { $typing, replyTo, send, startTyping } from "./updates.ts";

test("one update writes the message and clears the composer", () => {
  Realm.update(app, (_read, write) => write($composer, { text: "hello", replyTo: null }));
  const seen: Array<[number, string]> = [];
  const stop = Realm.watch(
    app,
    (read) => [read($messages.keys).length, read($composer).text] as const,
    ([count, text]) => {
      seen.push([count, text]);
    },
  );
  const before = Source.peek($messages.keys).length;
  send("sent-1", 1);
  stop();
  expect(seen).toEqual([[before + 1, ""]]);
  expect(Source.peek($messages.row("sent-1"))?.text).toBe("hello");
  Realm.update(app, (_read, write) => write.remove($messages, "sent-1"));
});

test("a draft of an array is written back once", () => {
  startTyping("ana");
  expect(Source.peek($typing)).toEqual(["ana"]);
});

test("an assigned object is copied on its first write through a draft", () => {
  const composer = { text: "> hi\n", replyTo: "m9" };
  Realm.update(app, (_read, write) => {
    write($composer, composer);
    write.modify($composer, (draft) => {
      draft.text += "thanks";
    });
  });
  expect(composer.text).toBe("> hi\n");
  expect(Source.peek($composer).text).toBe("> hi\nthanks");
  Realm.update(app, (_read, write) => write($composer, { text: "", replyTo: null }));
});

test("a nested update joins the outer one, and a throw undoes both", () => {
  const joined: Array<string> = [];
  const stop = Realm.watch(
    app,
    (read) => read($roomId),
    (roomId) => {
      joined.push(roomId);
    },
  );
  const open = (roomId: string, messageId: string) =>
    Realm.update(app, () => {
      openRoom(roomId);
      if (messageId === "") throw new Error("a reply names a message");
      replyTo(messageId);
    });
  open("random", "m1");
  expect(joined).toEqual(["random"]);
  expect(Source.peek($composer).replyTo).toBe("m1");
  expect(() => open("support", "")).toThrow("a reply names a message");
  expect(Source.peek($roomId)).toBe("random");
  expect(joined).toEqual(["random"]);
  stop();
  Realm.update(app, (_read, write) => {
    write($roomId, "general");
    write($composer, { text: "", replyTo: null });
  });
});

test("an update in a computed value throws, and so does an async recipe", () => {
  const $writes = Computed.make(app, () => {
    Realm.update(app, () => undefined);
    return 0;
  });
  expect(() => Source.peek($writes)).toThrow(
    expect.objectContaining({ code: "sorus/update-in-derivation" }),
  );
  expect(() =>
    // @ts-expect-error a recipe returns undefined, not a promise
    Realm.update(app, async () => undefined),
  ).toThrow();
});

test("a request sent inside the recipe goes out although the update is undone", () => {
  const sent: Array<string> = [];
  const before = Source.peek($roomId);
  expect(() =>
    Realm.update(app, (_read, write) => {
      write($roomId, "random");
      sent.push("random");
      throw new Error("refused");
    }),
  ).toThrow("refused");
  expect(Source.peek($roomId)).toBe(before);
  expect(sent).toEqual(["random"]);
});
