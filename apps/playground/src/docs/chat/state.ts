// The chat's first pieces: the open room, the composer, the socket's state, and whether a message
// can be sent (docs/public/start/index.md, docs/public/state/boxes.md).
import { Box, Computed, Realm } from "@frondruntime/sorus";
import { app } from "./realm.ts";

// #region boxes
interface Composer {
  readonly text: string;
  readonly replyTo: string | null;
}

const $roomId = Box.make(app, "general", { name: "roomId" });
const $composer = Box.make<Composer>(app, { text: "", replyTo: null }, { name: "composer" });
const $connection = Box.make<"connecting" | "open" | "closed">(app, "connecting", {
  name: "connection",
});
// #endregion

// #region canSend
const $canSend = Computed.make(
  app,
  (read) => read($composer).text.trim() !== "" && read($connection) === "open",
  { name: "canSend" },
);
// #endregion

// #region update
const typeText = (text: string) => {
  Realm.update(app, (read, write) => {
    write($composer, { ...read($composer), text });
  });
};

const openRoom = (roomId: string) => {
  Realm.update(app, (_read, write) => {
    write($composer, { text: "", replyTo: null });
    // Throwing undoes the write above: the composer keeps its text.
    if (roomId === "") throw new Error("a room id is not blank");
    write($roomId, roomId);
  });
};

// #endregion

export { $canSend, $composer, $connection, $roomId, type Composer, openRoom, typeText };
