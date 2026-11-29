// The chat's settings and rooms as plain data, and back (docs/public/state/snapshots.md).
import { Box, Collection, Realm, type Snapshot } from "@frondruntime/pinna";
import { Chat } from "./model.ts";
import { app } from "./realm.ts";

// #region roundtrip
interface Settings {
  readonly notifications: boolean;
  readonly theme: "light" | "dark";
}

interface Room {
  readonly id: string;
  readonly name: string;
}

const $settings = Box.make<Settings>(
  app,
  { notifications: true, theme: "light" },
  { name: "settings" },
);
const $rooms = Collection.make(app, {
  keyOf: (room: Room) => room.id,
  equals: (previous, next) => previous.name === next.name,
  name: "rooms",
});
// Shown on screen, never saved: it is not in the shape.
const $hoveredRoom = Box.make<string | undefined>(app, undefined, { name: "hoveredRoom" });

const chat = new Chat(app);

// The keys are the snapshot's keys: renaming a box leaves saved data as it was.
// A Model.Class instance declares no fields, so its boxes go in by name.
const shape = {
  settings: $settings,
  rooms: $rooms,
  chat: { roomId: chat.$roomId, composer: chat.$composer },
};

const saved: Snapshot<typeof shape> = Realm.untracked(app, (read) => read.snapshot(shape));
// {
//   settings: { notifications: true, theme: "light" },
//   rooms: [],
//   chat: { roomId: "general", composer: { text: "", replyTo: null } },
// }

const restore = (data: Snapshot<typeof shape>): void => {
  Realm.update(app, (_read, write) => {
    // Every box and row lands, or none: a throw puts the restore back.
    write.restore(shape, data);
  });
};

// #endregion

export { $hoveredRoom, $rooms, $settings, chat, type Room, restore, type Settings, saved, shape };
