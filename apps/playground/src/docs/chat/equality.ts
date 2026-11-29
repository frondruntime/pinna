// What the chat's boxes, rooms, and refetches count as the same value
// (docs/public/effect/equality.md).
import { Box, Collection, Model, Realm } from "@frondruntime/pinna-effect";
import { Equal, Hash, Schema } from "effect";
import { app } from "./realm.ts";
import { Room } from "./snapshotsEffect.ts";

// #region contents
const $rooms = Box.schema(app, Schema.Array(Room), [], { name: "rooms" });

const receiveRooms = (json: unknown) => {
  const fresh = Model.decode(app, Schema.Array(Room))(json);
  Realm.update(app, (read, write) => {
    // A held id keeps its Room, and the new topic goes into its $topic box.
    write($rooms, Collection.reconcile(read($rooms), fresh, { keyOf: (room) => room.id }));
  });
};
// #endregion

// #region ownEqual
class Unread extends Model.Schema<Unread>("Unread")({
  roomId: Schema.String,
  // When the server counted; Equal ignores it.
  countedAt: Schema.Number,
  $count: Model.boxField(Schema.Number),
}) {
  // One count per room, whatever countedAt says. The key alone: Effect caches the hash.
  [Equal.symbol](that: unknown): boolean {
    return that instanceof Unread && that.realm === this.realm && this.roomId === that.roomId;
  }

  [Hash.symbol](): number {
    return Hash.string(this.roomId);
  }
}

const $unread = Box.schema(app, Schema.Array(Unread), [], { name: "unread" });

const receiveUnread = (json: unknown) => {
  const fresh = Model.decode(app, Schema.Array(Unread))(json);
  Realm.update(app, (read, write) => {
    // A room already held keeps its Unread instance; the new count is written into its box.
    write(
      $unread,
      Collection.reconcile(read($unread), fresh, { keyOf: (unread) => unread.roomId }),
    );
  });
};

// #endregion

export { $rooms, $unread, receiveRooms, receiveUnread, Unread };
