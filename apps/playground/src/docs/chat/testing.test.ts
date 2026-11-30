/// <reference types="bun" />
// Backs and prints docs/public/guides/testing.md: a test realm per test, record, retainedKeys,
// and held; also its claims about a refused send. The Effect tests are `testingEffect.test.ts`.
import { expect, test } from "bun:test";
import { Box, Collection, Computed, Realm, Source, Stage } from "@frondruntime/sorus";
import { held, record, retainedKeys, testRealm } from "@frondruntime/sorus/testing";
import type { Message } from "./messages.ts";
import { Chat } from "./model.ts";

const hello: Message = { id: "m1", roomId: "general", author: "me", text: "hi", sentAt: 1 };
const refused = () => Promise.reject(new Error("the server refused the message"));

// The state under test: the chat's model, made per realm, with the socket's
// state, $canSend, the messages, and a send held in a stage.
class ChatUnderTest extends Chat {
  readonly $connection = Box.make<"connecting" | "open" | "closed">(this.realm, "open", {
    name: "connection",
  });
  readonly $canSend = Computed.make(
    this.realm,
    (read) => read(this.$hasText) && read(this.$connection) === "open",
    { name: "canSend" },
  );
  readonly $messages = Collection.make(this.realm, {
    keyOf: (message: Message) => message.id,
    name: "messages",
  });

  async send(message: Message, post: (message: Message) => Promise<void>): Promise<void> {
    const stage = Stage.make(this.realm, { name: "send" });
    try {
      Stage.update(stage, (_read, write) => {
        write.upsert(this.$messages, message, { at: "end" });
        write(this.$composer, { text: "", replyTo: null });
      });
      await post(message);
      Stage.apply(stage);
    } finally {
      Stage.drop(stage);
    }
  }
}

// #region realm
test("typing text lets a message be sent", () => {
  // A realm per test: nothing one test made is seen by the next. Its dispose,
  // when the test ends, throws if anything the test started is still running.
  using realm = testRealm();
  const chat = new ChatUnderTest(realm);

  chat.type("hi");

  expect(Realm.untracked(realm, (read) => read(chat.$canSend))).toBe(true);
});

test("typing twice in one update records one change", () => {
  using realm = testRealm();
  const chat = new ChatUnderTest(realm);
  // Declared after the realm, so it stops before the realm checks.
  using canSend = record(realm, (read) => read(chat.$canSend));

  Realm.update(realm, () => {
    chat.type("h");
    chat.type("hi");
  });
  chat.type("hi again");

  // "hi again" leaves $canSend true: no change, nothing recorded.
  expect(canSend.values).toEqual([true]);
});
// #endregion

test("a send the server refuses leaves nothing", async () => {
  using realm = testRealm();
  const chat = new ChatUnderTest(realm);
  chat.type("hi");

  await expect(chat.send(hello, refused)).rejects.toThrow("the server refused the message");

  // The stage is dropped: no message, and the composer keeps its text.
  expect(Realm.untracked(realm, (read) => read(chat.$messages.keys))).toEqual([]);
  expect(Realm.untracked(realm, (read) => read(chat.$composer).text)).toBe("hi");
});

// #region retained
test("a refetch lets go of the messages it drops", () => {
  using realm = testRealm();
  const chat = new ChatUnderTest(realm);
  Realm.update(realm, (_read, write) => {
    write.replaceAll(chat.$messages, [hello, { ...hello, id: "m2" }, { ...hello, id: "m3" }]);
  });
  // A reader of a row makes a box and a computed value for its key.
  using _ = held(Source.observe(chat.$messages.row("m3")));

  Realm.update(realm, (_read, write) => {
    write.replaceAll(chat.$messages, [hello]);
  });

  // "m3" is gone with its box and computed value, though still observed.
  expect(retainedKeys(chat.$messages)).toEqual(new Set(["m1"]));
});
// #endregion

test("every watch and listener a test starts stops with it", () => {
  using realm = testRealm();
  const chat = new ChatUnderTest(realm);
  const sent: Array<string> = [];
  // Each stop function is held in `using`, so it runs even when an
  // assertion below fails, and the realm's dispose finds nothing running.
  using _autorun = held(Realm.autorun(realm, (read) => void read(chat.$canSend)));
  using _rows = held(
    Collection.onRowChange(chat.$messages, (change) => {
      sent.push(String(change.key));
    }),
  );

  Realm.update(realm, (_read, write) => write.upsert(chat.$messages, hello));

  expect(sent).toEqual(["m1"]);
});

test("a watch left running makes the test realm's dispose throw, naming it, and stops it", () => {
  const realm = testRealm();
  const chat = new ChatUnderTest(realm);
  Realm.watch(
    realm,
    (read) => read(chat.$canSend),
    () => undefined,
    { name: "canSendWatch" },
  );
  expect(() => realm[Symbol.dispose]()).toThrow("canSendWatch");
});
