/// <reference types="bun" />
// Backs the claims docs/public/guides/live-data.md makes about the samples in `liveData.ts`.
import { afterEach, expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/sorus";
import {
  $members,
  $membersLoad,
  $status,
  messagesIn,
  parseEvent,
  refreshMembers,
} from "./liveData.ts";
import { $messages, type Message } from "./messages.ts";
import { app } from "./realm.ts";
import { $connection } from "./state.ts";

const original = {
  WebSocket: globalThis.WebSocket,
  fetch: globalThis.fetch,
  reportError: globalThis.reportError,
};

afterEach(() => {
  globalThis.WebSocket = original.WebSocket;
  globalThis.fetch = original.fetch;
  globalThis.reportError = original.reportError;
});

// Stands for a socket: the test drives its callbacks.
class FakeSocket {
  static opened: Array<FakeSocket> = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.opened.push(this);
  }
  close() {
    this.closed = true;
  }
}

const message = (id: string, text = "hi"): Message => ({
  id,
  roomId: "live",
  author: "ana",
  text,
  sentAt: 1,
});

test("observing opens the socket, each event is one update, and the last observer closes it", () => {
  FakeSocket.opened = [];
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  const reported: Array<unknown> = [];
  globalThis.reportError = (error) => {
    reported.push(error);
  };
  const release = Source.observe($status);
  expect(FakeSocket.opened.length).toBe(1);
  expect(Source.peek($status)).toBe("connecting");
  const socket = FakeSocket.opened[0];
  socket?.onopen?.();
  expect(Source.peek($status)).toBe("open");

  const rows = Source.observe(messagesIn("live"));
  const runs: Array<number> = [];
  const stop = Realm.watch(
    app,
    (read) => read(messagesIn("live")).length,
    (count) => {
      runs.push(count);
    },
  );
  socket?.onmessage?.({
    data: JSON.stringify({ type: "history", messages: [message("l1"), message("l2")] }),
  });
  expect(runs).toEqual([2]);
  const kept = Source.peek($messages.row("l1"));
  // The same history again keeps every row: nothing reruns.
  socket?.onmessage?.({
    data: JSON.stringify({ type: "history", messages: [message("l1"), message("l2")] }),
  });
  expect(runs).toEqual([2]);
  expect(Source.peek($messages.row("l1"))).toBe(kept);
  socket?.onmessage?.({ data: JSON.stringify({ type: "message", message: message("l3") }) });
  socket?.onmessage?.({ data: JSON.stringify({ type: "deleted", id: "l2" }) });
  expect(runs).toEqual([2, 3, 2]);

  socket?.onmessage?.({ data: "not json" });
  expect(reported.length).toBe(1);
  expect(
    parseEvent(JSON.stringify({ type: "history", messages: [message("l1"), message("l1")] })),
  ).toBe(undefined);

  stop();
  rows();
  release();
  expect(socket?.closed).toBe(true);
  expect(socket?.onclose).toBe(null);
  expect(Source.peek($connection)).toBe("closed");
  Realm.update(app, (_read, write) => {
    for (const id of ["l1", "l3"]) write.remove($messages, id);
  });
});

test("a request a newer one replaced writes nothing, and an unchanged member keeps its object", async () => {
  const answers: Array<(body: unknown) => void> = [];
  globalThis.fetch = ((_url: string, init?: RequestInit) =>
    new Promise((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      answers.push((body) => resolve(Response.json(body)));
    })) as typeof fetch;
  const first = refreshMembers("live");
  const second = refreshMembers("live");
  await first;
  expect(Source.peek($membersLoad).state).toBe("loading");
  answers[1]?.([{ id: "u1", name: "Ana" }]);
  await second;
  expect(Source.peek($membersLoad).state).toBe("loaded");
  const ana = Source.peek($members)[0];

  const third = refreshMembers("live");
  answers[2]?.([{ id: "u1", name: "Ana" }]);
  await third;
  expect(Source.peek($members)[0]).toBe(ana);

  const failing = refreshMembers("live");
  answers[3]?.({ not: "a list" });
  await failing;
  expect(Source.peek($membersLoad).state).toBe("failed");
  Realm.update(app, (_read, write) => write($members, []));
});
