/// <reference types="bun" />
// Backs the claims docs/public/guides/saving.md makes about the samples in `saving.ts`.
// `saving.ts` makes a saver on localStorage when it loads, so this file runs under a DOM.
import { expect, test } from "bun:test";
import { Box, Realm, Source } from "@frondruntime/sorus";
import { testRealm } from "@frondruntime/sorus/testing";
import { app } from "./realm.ts";
import { SettingsSaver, saveDraftLanded, sendShowingCleared, type TextStorage } from "./saving.ts";
import type { Settings } from "./snapshots.ts";
import { $composer } from "./state.ts";

const defaults: Settings = { notifications: true, theme: "light" };

const memoryStorage = (initial?: string) => {
  const saves: Array<string> = [];
  let refuse = false;
  const storage: TextStorage = {
    load: () => saves.at(-1) ?? initial,
    save: (text) => {
      if (refuse) throw new Error("The quota has been exceeded.");
      saves.push(text);
    },
  };
  return {
    saves,
    storage,
    refuse: (value: boolean) => {
      refuse = value;
    },
  };
};

// Lets the queued microtask run.
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test("restoring takes each valid field, keeps the defaults for the rest, and saves nothing back", async () => {
  using realm = testRealm();
  const $settings = Box.make(realm, defaults);
  const { saves, storage } = memoryStorage(JSON.stringify({ theme: "dark", notifications: "no" }));
  using _saver = new SettingsSaver(realm, $settings, storage);
  await settle();
  expect(Source.peek($settings)).toEqual({
    notifications: true,
    theme: "dark",
  });
  expect(saves).toEqual([]);
});

test("a damaged save starts from the defaults", () => {
  using realm = testRealm();
  const $settings = Box.make(realm, defaults);
  using _saver = new SettingsSaver(realm, $settings, memoryStorage("{not json").storage);
  expect(Source.peek($settings)).toEqual(defaults);
});

test("a burst of updates in one task saves once, with the end state", async () => {
  using realm = testRealm();
  const $settings = Box.make(realm, defaults);
  const { saves, storage } = memoryStorage();
  using _saver = new SettingsSaver(realm, $settings, storage);
  Realm.update(realm, (_read, write) => write($settings, { notifications: true, theme: "dark" }));
  Realm.update(realm, (_read, write) => write($settings, { notifications: false, theme: "dark" }));
  await settle();
  expect(saves).toEqual([JSON.stringify({ notifications: false, theme: "dark" })]);
});

test("a write outside the save saves nothing, nor does a burst that ends where it began", async () => {
  using realm = testRealm();
  const $settings = Box.make(realm, defaults);
  const $hoveredRoom = Box.make<string | undefined>(realm, undefined);
  const { saves, storage } = memoryStorage();
  using _saver = new SettingsSaver(realm, $settings, storage);
  Realm.update(realm, (_read, write) => write($hoveredRoom, "random"));
  await settle();
  Realm.update(realm, (_read, write) => write($settings, { ...defaults, theme: "dark" }));
  Realm.update(realm, (_read, write) => write($settings, { ...defaults, theme: "light" }));
  await settle();
  expect(saves).toEqual([]);
});

test("a storage error is kept as state, and the next change tries again", async () => {
  using realm = testRealm();
  const $settings = Box.make(realm, defaults);
  const { saves, storage, refuse } = memoryStorage();
  using saver = new SettingsSaver(realm, $settings, storage);
  refuse(true);
  Realm.update(realm, (_read, write) => write($settings, { ...defaults, theme: "dark" }));
  await settle();
  expect(Source.peek(saver.$storageError)).toBe("The quota has been exceeded.");
  refuse(false);
  Realm.update(realm, (_read, write) => write($settings, { notifications: false, theme: "dark" }));
  await settle();
  expect(saves).toEqual([JSON.stringify({ notifications: false, theme: "dark" })]);
  expect(Source.peek(saver.$storageError)).toBeUndefined();
});

test("disposing with using writes a save still queued, and the realm finds no watch running", () => {
  const saves: Array<string> = [];
  {
    using realm = testRealm();
    const $local = Box.make<Settings>(realm, defaults);
    using _saver = new SettingsSaver(realm, $local, {
      load: () => undefined,
      save: (text) => saves.push(text),
    });
    Realm.update(realm, (_read, write) => write($local, { notifications: false, theme: "dark" }));
  }
  expect(saves).toEqual([JSON.stringify({ notifications: false, theme: "dark" })]);
});

test("a saver made right after the dispose loads what the dispose saved", () => {
  using realm = testRealm();
  const { storage } = memoryStorage();
  const $first = Box.make(realm, defaults);
  const first = new SettingsSaver(realm, $first, storage);
  Realm.update(realm, (_read, write) => write($first, { ...defaults, theme: "dark" }));
  first[Symbol.dispose]();
  const $second = Box.make(realm, defaults);
  using _second = new SettingsSaver(realm, $second, storage);
  expect(Source.peek($second).theme).toBe("dark");
});

test("a saver not disposed leaves its watch running, and the test realm says so", () => {
  const realm = testRealm();
  new SettingsSaver(realm, Box.make(realm, defaults), memoryStorage().storage);
  expect(() => realm[Symbol.dispose]()).toThrow("not at rest");
});

test("a burst back to the saved text clears a storage error", async () => {
  using realm = testRealm();
  const $settings = Box.make(realm, defaults);
  const { storage, refuse } = memoryStorage();
  using saver = new SettingsSaver(realm, $settings, storage);
  refuse(true);
  Realm.update(realm, (_read, write) => write($settings, { ...defaults, theme: "dark" }));
  await settle();
  expect(Source.peek(saver.$storageError)).toBe("The quota has been exceeded.");
  refuse(false);
  Realm.update(realm, (_read, write) => write($settings, defaults));
  await settle();
  expect(Source.peek(saver.$storageError)).toBeUndefined();
});

test("a watch would store the cleared composer; a record saves only what landed", async () => {
  const { saves, storage } = memoryStorage();
  const shown: Array<string> = [];
  const stopWatch = Realm.watch(
    app,
    (read) => read($composer).text,
    (text) => {
      shown.push(text);
    },
  );
  const stop = saveDraftLanded(app, $composer, storage);
  Realm.update(app, (_read, write) => write($composer, { text: "hi", replyTo: null }));
  const message = {
    id: "draft-1",
    roomId: "general",
    author: "me",
    text: "hi",
    sentAt: 1,
  };
  let fail: (error: Error) => void = () => {};
  const sent = sendShowingCleared(
    message,
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
  );
  // The watch sees the cleared composer the stage shows; the record has not.
  expect(shown).toEqual(["hi", ""]);
  expect(saves).toEqual([JSON.stringify({ text: "hi", replyTo: null })]);
  fail(new Error("offline"));
  await expect(sent).rejects.toThrow("offline");
  expect(Source.peek($composer).text).toBe("hi");
  expect(saves).toHaveLength(1);
  stop();
  stopWatch();
  Realm.update(app, (_read, write) => {
    write($composer, { text: "", replyTo: null });
  });
});
