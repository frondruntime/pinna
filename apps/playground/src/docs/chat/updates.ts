// Writing the chat's state (docs/public/state/updates.md).
import { Box, Realm } from "@frondruntime/sorus";
import { $messages } from "./messages.ts";
import { app } from "./realm.ts";
import { $composer, $roomId } from "./state.ts";

// #region send
// One update writes the sent message and clears the composer: no watcher sees
// one without the other. The id and the time are made by the caller.
const send = (id: string, sentAt: number) => {
  Realm.update(app, (read, write) => {
    const { text } = read($composer);
    write.upsert(
      $messages,
      { id, roomId: read($roomId), author: "me", text, sentAt },
      { at: "end" },
    );
    write($composer, { text: "", replyTo: null });
  });
};
// #endregion

// #region modify
const $typing = Box.make<Array<string>>(app, [], { name: "typing" });

const replyTo = (messageId: string) => {
  Realm.update(app, (_read, write) => {
    write.modify($composer, (draft) => {
      draft.replyTo = messageId;
    });
  });
};

const startTyping = (author: string) => {
  Realm.update(app, (_read, write) => {
    write.modify($typing, (authors) => {
      authors.push(author);
    });
  });
};

// #endregion

export { $typing, replyTo, send, startTyping };
