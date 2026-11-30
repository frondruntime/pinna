// The chat's saved settings decoded through a schema (docs/public/guides/saving.md, "With Effect").
import { Realm } from "@frondruntime/sorus-effect";
import { Effect, Option, Schema } from "effect";
import { app } from "./realm.ts";
import { $settings } from "./snapshots.ts";

// #region restore
// A field the schema refuses decodes to no field at all, so it keeps its
// default and the other fields still restore.
const SavedSettings = Schema.fromJsonString(
  Schema.Struct({
    theme: Schema.optionalKey(
      Schema.Literals(["light", "dark"]).pipe(Schema.catchDecoding(() => Effect.succeedNone)),
    ),
    notifications: Schema.optionalKey(
      Schema.Boolean.pipe(Schema.catchDecoding(() => Effect.succeedNone)),
    ),
  }),
);

// Text that does not parse decodes to no fields, so the settings keep their defaults.
const readSaved = (text: string): typeof SavedSettings.Type =>
  Schema.decodeUnknownOption(SavedSettings)(text).pipe(Option.getOrElse(() => ({})));

// Each field the save holds, over the current settings, in one update.
const restoreSaved = (text: string): void => {
  Realm.update(app, (read, write) => {
    write($settings, { ...read($settings), ...readSaved(text) });
  });
};

// #endregion

export { readSaved, restoreSaved };
