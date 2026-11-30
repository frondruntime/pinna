// The chat's messages, rows by key (docs/public/state/collections.md, docs/public/state/boxes.md).
import { Collection } from "@frondruntime/sorus";
import { app } from "./realm.ts";

// #region collection
interface Message {
  readonly id: string;
  readonly roomId: string;
  readonly author: string;
  readonly text: string;
  readonly sentAt: number;
}

const $messages = Collection.make(app, {
  keyOf: (message: Message) => message.id,
  // A refetch builds new objects; a message with the same text is kept.
  equals: (previous, next) => previous.text === next.text,
  name: "messages",
});

// #endregion

export { $messages, type Message };
