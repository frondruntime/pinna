/// <reference types="bun" />
// The claims docs/public/state/realms.md makes about realms.
import { expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/pinna";
import { $unread, closeScreen, screen } from "./realms.ts";
import { $roomId } from "./state.ts";

test("a realm's read throws for another realm's observable, naming both", () => {
  using request = Realm.make({ name: "request" });
  expect(() => Realm.untracked(request, (read) => read($roomId))).toThrow(
    /another realm \(realm "app", not "request"\)/,
  );
});

test("a disposed realm keeps its last values and refuses updates", () => {
  closeScreen();
  expect(Realm.status(screen)).toBe("disposed");
  expect(Source.peek($unread)).toBe(3);
  expect(() => Realm.update(screen, (_read, write) => write($unread, 0))).toThrow(
    /disposed realm "screen"/,
  );
});
