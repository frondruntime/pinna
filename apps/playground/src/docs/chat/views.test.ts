/// <reference types="bun" />
// Backs the claims docs/public/state/views.md makes about the samples in `views.ts`.
import { expect, test } from "bun:test";
import { Realm, Source, View } from "@frondruntime/sorus";
import { Effect } from "effect";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import { $roomId } from "./state.ts";
import {
  $inSupport,
  $newestFirst,
  $shown,
  $timeline,
  $unread,
  $unreadInSupport,
  $unreadMessages,
  $visible,
  closeChat,
  markRead,
} from "./views.ts";
import { timelineIn } from "./viewsEffect.ts";

const message = (index: number): Message => ({
  id: `v${index}`,
  roomId: "support",
  author: "ana",
  text: `hello ${index}`,
  sentAt: index,
});

test("the views follow the messages, their boxes, and dispose", () => {
  const ids = Array.from({ length: 100 }, (_, index) => `v${index}`);
  Realm.update(app, (_read, write) => {
    write($roomId, "support");
    for (let index = 0; index < 100; index++) write.upsert($messages, message(index));
    for (let index = 0; index < 3; index++) {
      write.upsert($unreadMessages, {
        id: `v${index}`,
        roomId: "support",
        mentionsMe: index === 0,
      });
    }
  });
  expect(Source.peek($visible)).toEqual(ids.slice(40, 60));
  expect(Source.peek($shown)).toBe(`100 of ${Source.peek($timeline.totalSize)} messages`);
  expect(Source.peek($inSupport)).toEqual(ids);
  expect(Source.peek($unreadInSupport)).toEqual({ count: 3, total: 1 });

  Realm.update(app, (_read, write) => write($newestFirst, true));
  expect(Source.peek($timeline.range(0, 2))).toEqual(["v99", "v98"]);

  markRead("support");
  expect(Source.peek($unreadInSupport)).toEqual({ count: 0, total: 0 });

  closeChat();
  expect(View.status($unread)).toBe("disposed");
  expect(() => Source.peek($timeline.keys)).toThrow(
    expect.objectContaining({ code: "sorus/view-disposed" }),
  );
  Realm.update(app, (_read, write) => {
    write($roomId, "general");
    write($newestFirst, false);
    for (const id of ids) write.remove($messages, id);
  });
});

test("a scoped view is disposed when its scope closes", async () => {
  const $timeline = await Effect.runPromise(Effect.scoped(timelineIn("general")));
  expect(View.status($timeline)).toBe("disposed");
});
