/// <reference types="bun" />
// Backs the claims docs/public/state/reacting.md makes about the samples in `reacting.ts`. They
// touch the document, so this file runs under a DOM.
import { expect, test } from "bun:test";
import { Computed, Realm, Source } from "@frondruntime/sorus";
import "./reacting.ts";
import { app } from "./realm.ts";
import { $composer } from "./state.ts";

test("Escape clears the reply while the composer holds one, and typing adds no listener", () => {
  Realm.update(app, (_read, write) => write($composer, { text: "", replyTo: "m1" }));
  const add = window.addEventListener;
  let added = 0;
  window.addEventListener = ((...parameters: Parameters<typeof add>) => {
    added += 1;
    return add.apply(window, parameters);
  }) as typeof add;
  Realm.update(app, (_read, write) => write($composer, { text: "typed", replyTo: "m1" }));
  window.addEventListener = add;
  expect(added).toBe(0);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(Source.peek($composer).replyTo).toBe(null);
});

test("reads are tracked in a computed value, not in an update or Realm.untracked", () => {
  const seen: boolean[] = [];
  const $probe = Computed.make(app, (read) => {
    seen.push(Realm.isTracking(app));
    return read($composer).text.length;
  });
  const stop = Source.observe($probe);
  stop();
  expect(seen).toEqual([true]);
  expect(Realm.isTracking(app)).toBe(false);
  expect(Realm.untracked(app, () => Realm.isTracking(app))).toBe(false);
  Realm.update(app, () => {
    expect(Realm.isTracking(app)).toBe(false);
  });
});
