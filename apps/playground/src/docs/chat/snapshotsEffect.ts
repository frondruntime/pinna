// The chat's room directory as Model.Schema classes and a hydrate (shared by other samples).
import { Model } from "@frondruntime/pinna-effect";
import { Schema } from "effect";
import { app } from "./realm.ts";

class Room extends Model.Schema<Room>("Room")({
  id: Schema.String,
  name: Schema.String,
  $topic: Model.boxField(Schema.String),
}) {}

class Directory extends Model.Schema<Directory>("Directory")({
  server: Schema.String,
  $rooms: Model.collectionField(Room, { keyOf: (room) => room.id }),
}) {}

const directory = Model.decode(app, Directory)({ server: "main", rooms: [] });

// Decodes, then restores in place: a held room stays the same instance, and a
// new room is the decoded one.
const hydrate = (input: unknown): void => {
  Model.restore(app, Directory)(directory, input);
};

export { Directory, directory, hydrate, Room };
