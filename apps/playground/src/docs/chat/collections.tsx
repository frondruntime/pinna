// The chat's messages by key (docs/public/state/collections.md).
import { Box, Collection, Realm } from "@frondruntime/sorus";
import { useValue } from "@frondruntime/sorus-react";
import { memo } from "react";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";

// #region use
// A message from the socket replaces the one under its id, or comes last.
const receiveMessage = (message: Message) => {
  Realm.update(app, (_read, write) => {
    write.upsert($messages, message, { at: "end" });
  });
};

// A refetch makes these the rows. A message that `equals` finds unchanged is
// kept: what read its row does not rerun.
const receiveHistory = (messages: ReadonlyArray<Message>) => {
  Realm.update(app, (_read, write) => {
    write.replaceAll($messages, messages);
  });
};

// Rerenders when a message is added, removed, or moved; never for a message's
// own change.
function MessageList() {
  const ids = useValue($messages.keys);
  return (
    <ul>
      {ids.map((id) => (
        <MessageRow key={id} id={id} />
      ))}
    </ul>
  );
}

// Rerenders when the message under its id changes.
const MessageRow = memo(function MessageRow({ id }: { readonly id: string }) {
  const message = useValue($messages.row(id));
  return message === undefined ? null : (
    <li>
      {message.author}: {message.text}
    </li>
  );
});

// How many messages the user sent, kept a row at a time. It rolls back with
// the write that changed the row, and first hears each row held, as added.
const $sentByMe = Box.make(app, 0, { name: "sentByMe" });

const stopSentByMe = Collection.onRowChange($messages, (change, read, write) => {
  const mine = (message: Message | undefined) => (message?.author === "me" ? 1 : 0);
  const added = mine(change.after) - mine(change.before);
  if (added !== 0) write($sentByMe, read($sentByMe) + added);
});

// #endregion

export { $sentByMe, MessageList, receiveHistory, receiveMessage, stopSentByMe };
