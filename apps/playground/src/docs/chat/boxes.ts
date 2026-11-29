// The chat's boxes, computed values, and atom beyond the first pieces
// (docs/public/state/boxes.md).
import { Box, Computed, Source } from "@frondruntime/pinna";
import { $messages } from "./messages.ts";
import { app } from "./realm.ts";
import { $canSend, $composer, $roomId } from "./state.ts";

// The message the composer replies to. While it names a message that is gone,
// every read throws this error, until $composer or the keys change.
const $replyTo = Computed.make(
  app,
  (read) => {
    const replyTo = read($composer).replyTo;
    if (replyTo !== null && !read($messages.keys).includes(replyTo)) {
      throw new Error(`no message ${replyTo} to reply to`);
    }
    return replyTo;
  },
  { name: "replyTo" },
);

// #region more
// A scroll within a pixel of the current position notifies nobody.
const $scrollTop = Box.make(app, 0, {
  name: "scrollTop",
  equals: (previous, next) => Math.abs(previous - next) < 1,
});

// One computed value per room id, shared while something observes it.
const lastMessageIn = Computed.fn(
  app,
  (read, roomId: string) =>
    read($messages.rows)
      .filter((message) => message.roomId === roomId)
      .at(-1),
  { name: "lastMessageIn" },
);

const $lastInRoom = Computed.make(app, (read) => read(lastMessageIn(read($roomId))));

// An event handler reads one value once, with nothing tracked.
const logRoom = () => console.info("room", Source.peek($roomId));

Source.inspect($canSend).name; // "canSend"

// #endregion

export { $lastInRoom, $replyTo, $scrollTop, lastMessageIn, logRoom };
