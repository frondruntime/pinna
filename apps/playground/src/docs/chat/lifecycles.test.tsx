/// <reference types="bun" />
// Backs the claims docs/public/state/lifecycles.md makes about `lifecycles.tsx`. It renders, so
// this file runs under a DOM.
import { afterEach, expect, test } from "bun:test";
import { Realm, Source } from "@frondruntime/sorus";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { makePreview, RoomPreview } from "./lifecycles.tsx";

const original = globalThis.WebSocket;

afterEach(() => {
  globalThis.WebSocket = original;
});

class FakeSocket {
  static opened: Array<FakeSocket> = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.opened.push(this);
  }
  close() {
    this.closed = true;
  }
}

test("disposing the preview's realm closes its socket while $typing is still observed", () => {
  FakeSocket.opened = [];
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  const { preview, $typing } = makePreview("general");
  const release = Source.observe($typing);
  const socket = FakeSocket.opened[0];
  socket?.onmessage?.({ data: "ana,bo" });
  expect(Source.peek($typing)).toEqual(["ana", "bo"]);
  Realm.dispose(preview);
  expect(socket?.closed).toBe(true);
  release(); // does nothing more
  expect(FakeSocket.opened.length).toBe(1);
});

test("under StrictMode the first preview is disposed and the second is kept", () => {
  FakeSocket.opened = [];
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <StrictMode>
        <RoomPreview roomId="general" />
      </StrictMode>,
    ),
  );
  const open = FakeSocket.opened.filter((socket) => !socket.closed);
  expect(open.length).toBe(1);
  act(() => open[0]?.onmessage?.({ data: "ana" }));
  expect(container.textContent).toBe("ana typing");
  act(() => root.unmount());
  expect(FakeSocket.opened.every((socket) => socket.closed)).toBe(true);
  container.remove();
});
