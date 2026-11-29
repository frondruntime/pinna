// The chat's message as a model checked by its schema (docs/public/effect/classes.md).
import { Computed, Model, Realm, RealmService } from "@frondruntime/pinna-effect";
import { Context, Effect, Schema } from "effect";
import { app } from "./realm.ts";

// #region class
class Message extends Model.Schema<Message>("Message")({
  id: Schema.String,
  roomId: Schema.String,
  author: Schema.String,
  // A box field: an edit writes it, and the wire key is "text".
  $text: Model.boxField(Schema.String.check(Schema.isMaxLength(2000))),
  sentAt: Schema.Number,
}) {
  readonly $preview = Computed.make(this.realm, (read) => `${this.author}: ${read(this.$text)}`);

  edit(text: string): void {
    Realm.update(this.realm, (_read, write) => {
      write(this.$text, text);
    });
  }
}

// Throws a DecodeError, holding the SchemaError, when the input does not fit.
const hello = Model.decode(
  app,
  Message,
)({ id: "m1", roomId: "general", author: "ada", text: "hi", sentAt: 1 });

hello.edit("hello");
const preview = Realm.untracked(app, (read) => read(hello.$preview)); // "ada: hello"

// From values in hand: $text's starting value under "text", checked.
const draft = Message.make({
  id: "m2",
  roomId: "general",
  author: "me",
  text: "on my way",
  sentAt: 2,
  realm: app,
});

// The wire fields alone, $text's current value under "text":
// { id: "m1", roomId: "general", author: "ada", text: "hello", sentAt: 1 }.
const wire = Realm.untracked(app, () => Schema.encodeSync(Message)(hello));

// The server's copy of an edit, restored into the held message: $text takes
// the new text, and a plain field that differs throws.
const applyEdit = (json: unknown): void => {
  Model.restore(app, Message)(hello, json);
};
// #endregion

// #region context
interface TimeFormat {
  readonly format: (at: number) => string;
}

// An Effect service: the field requires it, and the caller provides it.
class Times extends Context.Service<Times, TimeFormat>()("chat/Times") {}

// A notice from the server, shown with its time.
class Notice extends Model.Schema<Notice>("Notice")({
  $text: Model.boxField(Schema.String),
  sentAt: Schema.Number,
  times: Model.context(Times), // the caller's own value, never on the wire
}) {
  readonly $line = Computed.make(
    this.realm,
    (read) => `${this.times.format(this.sentAt)} ${read(this.$text)}`,
  );
}

const clock: TimeFormat = { format: (at) => new Date(at).toISOString().slice(11, 16) };
const notice = Model.decode(
  app,
  Notice,
  Context.make(Times, clock),
)({ text: "Maintenance at noon", sentAt: 0 });
// #endregion

// Times is a requirement like any service: Effect<Notice, SchemaError, Times | RealmService>.
const loadNotice = (json: unknown) => Schema.decodeUnknownEffect(Notice)(json);

const loaded = Effect.runSync(
  loadNotice({ text: "Maintenance at noon", sentAt: 0 }).pipe(
    Effect.provideService(Times, clock),
    Effect.provideService(RealmService, app),
  ),
);

export { applyEdit, clock, draft, hello, loaded, Message, Notice, notice, preview, Times, wire };
