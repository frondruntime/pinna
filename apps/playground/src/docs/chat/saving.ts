// The chat's settings kept across a reload (docs/public/guides/saving.md).
import { Box, Computed, Model, Realm, Stage } from "@frondruntime/sorus";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import type { Settings } from "./snapshots.ts";
import { $composer, type Composer } from "./state.ts";

// #region model
interface TextStorage {
  readonly load: () => string | undefined;
  // Throws when the storage refuses the write, as a full localStorage does.
  readonly save: (text: string) => void;
}

const browserStorage: TextStorage = {
  load: () => localStorage.getItem("chat-settings") ?? undefined,
  save: (text) => localStorage.setItem("chat-settings", text),
};

class SettingsSaver extends Model.Class implements Disposable {
  readonly $storageError = Box.make<string | undefined>(this.realm, undefined, {
    name: "storageError",
  });

  // The text to save, and nothing else: it reads $settings alone, so a write
  // to the open room or the hovered room leaves it, and the watch below,
  // untouched.
  private readonly $saved: Computed<string>;
  private readonly $settings: Box<Settings>;
  private readonly storage: TextStorage;
  private readonly stopSaving: () => void;
  private queued = false;
  private lastSaved: string;

  constructor(realm: Realm, $settings: Box<Settings>, storage: TextStorage) {
    super(realm);
    this.$settings = $settings;
    this.storage = storage;
    this.$saved = Computed.make(realm, (read) => JSON.stringify(read($settings)));
    // Restored before the watch starts, so restoring saves nothing back.
    this.restore();
    this.lastSaved = Realm.untracked(realm, (read) => read(this.$saved));
    this.stopSaving = Realm.watch(
      realm,
      (read) => read(this.$saved),
      () => {
        this.queue();
      },
    );
  }

  private restore() {
    const text = this.storage.load();
    if (text === undefined) return;
    let saved: { readonly notifications?: unknown; readonly theme?: unknown } | null;
    try {
      saved = JSON.parse(text);
    } catch {
      return; // a damaged save starts from the defaults
    }
    // Each field is taken only when it is valid, so one bad field keeps the rest.
    Realm.update(this.realm, (read, write) => {
      const settings = read(this.$settings);
      write(this.$settings, {
        notifications:
          typeof saved?.notifications === "boolean" ? saved.notifications : settings.notifications,
        theme: saved?.theme === "light" || saved?.theme === "dark" ? saved.theme : settings.theme,
      });
    });
  }

  // A burst of updates in one task queues one save, which reads the end state.
  private queue() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => this.flush());
  }

  flush() {
    if (!this.queued) return;
    this.queued = false;
    const text = Realm.untracked(this.realm, (read) => read(this.$saved));
    if (text === this.lastSaved) {
      // The burst ended where it began: the storage already holds this text.
      Realm.update(this.realm, (_read, write) => write(this.$storageError, undefined));
      return;
    }
    try {
      this.storage.save(text);
      this.lastSaved = text;
      Realm.update(this.realm, (_read, write) => write(this.$storageError, undefined));
    } catch (error) {
      // Kept as state for the screen to show; the next change tries again.
      const message = error instanceof Error ? error.message : String(error);
      Realm.update(this.realm, (_read, write) => write(this.$storageError, message));
    }
  }

  [Symbol.dispose]() {
    this.stopSaving();
    this.flush(); // a save still queued is written now, not lost
  }
}
// #endregion

// The composer's text is kept too, so a reload keeps a draft. A send shows
// the message in a visible stage and clears the composer there until the
// server takes it. A computed value reads the shown values, so a watch over
// the composer would store the cleared text while the post may still fail;
// a record holds the confirmed values alone.
const sendShowingCleared = async (message: Message, post: (message: Message) => Promise<void>) => {
  const guess = Stage.make(app, { name: "send", visible: true });
  try {
    Stage.update(guess, (_read, write) => {
      write.upsert($messages, message, { at: "end" });
      write($composer, { text: "", replyTo: null });
    });
    await post(message);
    Stage.apply(guess);
  } finally {
    Stage.drop(guess);
  }
};

// Saves the composer as it landed. The storage write runs after the update,
// never inside its recipe. This listener keeps no error box, so a throw from
// the storage reaches the realm's onError.
const saveDraftLanded = (realm: Realm, $draft: Box<Composer>, storage: TextStorage) =>
  Realm.onUpdate(realm, (record) => {
    const change = record.boxes.find((change) => change.box === $draft);
    if (change !== undefined) storage.save(JSON.stringify(change.after));
  });

export { browserStorage, SettingsSaver, saveDraftLanded, sendShowingCleared, type TextStorage };
