// The chat's composer in MobX (docs/public/start/mobx.md); the Sorus side is model.ts.
import { makeAutoObservable, reaction } from "mobx";
import { observer } from "mobx-react-lite";

// #region mobx
class ChatStore {
  roomId = "general";
  composer = { text: "", replyTo: null as string | null };

  constructor() {
    makeAutoObservable(this);
  }

  get hasText() {
    return this.composer.text.trim() !== "";
  }

  type(text: string) {
    this.composer.text = text;
  }

  openRoom(roomId: string) {
    this.roomId = roomId;
    this.composer = { text: "", replyTo: null };
  }
}

const store = new ChatStore();

reaction(
  () => store.roomId,
  (roomId) => console.log(`opened ${roomId}`),
);

const StoreSendButton = observer(function StoreSendButton() {
  return (
    <button type="submit" disabled={!store.hasText}>
      Send
    </button>
  );
});

// #endregion

export { StoreSendButton };
