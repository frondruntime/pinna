// The chat's asynchronous writes, held in stages (docs/public/state/stages.md).
import { Collection, Stage } from "@frondruntime/sorus";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

// Stand for the application's requests to the server.
type Post = (message: Message) => Promise<void>;

// #region send
// The message lands once the server takes it; until then no box changes and
// nothing reruns, so the composer still shows the text. A post that fails
// leaves the composer and the messages as they were.
const sendStaged = async (message: Message, post: Post) => {
  const stage = Stage.make(app, { name: "send" });
  try {
    Stage.update(stage, (read, write) => {
      write.upsert($messages, message, { at: "end" });
      // The recipe runs again at apply: text typed while the server took the
      // message is kept, and only the text that was sent is cleared.
      if (read($composer).text === message.text) write($composer, { text: "", replyTo: null });
    });
    await post(message);
    Stage.apply(stage);
  } finally {
    // Does nothing once applied: a throw anywhere above leaves nothing behind.
    Stage.drop(stage);
  }
};
// #endregion

// #region visible
// The ids of the messages the server has not taken yet.
const $sending = Collection.make(app, { keyOf: (id: string) => id, name: "sending" });

// The message shows at once, marked as sending, over the realm's confirmed
// values; the guess is the answer, so the stage applies on success.
const sendShown = async (message: Message, post: Post) => {
  const guess = Stage.make(app, { name: "send (guess)", visible: true });
  try {
    Stage.update(guess, (_read, write) => {
      write.upsert($messages, message, { at: "end" });
      // Marks the message as sending for exactly as long as the guess shows.
      write.upsert($sending, message.id);
    });
    await post(message);
    Stage.update(guess, (_read, write) => {
      write.remove($sending, message.id);
    });
    Stage.apply(guess);
  } finally {
    // A failed post takes the message off the screen.
    Stage.drop(guess);
  }
};

// #endregion

export { $sending, sendShown, sendStaged };
