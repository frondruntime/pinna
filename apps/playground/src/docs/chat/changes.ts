// What each landed update changed, as data: an activity log, an undo for the composer
// (docs/public/state/changes.md).
import { isPinnaError, Realm, type UpdateRecord } from "@frondruntime/pinna";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

// #region listen
// One record per landed update, after its watchers ran: each row of
// $messages it changed, with the row before and after.
const activity: Array<string> = [];

const stopActivity = Realm.onUpdate(app, (record) => {
  for (const change of record.collections) {
    if (change.collection !== $messages) continue;
    for (const row of change.rows) {
      const what =
        row.before === undefined ? "added" : row.after === undefined ? "removed" : "edited";
      activity.push(`${record.name ?? "update"}: ${what} ${String(row.key)}`);
    }
  }
});

// A record is net: the row is added and edited in one update, so the record
// holds one entry, from absent to the edited row.
const receiveCorrected = (message: Message, text: string) => {
  Realm.update(
    app,
    (_read, write) => {
      write.upsert($messages, message, { at: "end" });
      write.upsert($messages, { ...message, text });
    },
    { name: "receive" },
  );
};
// #endregion

// #region undo
// Typing is named, so the undo stack takes only typing. The records of an
// undo and a redo are named "undo" and "redo", and never join it.
const typed: Array<UpdateRecord> = [];
const undone: Array<UpdateRecord> = [];

const stopTyping = Realm.onUpdate(app, (record) => {
  if (record.name === "type") {
    typed.push(record);
    // A new edit ends what could be redone.
    undone.length = 0;
  }
});

const type = (text: string) => {
  Realm.update(app, (read, write) => write($composer, { ...read($composer), text }), {
    name: "type",
  });
};

// A record applies only to the state it left: once a send has cleared the
// composer, the last edit no longer holds, and the revert throws before it
// writes anything.
const restore = (record: UpdateRecord, direction: "revert" | "replay") => {
  try {
    Realm.update(app, (_read, write) => write[direction](record), {
      name: direction === "revert" ? "undo" : "redo",
    });
    return true;
  } catch (error) {
    if (isPinnaError(error, "PinnaUsageError") && error.code === "pinna/record-not-applicable") {
      typed.length = 0;
      undone.length = 0;
      return false;
    }
    throw error;
  }
};

const undoTyping = () => {
  const record = typed.pop();
  if (record === undefined || !restore(record, "revert")) return false;
  undone.push(record);
  return true;
};

// Replays the edit undone last: the composer holds its `before` again.
const redoTyping = () => {
  const record = undone.pop();
  if (record === undefined || !restore(record, "replay")) return false;
  typed.push(record);
  return true;
};

// #endregion

export { activity, receiveCorrected, redoTyping, stopActivity, stopTyping, type, undoTyping };
