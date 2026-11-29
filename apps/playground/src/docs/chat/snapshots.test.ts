/// <reference types="bun" />
// Backs the claims docs/public/state/snapshots.md makes about the samples in `snapshots.ts`.
import { expect, test } from "bun:test";
import { Computed, Realm, Source } from "@frondruntime/pinna";
import { held } from "@frondruntime/pinna/testing";
import { app } from "./realm.ts";
import { $hoveredRoom, $rooms, $settings, chat, restore, saved, shape } from "./snapshots.ts";

const restoreSettings = (settings: { notifications: boolean; theme: "light" | "dark" }): void => {
  Realm.update(app, (_read, write) => {
    write.restore({ settings: $settings }, { settings });
  });
};
const restoreRooms = (rooms: ReadonlyArray<{ id: string; name: string }>): void => {
  Realm.update(app, (_read, write) => {
    write.restore({ rooms: $rooms }, { rooms });
  });
};

test("a snapshot is the shape's keys over the values held", () => {
  expect(saved).toEqual({
    settings: { notifications: true, theme: "light" },
    rooms: [],
    chat: { roomId: "general", composer: { text: "", replyTo: null } },
  });
});

test("a Model.Class instance in a shape throws, naming the path", () => {
  expect(() => Realm.untracked(app, (read) => read.snapshot({ chat }))).toThrow(
    expect.objectContaining({ code: "pinna/snapshot-not-state" }),
  );
});

test("a restore writes every box and row in one update, and a throw puts it back", () => {
  const records: Array<number> = [];
  const stop = Realm.onUpdate(app, () => records.push(1));
  restore({
    settings: { notifications: false, theme: "dark" },
    rooms: [{ id: "general", name: "General" }],
    chat: { roomId: "general", composer: { text: "draft", replyTo: null } },
  });
  stop();
  expect(records).toHaveLength(1);
  expect(Source.peek($settings).theme).toBe("dark");
  expect(Source.peek(chat.$composer).text).toBe("draft");
  expect(() =>
    Realm.update(app, (_read, write) => {
      write.restore(shape, { ...saved, settings: { notifications: true, theme: "light" } });
      throw new Error("refused");
    }),
  ).toThrow("refused");
  expect(Source.peek($settings).theme).toBe("dark");
  restore(saved);
});

test("data missing a key throws pinna/restore-shape, and a smaller shape restores a part", () => {
  const { chat: _left, ...partial } = saved;
  expect(() =>
    Realm.update(app, (_read, write) => {
      // @ts-expect-error the data lacks `chat`
      write.restore(shape, partial);
    }),
  ).toThrow(expect.objectContaining({ code: "pinna/restore-shape" }));
  restoreSettings({ notifications: false, theme: "dark" });
  expect(Source.peek($settings).notifications).toBe(false);
  restore(saved);
});

test("restoring rooms removes what the data lacks and keeps an unchanged row", () => {
  restoreRooms([
    { id: "general", name: "General" },
    { id: "random", name: "Random" },
  ]);
  const general = Source.peek($rooms.row("general"));
  restoreRooms([{ id: "general", name: "General" }]);
  expect(Source.peek($rooms.keys)).toEqual(["general"]);
  expect(Source.peek($rooms.row("general"))).toBe(general);
  restore(saved);
});

test("a live snapshot recomputes on a write under the shape and on none outside it", () => {
  let runs = 0;
  const $counted = Computed.make(app, (read) => {
    runs += 1;
    return read.snapshot(shape);
  });
  using _observed = held(Source.observe($counted));
  expect(runs).toBe(1);
  Realm.update(app, (_read, write) => write($hoveredRoom, "random"));
  expect(runs).toBe(1);
  restoreSettings({ notifications: true, theme: "dark" });
  expect(runs).toBe(2);
  restore(saved);
});

test("a restore that throws part way puts back its writes, even when the recipe catches", () => {
  Realm.update(app, (_read, write) => {
    try {
      write.restore(shape, {
        ...saved,
        settings: { notifications: false, theme: "dark" },
        // @ts-expect-error an object where the rooms' array belongs
        rooms: {},
      });
    } catch {
      // caught: the update still lands, without the restore's writes
    }
  });
  expect(Source.peek($settings)).toEqual(saved.settings);
});
