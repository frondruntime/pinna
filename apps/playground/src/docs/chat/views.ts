// The chat's sorted, grouped, and totaled forms of its messages (docs/public/state/views.md).
import { Box, Collection, Computed, Realm, View } from "@frondruntime/sorus";
import { $messages } from "./messages.ts";
import { app } from "./realm.ts";
import { $roomId } from "./state.ts";

// #region timeline
const $newestFirst = Box.make(app, false, { name: "newestFirst" });

// The open room's messages, oldest first. A message written to the room moves
// one key; nothing sorts the room again.
const $timeline = View.ordered($messages, {
  // Reads $newestFirst: writing it sorts every message again.
  compare: (read) => {
    const sign = read($newestFirst) ? -1 : 1;
    return (left, right) => sign * (left.sentAt - right.sentAt);
  },
  // Reads $roomId: opening another room filters the sorted messages again.
  filter: (read) => {
    const roomId = read($roomId);
    return (message) => message.roomId === roomId;
  },
  name: "timeline",
});

// The keys the scrolled list shows: ranks 40 to 60 of the open room. A write
// that leaves those keys in place reruns nothing that reads them.
const $visible = $timeline.range(40, 60);

// "100 of 1,000 messages": the open room's messages of all the chat's
const $shown = Computed.make(
  app,
  (read) => `${read($timeline.size)} of ${read($timeline.totalSize)} messages`,
);
// #endregion

// The ids of each room's messages. A message written to one room reruns the
// readers of that room alone.
const $inRoom = View.grouped($messages, { groupOf: (message) => message.roomId, name: "inRoom" });

const $inSupport = $inRoom.group("support");

// #region totals
// The messages not yet read: a message from someone else joins on arrival, and
// leaves when its room is read.
interface Unread {
  readonly id: string;
  readonly roomId: string;
  readonly mentionsMe: boolean;
}

const $unreadMessages = Collection.make(app, {
  keyOf: (unread: Unread) => unread.id,
  name: "unreadMessages",
});

// Per room, the count of unread messages and, as the total, how many mention
// the user. Whole numbers add and subtract exactly, so the total never drifts.
const $unread = View.totals($unreadMessages, {
  project: (unread) => ({ group: unread.roomId, value: unread.mentionsMe ? 1 : 0 }),
  arithmetic: {
    zero: 0,
    add: (total, mentions) => total + mentions,
    subtract: (total, mentions) => total - mentions,
  },
  name: "unread",
});

// { count: 3, total: 1 }: three unread, one of them mentions the user
const $unreadInSupport = $unread.group("support");
// #endregion

const markRead = (roomId: string) => {
  Realm.update(app, (read, write) => {
    for (const id of read($inRoom.group(roomId))) write.remove($unreadMessages, id);
  });
};

// A view lives as long as its owner: dispose it where the owner ends.
const closeChat = () => {
  View.dispose($timeline);
  View.dispose($inRoom);
  View.dispose($unread);
  View.dispose($unread); // disposing twice does nothing
  View.status($unread); // "disposed"
};

export {
  $inRoom,
  $inSupport,
  $newestFirst,
  $shown,
  $timeline,
  $unread,
  $unreadInSupport,
  $unreadMessages,
  $visible,
  closeChat,
  markRead,
};
