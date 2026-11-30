// The chat's async work as Effect programs: search and the online count
// (docs/public/effect/programs.md).
import { Box, Computed, Program, Realm } from "@frondruntime/sorus-effect";
import { Effect, Schedule, Schema, Stream } from "effect";
import { app } from "./realm.ts";

// Stand for the application's requests to the server.
const history = ["m1 hello", "m2 hello again", "m3 on my way"];
const searchMessages = (query: string): Effect.Effect<ReadonlyArray<string>> =>
  Effect.succeed(history.filter((line) => line.includes(query)));
const fetchOnlineCount: Effect.Effect<number> = Effect.succeed(12);

// #region watch
const $query = Box.schema(app, Schema.String, "", { name: "query" });
const $results = Box.schema(app, Schema.Array(Schema.String), [], { name: "results" });

const searchAsTyped = Program.watchScoped(
  app,
  (read) => read($query),
  (query) =>
    Effect.gen(function* () {
      // A newer query interrupts this effect, here or in the search.
      yield* Effect.sleep("200 millis");
      const results = yield* searchMessages(query);
      Realm.update(app, (_read, write) => write($results, results));
    }),
);
// #endregion

// #region fromStream
const onlineLabel = Effect.gen(function* () {
  // No count until the stream emits, then its latest count. The poll runs
  // only while $onlineCount is observed. Losing the last observer resets it
  // to undefined, so a stale count never shows as current.
  const $onlineCount = yield* Program.fromStream<number | undefined>(
    app,
    Stream.fromEffectSchedule(fetchOnlineCount, Schedule.spaced("30 seconds")),
    undefined,
    { name: "onlineCount" },
  );
  return Computed.make(app, (read) => {
    const count = read($onlineCount);
    return count === undefined ? "" : `${count} online`;
  });
});

// #endregion

export { $query, $results, onlineLabel, searchAsTyped };
