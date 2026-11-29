---
title: Live data
description: Read when state comes from a socket or a server. Open a socket while a value is observed and reconnect after a drop, write each event in one update, refetch without losing row identity, and keep an aborted request from writing.
---

## Example

The chat's messages arrive over a WebSocket: a history when it opens, then
one event per message sent or deleted. The socket is open while something
observes the feed, and reconnects after a drop.

<!-- region chat/liveData.ts#feed -->
<!-- region chat/liveData.ts#connect -->

A request without a socket takes the same shape: a newer request aborts the
older one, and `Collection.reconcile` keeps unchanged members' objects.

<!-- region chat/liveData.ts#fetch -->

## Rules

- Hang `Source.onObserved` on an atom that `$status` and `messagesIn` read,
  not on `$messages.keys`: `row(key)` never reads `keys`, so a hook there
  misses a reader of one row.
- Write each event in one update, and a history through `write.replaceAll`
  on a collection with `equals`: a reader sees a history whole, and an
  unchanged row keeps its object, so a reconnect reruns no reader.
- Write `"connecting"` in the hook and `"closed"` in the cleanup:
  `$canSend` reads the state without observing the feed, and would offer
  Send on a closed socket if `"open"` stayed.
- Keep a connection's state inside the call that opens it, and detach
  `onclose` before closing, so a socket from an earlier observation
  schedules no reconnect.
- Check `signal.aborted` before writing a result or a failure: an aborted
  `fetch` rejects, and its failure would overwrite the newer request's
  `"loading"`.

## With Effect

`Program.fromStream` ([Programs](../effect/programs.md)) feeds a value from
an Effect stream that owns the socket.

## See also

- [Lifecycles](../state/lifecycles.md): `Source.onObserved`, atoms, `Source.observe`.
- [Collections](../state/collections.md): `write.replaceAll`, `equals`, `Collection.reconcile`.
- [Updates](../state/updates.md): an update is synchronous.
- [Hooks](../react/hooks.md): `useValue` and a list that rerenders one row.
