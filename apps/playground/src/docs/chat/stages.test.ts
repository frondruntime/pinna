/// <reference types="bun" />
// Backs the claims docs/public/state/stages.md makes about the samples in `stages.ts`.
import { expect, test } from "bun:test";
import { Realm, Source, Stage, StageClosedError, StageConflictError } from "@frondruntime/pinna";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import { $sending, sendShown, sendStaged } from "./stages.ts";
import { $composer } from "./state.ts";

const message = (id: string, text = "hi"): Message => ({
  id,
  roomId: "general",
  author: "me",
  text,
  sentAt: 1,
});

const has = (id: string) => Source.peek($messages.row(id)) !== undefined;

const deferred = <Value>() => {
  let resolve = (_value: Value) => {};
  let reject = (_error: Error) => {};
  const promise = new Promise<Value>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
};

const cleanUp = (...ids: ReadonlyArray<string>) =>
  Realm.update(app, (_read, write) => {
    for (const id of ids) write.remove($messages, id);
    write($composer, { text: "", replyTo: null });
  });

test("a staged send lands on success and leaves nothing on failure", async () => {
  Realm.update(app, (_read, write) => write($composer, { text: "hello", replyTo: null }));
  const posted = deferred<void>();
  const sending = sendStaged(message("st1", "hello"), () => posted.promise);
  expect(has("st1")).toBe(false);
  expect(Source.peek($composer).text).toBe("hello");
  posted.resolve();
  await sending;
  expect(has("st1")).toBe(true);
  expect(Source.peek($composer).text).toBe("");

  Realm.update(app, (_read, write) => write($composer, { text: "hi", replyTo: null }));
  const typedLater = deferred<void>();
  const keeping = sendStaged(message("st1b"), () => typedLater.promise);
  Realm.update(app, (_read, write) => write($composer, { text: "typed meanwhile", replyTo: null }));
  typedLater.resolve();
  await keeping;
  expect(has("st1b")).toBe(true);
  expect(Source.peek($composer).text).toBe("typed meanwhile");
  cleanUp("st1b");

  const refused = deferred<void>();
  const failing = sendStaged(message("st2"), () => refused.promise);
  refused.reject(new Error("offline"));
  await expect(failing).rejects.toThrow("offline");
  expect(has("st2")).toBe(false);
  cleanUp("st1");
});

test("a visible send shows at once, marked as sending, and leaves on failure", async () => {
  const posted = deferred<void>();
  const sending = sendShown(message("st10"), () => posted.promise);
  expect(has("st10")).toBe(true);
  expect(Source.peek($sending.row("st10"))).toBe("st10");
  posted.resolve();
  await sending;
  expect(has("st10")).toBe(true);
  expect(Source.peek($sending.row("st10"))).toBe(undefined);

  const refused = deferred<void>();
  const failing = sendShown(message("st11"), () => refused.promise);
  expect(has("st11")).toBe(true);
  refused.reject(new Error("offline"));
  await expect(failing).rejects.toThrow("offline");
  expect(has("st11")).toBe(false);
  cleanUp("st10");
});

test("conflicts: fail refuses a landing over a change, and a closed stage refuses calls", () => {
  const stage = Stage.make(app, { name: "edit", conflicts: "fail" });
  Stage.read(stage, (read) => read($messages.keys));
  Stage.update(stage, (_read, write) => write.upsert($messages, message("st20")));
  Realm.update(app, (_read, write) => write.upsert($messages, message("st21")));
  expect(() => Stage.apply(stage)).toThrow(StageConflictError);
  expect(Stage.status(stage)).toBe("dropped");
  expect(has("st20")).toBe(false);
  Stage.drop(stage);
  expect(() => Stage.update(stage, () => {})).toThrow(StageClosedError);
  cleanUp("st21");
});
