// The chat's composer and messages as boxes that check a schema
// (docs/public/effect/boxes.md).
import { Box, Collection, Model, Realm } from "@frondruntime/pinna-effect";
import { Schema } from "effect";
import { app } from "./realm.ts";

// #region box
const Composer = Schema.Struct({
  text: Schema.String.check(Schema.isMaxLength(2000)),
  replyTo: Schema.NullOr(Schema.String),
});

const $composer = Box.schema(app, Composer, { text: "", replyTo: null }, { name: "composer" });
const $mentions = Box.schema(app, Schema.Array(Schema.String), [], { name: "mentions" });
// #endregion

// #region collection
const MessageData = Schema.Struct({
  id: Schema.String,
  roomId: Schema.String,
  author: Schema.String,
  text: Schema.String.check(Schema.isMaxLength(2000)),
  sentAt: Schema.Number,
});

// Each row is checked as it lands: an upsert of a message over 2,000
// characters throws and undoes its update.
const $messages = Collection.schema(app, MessageData, {
  keyOf: (message) => message.id,
  name: "messages",
});

const receive = (json: unknown) => {
  // decode checks the wire data; upsert checks the row again as it lands.
  const message = Model.decode(app, MessageData)(json);
  Realm.update(app, (_read, write) => {
    write.upsert($messages, message, { at: "end" });
  });
};

// #endregion

export { $composer, $mentions, $messages, MessageData, receive };
