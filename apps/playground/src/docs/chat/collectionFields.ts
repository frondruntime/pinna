// A room's messages as a collection field of the chat's Message
// (docs/public/effect/collections.md).
import { Box, Collection, Computed, Model, Realm } from "@frondruntime/sorus-effect";
import { Schema } from "effect";
import { Message } from "./classes.ts";
import { app } from "./realm.ts";

// #region collection
class Thread extends Model.Schema<Thread>("Thread")({
  roomId: Schema.String,
  $messages: Model.collectionField(Message, { keyOf: (message) => message.id }),
}) {
  // Reads each message's $text: an edit to one reruns this.
  readonly $mentionsMe = Computed.make(
    this.realm,
    (read) =>
      read(this.$messages.rows).filter((message) => read(message.$text).includes("@me")).length,
    { name: "Thread.mentionsMe" },
  );

  add(message: Message): void {
    Realm.update(this.realm, (_read, write) => {
      write.upsert(this.$messages, message, { at: "end" });
    });
  }

  remove(id: string): void {
    Realm.update(this.realm, (_read, write) => {
      write.remove(this.$messages, id);
    });
  }
}

// On the wire, a collection is a plain array.
const thread = Model.decode(
  app,
  Thread,
)({
  roomId: "general",
  messages: [
    { id: "t1", roomId: "general", author: "ada", text: "hi @me", sentAt: 1 },
    { id: "t2", roomId: "general", author: "grace", text: "hello", sentAt: 2 },
  ],
});

const mentions = Realm.untracked(app, (read) => read(thread.$mentionsMe)); // 1
// #endregion

// #region reconcile
const Typist = Schema.Struct({ userId: Schema.String, since: Schema.Number });
const sameTypist = Schema.toEquivalence(Typist);
const $typing = Box.schema(app, Schema.Array(Typist), [], { name: "typing" });
const typistOf = Computed.fn(app, (read, userId: string) =>
  read($typing).find((typist) => typist.userId === userId),
);

const receiveTyping = (json: unknown) => {
  const next = Model.decode(app, Schema.Array(Typist))(json);
  Realm.update(app, (read, write) => {
    // An unchanged typist keeps its previous object, so typistOf for it
    // returns the same value and its readers do not rerun.
    write(
      $typing,
      Collection.reconcile(read($typing), next, {
        keyOf: (typist) => typist.userId,
        equals: sameTypist,
      }),
    );
  });
};

// #endregion

export { $typing, mentions, receiveTyping, Thread, thread, typistOf };
