// The chat's errors and debugging: what Source.inspect reports, and how an error is told apart (docs/public/guides/errors.md).
import { isPinnaError, Realm, Source } from "@frondruntime/pinna";
import { app } from "./realm.ts";
import { $canSend, typeText } from "./state.ts";

// #region inspect
const inspectCanSend = () => {
  const stop = Realm.watch(
    app,
    (read) => read($canSend),
    () => undefined,
  );
  typeText("hi");
  const inspected = Source.inspect($canSend);
  // { name: "canSend", realm: "app", dependencies: ["composer", "connection"],
  //   observers: 1, lastReason: "composer changed", stages: [] }
  stop();
  return inspected;
};
// #endregion

// #region tag
// What the chat's error reporter files an error under.
const kindOf = (error: unknown): string => {
  // A misuse, a bug in the caller: its code names which.
  if (isPinnaError(error, "PinnaUsageError")) return error.code;
  // A condition code handles, such as "StageConflictError".
  if (isPinnaError(error)) return error._tag;
  return "other";
};

// #endregion

export { inspectCanSend, kindOf };
