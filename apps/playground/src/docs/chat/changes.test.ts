/// <reference types="bun" />
// Backs the claims docs/public/state/changes.md makes about the samples in `changes.ts`.
import { expect, test } from "bun:test";
import { Realm, Source, type UpdateRecord, View } from "@frondruntime/sorus";
import { held } from "@frondruntime/sorus/testing";
import { activity, receiveCorrected, redoTyping, type, undoTyping } from "./changes.ts";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

const message = (id: string): Message => ({
  id,
  roomId: "general",
  author: "ana",
  text: "helo",
  sentAt: 1,
});

const records = () => {
  const seen: Array<UpdateRecord> = [];
  const stop = Realm.onUpdate(app, (record) => {
    seen.push(record);
  });
  return { seen, stop };
};

test("a record is net and names its update; a view and the collection's own boxes are in none", () => {
  const { seen, stop } = records();
  // An observed view updates in the same update, and is in no record.
  const $sorted = View.ordered($messages, {
    compare: () => (left, right) => left.sentAt - right.sentAt,
  });
  using _sorted = held(Source.observe($sorted.keys));
  activity.length = 0;
  receiveCorrected(message("c1"), "hello");
  expect(activity).toEqual(["receive: added c1"]);
  const [record] = seen;
  expect(record?.boxes).toEqual([]);
  expect(record?.collections.map((change) => change.collection)).toEqual([$messages]);
  expect(record?.collections[0]?.rows[0]?.after).toEqual({ ...message("c1"), text: "hello" });
  Realm.update(app, (_read, write) => write.remove($messages, "c1"));
  expect(activity).toEqual(["receive: added c1", "update: removed c1"]);
  stop();
  View.dispose($sorted);
});

test("typing undoes and redoes, and an edit a later update moved past is not applied", () => {
  Realm.update(app, (_read, write) => write($composer, { text: "", replyTo: null }));
  type("h");
  type("hi");
  expect(undoTyping()).toBe(true);
  expect(Source.peek($composer).text).toBe("h");
  expect(redoTyping()).toBe(true);
  expect(Source.peek($composer).text).toBe("hi");
  expect(redoTyping()).toBe(false);
  Realm.update(app, (_read, write) => write($composer, { text: "", replyTo: null }));
  expect(undoTyping()).toBe(false);
  expect(Source.peek($composer).text).toBe("");
  expect(undoTyping()).toBe(false);
});
