/// <reference types="bun" />
// Backs the "With Effect" part of docs/public/guides/testing.md: a decoded model in a test
// realm, a program given the test's realm, and programs on TestClock. No region is printed.
// The tests without Effect are `testing.test.ts`.
import { expect, test } from "bun:test";
import { record, testRealm } from "@frondruntime/sorus/testing";
import { Box, Model, Program, Realm, RealmService, Source } from "@frondruntime/sorus-effect";
import { Deferred, Effect, Schedule, Schema, Stream } from "effect";
import { TestClock } from "effect/testing";
import { Thread } from "./collectionFields.ts";

const history = {
  roomId: "general",
  messages: [
    { id: "t1", roomId: "general", author: "ada", text: "hi @me", sentAt: 1 },
    { id: "t2", roomId: "general", author: "grace", text: "hello", sentAt: 2 },
  ],
};

test("an edit that drops the mention reruns the count once", () => {
  // A realm per test: the decoded thread and its messages live in it.
  using realm = testRealm();
  const thread = Model.decode(realm, Thread)(history);
  using mentions = record(realm, (read) => read(thread.$mentionsMe));
  const first = Realm.untracked(realm, (read) => read(thread.$messages.row("t1")));

  first?.edit("hi");

  expect(mentions.values).toEqual([0]);
  // Over 2000 characters: $text rejects it, and the update is undone.
  expect(() => first?.edit("x".repeat(2001))).toThrow("sorus: the box rejects this value");
  expect(Realm.untracked(realm, (read) => first && read(first.$text))).toBe("hi");
});

test("a program decodes into the test's realm", async () => {
  using realm = testRealm();
  const $search = Box.schema(realm, Schema.String, "");

  const program = Effect.gen(function* () {
    // A Model.Schema decoded inside a program takes its realm from RealmService.
    const thread = yield* Schema.decodeUnknownEffect(Thread)(history);
    const searched = yield* Deferred.make<string>();
    yield* Program.watchScoped(
      realm,
      (read) => read($search),
      (query) => Deferred.succeed(searched, query),
    );
    Realm.update(realm, (_read, write) => write($search, "@me"));
    return { query: yield* Deferred.await(searched), thread };
  });

  const { query, thread } = await Effect.runPromise(
    program.pipe(Effect.scoped, Effect.provideService(RealmService, realm)),
  );
  expect(query).toBe("@me");
  expect(thread.realm).toBe(realm);
});

test("a poll advances with the test clock", async () => {
  using realm = testRealm();
  let polls = 0;
  const poll = Effect.sync(() => ++polls);

  const latest = await Effect.gen(function* () {
    // Made under TestClock: fromStream keeps the clock of the program that
    // makes the value, and the poll waits on it.
    const $polls = yield* Program.fromStream(
      realm,
      Stream.fromEffectSchedule(poll, Schedule.spaced("30 seconds")),
      0,
    );
    // The poll runs only while something observes the value.
    yield* Source.observeScoped($polls);
    yield* TestClock.adjust("1 minute");
    return Realm.untracked(realm, (read) => read($polls));
  }).pipe(Effect.scoped, Effect.provide(TestClock.layer()), Effect.runPromise);

  expect(latest).toBe(3);
});

test("a test waits on what the program publishes, not on the clock", async () => {
  using realm = testRealm();
  const $loadedMessages = Box.make(realm, 0);
  const $loaded = Box.make(realm, false);
  // Yields between messages; no sleep holds it, so the clock has nothing to wait for.
  const loadHistory = Effect.gen(function* () {
    for (let message = 1; message <= 100; message++) {
      yield* Effect.yieldNow;
      Realm.update(realm, (_read, write) => write($loadedMessages, message));
    }
    Realm.update(realm, (_read, write) => write($loaded, true));
  });

  const loaded = await Effect.gen(function* () {
    yield* Effect.forkScoped(loadHistory);
    yield* Program.changes($loaded).pipe(
      Stream.filter((done) => done),
      Stream.runHead,
    );
    return Realm.untracked(realm, (read) => read($loadedMessages));
  }).pipe(Effect.scoped, Effect.provide(TestClock.layer()), Effect.runPromise);

  expect(loaded).toBe(100);
});

// `async` and `return await`: the realm is disposed after the program's scope
// closes. A helper that returns the promise without awaiting it disposes the
// realm while the program's watch still runs.
const searchOnce = async (query: string): Promise<string> => {
  using realm = testRealm();
  const $search = Box.schema(realm, Schema.String, "");
  return await Effect.gen(function* () {
    const searched = yield* Deferred.make<string>();
    yield* Program.watchScoped(
      realm,
      (read) => read($search),
      (value) => Deferred.succeed(searched, value),
    );
    Realm.update(realm, (_read, write) => write($search, query));
    return yield* Deferred.await(searched);
  }).pipe(Effect.scoped, Effect.runPromise);
};

test("a helper awaits its program before its realm is disposed", async () => {
  expect(await searchOnce("hello")).toBe("hello");
});

test("TestClock.adjust returns before work that no sleep holds is done", async () => {
  using realm = testRealm();
  const $loadedMessages = Box.make(realm, 0);
  const loadHistory = Effect.gen(function* () {
    for (let message = 1; message <= 100; message++) {
      yield* Effect.yieldNow;
      Realm.update(realm, (_read, write) => write($loadedMessages, message));
    }
  });
  const afterAdjust = await Effect.gen(function* () {
    yield* Effect.forkScoped(loadHistory);
    yield* TestClock.adjust(0);
    return Realm.untracked(realm, (read) => read($loadedMessages));
  }).pipe(Effect.scoped, Effect.provide(TestClock.layer()), Effect.runPromise);
  expect(afterAdjust).toBeLessThan(100);
});

test("a value made before TestClock is provided polls on the live clock", async () => {
  using realm = testRealm();
  let polls = 0;
  const poll = Effect.sync(() => ++polls);
  const latest = await Effect.gen(function* () {
    const $polls = yield* Program.fromStream(
      realm,
      Stream.fromEffectSchedule(poll, Schedule.spaced("30 seconds")),
      0,
    );
    // TestClock reaches the observation, not the value's stream.
    return yield* Effect.gen(function* () {
      yield* Source.observeScoped($polls);
      yield* TestClock.adjust("1 minute");
      return Realm.untracked(realm, (read) => read($polls));
    }).pipe(Effect.provide(TestClock.layer()));
  }).pipe(Effect.scoped, Effect.runPromise);
  expect(latest).toBeLessThan(3);
});

test("a helper that returns its program unawaited leaves the realm not at rest", () => {
  const searchLeaving = (query: string): Promise<string> => {
    using realm = testRealm();
    const $search = Box.schema(realm, Schema.String, "");
    return Effect.gen(function* () {
      const searched = yield* Deferred.make<string>();
      yield* Program.watchScoped(
        realm,
        (read) => read($search),
        (value) => Deferred.succeed(searched, value),
      );
      Realm.update(realm, (_read, write) => write($search, query));
      return yield* Deferred.await(searched);
    }).pipe(Effect.scoped, Effect.runPromise);
  };
  expect(() => searchLeaving("hello")).toThrow(
    "The test realm is not at rest: watch still running.",
  );
});
