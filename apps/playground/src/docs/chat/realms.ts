// A screen's realm and its disposal (docs/public/state/realms.md).
import { Box, Realm, Source } from "@frondruntime/pinna";

// #region dispose
// A screen's realm, disposed when the screen closes.
const screen = Realm.make({ name: "screen" });
const $unread = Box.make(screen, 3, { name: "unread" });

const closeScreen = () => {
  Realm.status(screen); // "open"
  Realm.dispose(screen);
  Realm.status(screen); // "disposed"
  Source.peek($unread); // 3: reads return the last values
  // Realm.update(screen, ...) now throws pinna/realm-disposed.
  Realm.dispose(screen); // a second call does nothing
};

// #endregion

export { $unread, closeScreen, screen };
