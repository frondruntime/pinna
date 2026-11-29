// The chat as a model, made once per realm (docs/public/state/boxes.md,
// docs/public/start/mobx.md, docs/public/state/snapshots.md).
import { Box, Computed, Model, Realm } from "@frondruntime/pinna";
import type { Composer } from "./state.ts";

// #region chat
class Chat extends Model.Class {
  readonly $roomId = Box.make(this.realm, "general", { name: "roomId" });
  readonly $composer = Box.make<Composer>(
    this.realm,
    { text: "", replyTo: null },
    {
      name: "composer",
    },
  );
  readonly $hasText = Computed.make(this.realm, (read) => read(this.$composer).text.trim() !== "");

  type(text: string): void {
    Realm.update(this.realm, (_read, write) => {
      write.modify(this.$composer, (draft) => {
        draft.text = text;
      });
    });
  }

  openRoom(roomId: string): void {
    Realm.update(this.realm, (_read, write) => {
      write(this.$roomId, roomId);
      write(this.$composer, { text: "", replyTo: null });
    });
  }
}

// #endregion

export { Chat };
