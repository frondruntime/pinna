// Code that runs when the chat's state changes (docs/public/state/reacting.md).
import { Computed, Realm } from "@frondruntime/pinna";
import { $lastInRoom } from "./boxes.ts";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

// #region watch
// Scrolls to the room's last message when another one becomes last, not on
// the first run.
const stopScroll = Realm.watch(
  app,
  (read) => read($lastInRoom)?.id,
  (id, previous) => {
    if (id !== undefined && previous !== undefined) {
      document.getElementById(id)?.scrollIntoView();
    }
  },
);
// #endregion

// #region cleanup
// Escape cancels a reply while the composer holds one. The autorun reads
// whether there is a reply, not the composer: typing does not rerun it.
const $replying = Computed.make(app, (read) => read($composer).replyTo !== null, {
  name: "replying",
});

const stopEscape = Realm.autorun(app, (read) => {
  if (!read($replying)) return undefined;
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      Realm.update(app, (read, write) => write($composer, { ...read($composer), replyTo: null }));
    }
  };
  window.addEventListener("keydown", onKey);
  // Runs before the next run, and when the autorun stops.
  return () => window.removeEventListener("keydown", onKey);
});

// #endregion

export { stopEscape, stopScroll };
